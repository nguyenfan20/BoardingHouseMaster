import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { DataList } from "@/components/ui/data-list";
import { PageHeader } from "@/components/ui/page-header";
import { NoInvoicesIllustration } from "@/components/illustrations";
import { formatMonthLabel } from "@/lib/utils";
import { SendInvoiceButton } from "./send-invoice-button";

export const dynamic = "force-dynamic";

export default async function AdminInvoicesPage() {
  const supabase = await createClient();
  const [{ data: invoices }, { data: rooms }, { data: tenants }] = await Promise.all([
    supabase
      .from("invoices")
      .select("id, room_id, month, total_amount, status")
      .order("month", { ascending: false })
      .limit(100),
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

      {rows.length === 0 ? (
        <EmptyState
          illustration={<NoInvoicesIllustration />}
          title="Chưa có hóa đơn nào"
          description="Hóa đơn tạo từ trang từng phòng hoặc tự động theo ngày chốt sẽ hiện ở đây."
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
