import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTimeLabel, formatMonthLabel } from "@/lib/utils";
import { DataList } from "@/components/ui/data-list";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { FOCUS_RING } from "@/components/ui/styles";
import { NoRoomsIllustration } from "@/components/illustrations";

export const dynamic = "force-dynamic";

const vnd = (n: number) => `${n.toLocaleString("vi-VN")} đ`;

/** Lịch sử: các phòng đã xoá mà còn hóa đơn (docs/SCHEMA.md Quyết định #17). */
export default async function HistoryPage() {
  const supabase = await createClient();
  const { data: rooms } = await supabase
    .from("rooms")
    .select("id, name, deleted_at")
    .not("deleted_at", "is", null)
    .order("deleted_at", { ascending: false });
  const { data: invoices } = rooms?.length
    ? await supabase
        .from("invoices")
        .select("room_id, month, status, total_amount")
        .in("room_id", rooms.map((r) => r.id))
        .order("month")
    : { data: [] };

  const rows = (rooms ?? []).map((room) => {
    const own = (invoices ?? []).filter((i) => i.room_id === room.id);
    const sum = (status: string) => own.filter((i) => i.status === status).reduce((total, i) => total + i.total_amount, 0);
    return { ...room, count: own.length, first: own[0]?.month, last: own[own.length - 1]?.month, paid: sum("paid"), unpaid: sum("unpaid") };
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Lịch sử" description="Các phòng đã xoá và hóa đơn cũ của chúng. Mở phòng để xem chi tiết hoặc khôi phục." />
      {rows.length === 0 ? (
        <EmptyState
          illustration={<NoRoomsIllustration />}
          title="Chưa có phòng nào đã xoá"
          description="Khi bạn xoá một phòng đã có hóa đơn, phòng và các hóa đơn đó sẽ được lưu ở đây."
        />
      ) : (
        <DataList
          caption="Các phòng đã xoá"
          rows={rows}
          getKey={(room) => room.id}
          rowHref={(room) => `/rooms/${room.id}?tab=cau-hinh`}
          columns={[
            { header: "Phòng", cell: (room) => room.name },
            { header: "Xoá lúc", cell: (room) => formatDateTimeLabel(room.deleted_at!) },
            {
              header: "Kỳ hóa đơn",
              cell: (room) => (room.first && room.last ? `${formatMonthLabel(room.first)} – ${formatMonthLabel(room.last)}` : "—"),
            },
            { header: "Đã thu", align: "right", cell: (room) => vnd(room.paid) },
            {
              header: "Còn nợ",
              align: "right",
              cell: (room) => (room.unpaid > 0 ? <span className="text-warning-700">{vnd(room.unpaid)}</span> : "—"),
            },
          ]}
          rowAction={(room) => (
            <Link
              href={`/room-invoices?month=all&room=${room.id}`}
              className={cn("inline-flex min-h-10 items-center rounded-xl text-sm font-medium text-brand-700 hover:text-brand-600", FOCUS_RING)}
            >
              Xem {room.count} hóa đơn
            </Link>
          )}
        />
      )}
    </div>
  );
}
