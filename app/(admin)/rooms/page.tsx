import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { billingMonthFor } from "@/lib/billing/billing-cycle";
import { cn, formatMonthLabel } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-state";
import { DataList } from "@/components/ui/data-list";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FOCUS_RING } from "@/components/ui/styles";
import { NoRoomsIllustration } from "@/components/illustrations";

export const dynamic = "force-dynamic";

const ROOM_TYPE_LABEL_VI: Record<string, string> = {
  normal: "Phòng thường",
  dual_meter: "Phòng 2 đồng hồ",
  mat_bang: "Mặt bằng",
};

export default async function AdminRoomsPage() {
  const supabase = await createClient();
  const [{ data: rooms }, { data: configs }, { data: tenants }, { data: meters }, { data: waters }, { data: invoices }, { data: tenancies }] =
    await Promise.all([
      supabase.from("rooms").select("*").is("deleted_at", null).order("created_at", { ascending: true }),
      supabase.from("billing_config").select("room_id, billing_day, has_dual_meter, water_calc_type"),
      supabase.from("users").select("room_id, full_name").eq("role", "tenant").not("room_id", "is", null),
      // Chỉ cần kỳ hiện tại/tháng trước của mỗi phòng — 3 tháng gần nhất là dư.
      supabase.from("meter_readings").select("room_id, month, meter_type").gte("month", threeMonthsAgo()),
      supabase.from("water_readings").select("room_id, month").gte("month", threeMonthsAgo()),
      supabase.from("invoices").select("id, room_id, month, status").eq("kind", "monthly").gte("month", threeMonthsAgo()),
      supabase.from("tenancies").select("room_id, start_month").is("end_month", null),
    ]);

  const startByRoom = new Map((tenancies ?? []).map((t) => [t.room_id, t.start_month]));
  const configByRoom = new Map((configs ?? []).map((c) => [c.room_id, c]));

  const rows = (rooms ?? []).map((room) => {
    const config = configByRoom.get(room.id);
    const month = config ? billingMonthFor(config.billing_day) : null;
    const names = (tenants ?? []).filter((t) => t.room_id === room.id).map((t) => t.full_name?.trim() || "Chưa đặt tên");
    const needed = config ? (config.has_dual_meter ? ["indoor", "outdoor"] : ["single"]) : [];
    const meterOk =
      month !== null &&
      needed.every((type) => (meters ?? []).some((m) => m.room_id === room.id && m.month === month && m.meter_type === type));
    const waterOk =
      config?.water_calc_type !== "per_m3" || (waters ?? []).some((w) => w.room_id === room.id && w.month === month);
    const invoice = (invoices ?? []).find((inv) => inv.room_id === room.id && inv.month === month);
    // Phòng trống hoặc chưa tới kỳ đầu thì không có gì để chốt (cùng quy tắc với Chốt tháng).
    const start = startByRoom.get(room.id);
    const billable = room.is_active && month !== null && start !== undefined && month >= start;
    return { ...room, billable, config, month, names, readingsOk: meterOk && waterOk, invoice };
  });
  // Phòng đang hoạt động lên trước; phòng ngưng xuống cuối.
  rows.sort((a, b) => Number(b.is_active) - Number(a.is_active));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Phòng trọ"
        description="Người thuê, chỉ số và hóa đơn kỳ hiện tại của từng phòng."
        action={
          <Link
            href="/rooms/new"
            className={cn(
              "inline-flex min-h-10 items-center justify-center rounded-xl bg-brand-600 px-4 text-sm font-medium text-white transition-colors duration-150 ease-out hover:bg-brand-700",
              FOCUS_RING
            )}
          >
            Thêm phòng
          </Link>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          illustration={<NoRoomsIllustration />}
          title="Chưa có phòng nào"
          description="Thêm phòng đầu tiên để bắt đầu quản lý tiền thuê, chỉ số điện nước và hóa đơn."
        />
      ) : (
        <DataList
          caption="Danh sách phòng"
          rows={rows}
          getKey={(room) => room.id}
          rowHref={(room) => `/rooms/${room.id}`}
          columns={[
            {
              header: "Phòng",
              cell: (room) => (
                <span className="inline-flex flex-wrap items-center gap-2">
                  {room.name}
                  {!room.is_active && <StatusBadge status="expired">Ngưng</StatusBadge>}
                </span>
              ),
            },
            {
              header: "Người thuê",
              cell: (room) =>
                room.names.length === 0 ? (
                  <span className="text-neutral-500">Trống</span>
                ) : (
                  <span title={room.names.join(", ")}>
                    {room.names[0]}
                    {room.names.length > 1 && ` +${room.names.length - 1}`}
                  </span>
                ),
            },
            {
              header: "Chỉ số kỳ này",
              cell: (room) =>
                !room.billable ? (
                  "—"
                ) : room.readingsOk ? (
                  <StatusBadge status="active">Đã có</StatusBadge>
                ) : (
                  <StatusBadge status="pending">Thiếu</StatusBadge>
                ),
            },
            {
              header: "Hóa đơn kỳ này",
              cell: (room) =>
                !room.billable ? (
                  "—"
                ) : room.invoice ? (
                  <StatusBadge status={room.invoice.status as "paid" | "unpaid"} />
                ) : (
                  <span className="text-neutral-500">Chưa tạo · {formatMonthLabel(room.month!)}</span>
                ),
            },
            { header: "Ngày chốt", cell: (room) => (room.config ? `Ngày ${room.config.billing_day}` : "—") },
            { header: "Loại · Số người", cell: (room) => `${ROOM_TYPE_LABEL_VI[room.room_type]} · ${room.num_occupants}` },
            { header: "Giá thuê", align: "right", cell: (room) => `${room.base_price.toLocaleString("vi-VN")} đ` },
          ]}
        />
      )}
    </div>
  );
}

/** "YYYY-MM-01" của 3 tháng trước (đủ phủ kỳ đang chốt của mọi phòng). */
function threeMonthsAgo() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 3);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}
