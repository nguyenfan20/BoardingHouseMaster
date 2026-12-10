import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { InvoiceCard } from "@/components/invoice-card";
import { PageHeader } from "@/components/ui/page-header";
import { formatMonthLabel, formatVnDate } from "@/lib/utils";
import { MarkPaidButton } from "../mark-paid-button";

export const dynamic = "force-dynamic";

export default async function AdminInvoiceDetailPage({ params }: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = await params;
  const supabase = await createClient();

  const { data: invoice } = await supabase.from("invoices").select("*").eq("id", invoiceId).single();
  if (!invoice) notFound();
  const { data: room } = await supabase.from("rooms").select("name").eq("id", invoice.room_id).single();

  return (
    <div className="max-w-2xl space-y-4">
      <PageHeader
        back={{ href: "/room-invoices", label: "Danh sách hóa đơn" }}
        title={
          invoice.kind === "settlement"
            ? `Quyết toán trả phòng · ${room?.name ?? ""}`
            : `Hóa đơn ${room?.name ?? ""} · Tháng ${formatMonthLabel(invoice.month)}`
        }
        description={
          invoice.kind === "settlement"
            ? invoice.status === "paid"
              ? `Đã quyết toán${invoice.paid_at ? ` ngày ${formatVnDate(invoice.paid_at)}` : ""}`
              : invoice.total_amount > 0
                ? "Chờ quyết toán — người thuê còn phải trả thêm"
                : "Chờ quyết toán — cần hoàn cọc cho người thuê"
            : invoice.status === "paid" && invoice.total_amount === 0
              ? "Không cần thu — đã trừ khoản quản lý thiếu người thuê"
              : invoice.status === "paid"
              ? invoice.paid_at
                ? `Đã thu ngày ${formatVnDate(invoice.paid_at)}`
                : "Đã thu (trước khi có ghi nhận ngày thu)"
              : "Chưa thanh toán"
        }
        action={
          invoice.status === "unpaid" && (
            <MarkPaidButton
              invoiceId={invoice.id}
              roomName={room?.name ?? "Phòng"}
              month={invoice.month}
              totalAmount={invoice.total_amount}
              variant="primary"
              isSettlement={invoice.kind === "settlement"}
            />
          )
        }
      />
      <InvoiceCard invoice={invoice} roomName={room?.name} />
    </div>
  );
}
