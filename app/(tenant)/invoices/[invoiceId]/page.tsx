import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth";
import { InvoiceCard } from "@/components/invoice-card";
import { PaymentPanel } from "@/components/payment-panel";
import { FOCUS_RING } from "@/components/ui/styles";
import { dueLabelFor, transferInfoFor } from "@/lib/payment";
import { cn } from "@/lib/utils";
import { DownloadInvoiceButton } from "./download-invoice-button";

export const dynamic = "force-dynamic";

export default async function TenantInvoiceDetailPage({ params }: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = await params;
  const supabase = await createClient();

  const { data: invoice } = await supabase.from("invoices").select("*").eq("id", invoiceId).single();
  if (!invoice) notFound();

  // Quyết toán được hoàn cọc (total_amount = 0) không cần khối thanh toán.
  const isUnpaid = invoice.status === "unpaid" && invoice.total_amount > 0;
  const [{ data: room }, { data: config }, { data: bankInfo }] = await Promise.all([
    supabase.from("rooms").select("name").eq("id", invoice.room_id).single(),
    supabase.from("billing_config").select("billing_day").eq("room_id", invoice.room_id).maybeSingle(),
    // Chỉ cần khi hóa đơn chưa có QR (lúc tạo chưa nhập ngân hàng) — xem transferInfoFor.
    isUnpaid && !invoice.qr_url
      ? supabase.from("bank_info").select("bank_code, account_no, account_name").limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const fileName = `${room?.name ?? "hoa-don"}-${invoice.month.slice(0, 7)}`;

  // Mở hóa đơn = đã xem: đánh dấu đã đọc các thông báo của hóa đơn này để admin biết tenant đã xem
  // (trang /room-invoices dựa vào notifications.is_read). RLS cho phép tenant tự update thông báo của mình.
  const me = await getCurrentProfile();
  if (me) {
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", me.user.id)
      .eq("related_table", "invoices")
      .eq("related_id", invoiceId)
      .eq("is_read", false);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-3">
          <Link
            href="/invoices"
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900",
              FOCUS_RING
            )}
            title="Quay lại danh sách"
            aria-label="Quay lại trang chủ"
          >
            <svg aria-hidden className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
          </Link>
          <h1 className="text-xl sm:text-2xl font-semibold text-neutral-900">Chi tiết hóa đơn</h1>
        </div>
        <DownloadInvoiceButton fileName={fileName} />
      </div>

      {/* Chưa trả: QR + số tiền + thông tin chuyển khoản lên đầu, chi tiết tính tiền xuống dưới (issue #9) */}
      {isUnpaid && (
        <PaymentPanel
          qrUrl={invoice.qr_url}
          transfer={transferInfoFor(invoice, room?.name, bankInfo)}
          dueLabel={
            invoice.kind === "settlement" ? "Quyết toán trả phòng (đã trừ tiền cọc)" : dueLabelFor(invoice, config?.billing_day ?? 1).text
          }
          fileName={`QR-${fileName}`}
        />
      )}

      <InvoiceCard invoice={invoice} roomName={room?.name} qrOnlyWhenPrinting={isUnpaid} />
    </div>
  );
}
