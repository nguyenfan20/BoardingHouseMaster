import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { cn, formatMonthLabel } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge, type BadgeStatus } from "@/components/ui/badge";
import { FOCUS_RING } from "@/components/ui/styles";
import { DeclareExtraFeeForm } from "./declare-form";
import { CancelFeeButton } from "./cancel-fee-button";

export const dynamic = "force-dynamic";

// Nhãn theo góc nhìn tenant: "declared" và "pending" với tenant đều là "đang chờ quản lý duyệt".
const TENANT_STATUS: Record<string, { badge: BadgeStatus; label: string }> = {
  declared: { badge: "pending", label: "Chờ duyệt" },
  pending: { badge: "pending", label: "Chờ duyệt" },
  approved: { badge: "approved", label: "Đã duyệt" },
  rejected: { badge: "rejected", label: "Từ chối" },
};

export default async function TenantExtraFeesPage() {
  const supabase = await createClient();
  const { data: fees } = await supabase
    .from("extra_fees")
    .select("*")
    .order("created_at", { ascending: false });

  // Kỳ của hóa đơn chứa từng phụ phí đã duyệt (extra_fees.invoice_id, migration 0005).
  const invoiceIds = [...new Set((fees ?? []).map((f) => f.invoice_id).filter((id): id is string => Boolean(id)))];
  const { data: invoices } = invoiceIds.length
    ? await supabase.from("invoices").select("id, month").in("id", invoiceIds)
    : { data: [] };
  const invoiceMonthById = new Map((invoices ?? []).map((inv) => [inv.id, inv.month]));

  return (
    <div className="space-y-6">
      <PageHeader title="Phụ phí" description="Khai báo phụ phí phát sinh để quản lý biết và thêm vào hóa đơn." />

      <Card>
        <DeclareExtraFeeForm />
      </Card>

      {fees && fees.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold text-neutral-900">Đã khai báo</h2>
          <ul className="space-y-2">
            {fees.map((fee) => {
              const status = TENANT_STATUS[fee.status] ?? TENANT_STATUS.pending;
              const canCancel = fee.status === "declared" || fee.status === "pending";
              const invoiceMonth = fee.invoice_id ? invoiceMonthById.get(fee.invoice_id) : undefined;
              return (
                <li key={fee.id} className="rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-neutral-900">{fee.fee_name}</p>
                      <p className="mt-0.5 text-xs text-neutral-500">
                        Tháng {formatMonthLabel(fee.month)}
                        {fee.note ? ` · ${fee.note}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <StatusBadge status={status.badge}>{status.label}</StatusBadge>
                      {fee.status === "approved" && fee.amount != null && (
                        <span className="font-semibold text-neutral-900">{fee.amount.toLocaleString("vi-VN")} đ</span>
                      )}
                    </div>
                  </div>

                  {(invoiceMonth || canCancel) && (
                    <div className="mt-2 flex items-center justify-between gap-3 border-t border-neutral-100 pt-2">
                      {invoiceMonth ? (
                        <Link
                          href={`/invoices/${fee.invoice_id}`}
                          className={cn("rounded-xl text-xs font-medium text-brand-700 hover:text-brand-600", FOCUS_RING)}
                        >
                          Nằm trong hóa đơn tháng {formatMonthLabel(invoiceMonth)} →
                        </Link>
                      ) : (
                        <span className="text-xs text-neutral-500">Quản lý sẽ báo số tiền khi duyệt.</span>
                      )}
                      {canCancel && <CancelFeeButton feeId={fee.id} feeName={fee.fee_name} />}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
