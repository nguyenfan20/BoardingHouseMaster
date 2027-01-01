import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { DataList } from "@/components/ui/data-list";
import { PageHeader } from "@/components/ui/page-header";
import { NoInvoicesIllustration } from "@/components/illustrations";
import { formatMonthLabel, formatVnDate } from "@/lib/utils";
import { parseInvoiceFilters, summarizeInvoices } from "@/lib/invoice-filters";
import { SendInvoiceButton } from "./send-invoice-button";
import { MarkPaidButton } from "./mark-paid-button";
import { InvoiceFilterBar } from "./invoice-filter-bar";

export const dynamic = "force-dynamic";

export default async function AdminInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; status?: string; room?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();

  // Danh sách kỳ có hóa đơn (cho ô chọn Kỳ) + phòng/tenant.
  const [{ data: monthRows }, { data: allRooms }, { data: tenants }, { data: members }] = await Promise.all([
    supabase.from("invoices").select("month").order("month", { ascending: false }),
    supabase.from("rooms").select("id, name, deleted_at").order("created_at", { ascending: true }),
    supabase.from("users").select("id, room_id").eq("role", "tenant"),
    supabase.from("tenancy_members").select("tenancy_id, user_id, until_month"),
  ]);
  // Phòng mới có thể trùng tên phòng đã xoá → ghi rõ để không nhầm.
  const rooms = (allRooms ?? []).map((r) => ({ id: r.id, name: r.deleted_at ? `${r.name} (đã xoá)` : r.name }));
  const months = [...new Set((monthRows ?? []).map((r) => r.month))];
  const latestMonth = months[0] ?? null;
  // Mặc định kỳ mới nhất; ?month=all | YYYY-MM, ?status=unpaid|paid, ?room=<id> (link từ dashboard).
  const filters = parseInvoiceFilters(params, latestMonth);

  // Không giới hạn số dòng: dòng tổng Đã thu / Còn nợ phải tính trên toàn bộ bộ lọc.
  let invoiceQuery = supabase
    .from("invoices")
    .select("id, room_id, month, total_amount, status, paid_at, kind, tenancy_id")
    .order("month", { ascending: false });
  if (filters.month) invoiceQuery = invoiceQuery.eq("month", filters.month);
  if (filters.status) invoiceQuery = invoiceQuery.eq("status", filters.status);
  if (filters.roomId) invoiceQuery = invoiceQuery.eq("room_id", filters.roomId);
  const { data: invoices } = await invoiceQuery;

  // Service role vì RLS chỉ cho mỗi user đọc thông báo của chính mình (docs/RLS.md § notifications).
  const { data: readNotifs } = await createServiceRoleClient()
    .from("notifications")
    .select("user_id, related_id")
    .eq("related_table", "invoices")
    .eq("is_read", true)
    .in("related_id", (invoices ?? []).map((i) => i.id));

  const roomNameById = new Map(rooms.map((r) => [r.id, r.name]));
  const readKeys = new Set((readNotifs ?? []).map((n) => `${n.related_id}:${n.user_id}`));

  const rows = (invoices ?? []).map((inv) => {
    // Người của lượt thuê trên hóa đơn (cùng quy tắc invoiceRecipients); hóa đơn cũ chưa gắn lượt thuê → ai đang ở phòng.
    const recipients = inv.tenancy_id
      ? (members ?? [])
          .filter((m) => m.tenancy_id === inv.tenancy_id && (!m.until_month || m.until_month >= inv.month))
          .map((m) => m.user_id)
      : (tenants ?? []).filter((t) => t.room_id === inv.room_id).map((t) => t.id);
    const seen = recipients.filter((id) => readKeys.has(`${inv.id}:${id}`)).length;
    return { ...inv, roomName: roomNameById.get(inv.room_id) ?? "Phòng đã xoá", seen, total: recipients.length };
  });

  const totals = summarizeInvoices(rows);
  // Cùng kỳ thì xếp theo tên phòng cho dễ dò.
  rows.sort((a, b) => b.month.localeCompare(a.month) || a.roomName.localeCompare(b.roomName, "vi"));
  const isFiltered = filters.month !== latestMonth || filters.status !== null || filters.roomId !== null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hóa đơn"
        description="Lọc theo kỳ, trạng thái, phòng; ghi nhận đã thu và nhắc người thuê chưa xem hóa đơn."
      />

      <InvoiceFilterBar filters={filters} latestMonth={latestMonth} months={months} rooms={rooms} />

      {/* Dòng tổng của bộ lọc hiện tại */}
      <dl className="grid grid-cols-2 gap-3 sm:max-w-xl">
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <dt className="text-sm text-neutral-600">Đã thu ({totals.paidCount})</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums text-brand-700">{Math.round(totals.paidAmount).toLocaleString("vi-VN")} đ</dd>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <dt className="text-sm text-neutral-600">Còn nợ ({totals.unpaidCount})</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums text-neutral-900">{Math.round(totals.unpaidAmount).toLocaleString("vi-VN")} đ</dd>
        </div>
      </dl>

      {rows.length === 0 ? (
        <EmptyState
          illustration={<NoInvoicesIllustration />}
          title={isFiltered ? "Không có hóa đơn khớp bộ lọc" : "Chưa có hóa đơn nào"}
          description={
            isFiltered
              ? "Thử chọn kỳ khác, “Mọi kỳ” hoặc bỏ lọc trạng thái/phòng."
              : "Hóa đơn tạo ở Chốt tháng hoặc trang từng phòng sẽ hiện ở đây."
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
            {
              header: "Kỳ",
              cell: (inv) => (inv.kind === "settlement" ? `${formatMonthLabel(inv.month)} · Quyết toán` : formatMonthLabel(inv.month)),
            },
            { header: "Tổng tiền", align: "right", cell: (inv) => `${inv.total_amount.toLocaleString("vi-VN")} đ` },
            {
              header: "Đã xem",
              cell: (inv) => (inv.total === 0 ? "Chưa có người thuê" : `${inv.seen}/${inv.total}`),
            },
            {
              header: "Trạng thái",
              cell: (inv) => (
                <span className="inline-flex flex-col items-end gap-0.5 md:items-start">
                  {inv.kind !== "settlement" && inv.status === "paid" && inv.total_amount === 0 ? (
                    // Hóa đơn 0 đ sau khi trừ khoản quản lý thiếu tenant (docs/BILLING.md § 5b).
                    <StatusBadge status="used">Không cần thu</StatusBadge>
                  ) : (
                    <>
                      <StatusBadge status={inv.status as "paid" | "unpaid"}>
                        {inv.kind === "settlement" ? (inv.status === "paid" ? "Đã quyết toán" : "Chờ quyết toán") : undefined}
                      </StatusBadge>
                      {inv.paid_at && <span className="text-xs text-neutral-500">ngày {formatVnDate(inv.paid_at)}</span>}
                    </>
                  )}
                </span>
              ),
            },
          ]}
          rowAction={(inv) =>
            inv.status === "unpaid" ? (
              <>
                {inv.total > 0 && inv.seen < inv.total && <SendInvoiceButton invoiceId={inv.id} />}
                <MarkPaidButton
                  invoiceId={inv.id}
                  roomName={inv.roomName}
                  month={inv.month}
                  totalAmount={inv.total_amount}
                  isSettlement={inv.kind === "settlement"}
                />
              </>
            ) : null
          }
        />
      )}
    </div>
  );
}
