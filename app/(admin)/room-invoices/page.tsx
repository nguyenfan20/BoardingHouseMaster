import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { StatusBadge } from "@/components/ui/badge";
import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";
import { FOCUS_RING } from "@/components/ui/styles";
import { DataList } from "@/components/ui/data-list";
import { PageHeader } from "@/components/ui/page-header";
import { NoInvoicesIllustration } from "@/components/illustrations";
import { cn, formatMonthLabel } from "@/lib/utils";
import { SendInvoiceButton } from "./send-invoice-button";

export const dynamic = "force-dynamic";

const FILTERS: { value: "unpaid" | "paid" | null; label: string }[] = [
  { value: null, label: "Tất cả" },
  { value: "unpaid", label: "Chưa thanh toán" },
  { value: "paid", label: "Đã thanh toán" },
];

export default async function AdminInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  // Lọc tối thiểu theo trạng thái (link "Còn phải thu" trên dashboard). Bộ lọc đầy đủ: issue #12.
  const { status } = await searchParams;
  const statusFilter = status === "unpaid" || status === "paid" ? status : null;

  const supabase = await createClient();
  let invoiceQuery = supabase
    .from("invoices")
    .select("id, room_id, month, total_amount, status")
    .order("month", { ascending: false })
    .limit(100);
  if (statusFilter) invoiceQuery = invoiceQuery.eq("status", statusFilter);

  const [{ data: invoices }, { data: rooms }, { data: tenants }] = await Promise.all([
    invoiceQuery,
    supabase.from("rooms").select("id, name"),
    supabase.from("users").select("id, room_id").eq("role", "tenant"),
  ]);

  // Service role vì RLS chỉ cho mỗi user đọc thông báo của chính mình (docs/RLS.md § notifications).
  const { data: readNotifs } = await createServiceRoleClient()
    .from("notifications")
    .select("user_id, related_id")
    .eq("related_table", "invoices")
    .eq("is_read", true)
    .in("related_id", (invoices ?? []).map((i) => i.id));

  const roomNameById = new Map((rooms ?? []).map((r) => [r.id, r.name]));
  const readKeys = new Set((readNotifs ?? []).map((n) => `${n.related_id}:${n.user_id}`));

  const rows = (invoices ?? []).map((inv) => {
    const roomTenants = (tenants ?? []).filter((t) => t.room_id === inv.room_id);
    const seen = roomTenants.filter((t) => readKeys.has(`${inv.id}:${t.id}`)).length;
    return { ...inv, roomName: roomNameById.get(inv.room_id) ?? "Phòng đã xoá", seen, total: roomTenants.length };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hóa đơn"
        description="Xem hóa đơn của các phòng và gửi thông báo cho người thuê chưa xem."
      />

      <nav aria-label="Lọc theo trạng thái" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const active = f.value === statusFilter;
          return (
            <Link
              key={f.label}
              href={f.value ? `/room-invoices?status=${f.value}` : "/room-invoices"}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-full border px-3 py-1 text-sm transition-colors duration-150 ease-out",
                FOCUS_RING,
                active
                  ? "border-brand-600 bg-brand-600 text-white"
                  : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
              )}
            >
              {f.label}
            </Link>
          );
        })}
      </nav>

      {rows.length === 0 ? (
        <EmptyState
          illustration={<NoInvoicesIllustration />}
          title={statusFilter === "unpaid" ? "Không còn hóa đơn chưa thanh toán" : "Chưa có hóa đơn nào"}
          description={
            statusFilter === "unpaid"
              ? "Mọi hóa đơn đã được thu tiền."
              : "Hóa đơn tạo từ trang từng phòng hoặc tự động theo ngày chốt sẽ hiện ở đây."
          }
        />
      ) : (
        <DataList
          caption="Hóa đơn các phòng"
          rows={rows}
          getKey={(inv) => inv.id}
          rowHref={(inv) => `/room-invoices/${inv.id}`}
          columns={[
            { header: "Phòng", cell: (inv) => inv.roomName },
            { header: "Kỳ", cell: (inv) => formatMonthLabel(inv.month) },
            { header: "Tổng tiền", align: "right", cell: (inv) => `${inv.total_amount.toLocaleString("vi-VN")} đ` },
            {
              header: "Đã xem",
              cell: (inv) => (inv.total === 0 ? "Chưa có người thuê" : `${inv.seen}/${inv.total}`),
            },
            { header: "Trạng thái", cell: (inv) => <StatusBadge status={inv.status as "paid" | "unpaid"} /> },
          ]}
          rowAction={(inv) =>
            inv.status === "unpaid" && inv.total > 0 && inv.seen < inv.total ? (
              <SendInvoiceButton invoiceId={inv.id} />
            ) : null
          }
        />
      )}
    </div>
  );
}
