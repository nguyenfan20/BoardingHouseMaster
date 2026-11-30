import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/ui/empty-state";
import { DataList } from "@/components/ui/data-list";
import { PageHeader } from "@/components/ui/page-header";
import { NoRoomsIllustration } from "@/components/illustrations";
import { AddRoomSection } from "./add-room-section";

export const dynamic = "force-dynamic";

const ROOM_TYPE_LABEL_VI: Record<string, string> = {
  normal: "Phòng thường",
  dual_meter: "Phòng 2 đồng hồ",
  mat_bang: "Mặt bằng",
};

export default async function AdminRoomsPage() {
  const supabase = await createClient();
  const { data: rooms } = await supabase.from("rooms").select("*").order("created_at", { ascending: true });

  return (
    <div className="space-y-6">
      <PageHeader title="Phòng trọ" description="Danh sách phòng, giá thuê và số người ở." />

      <AddRoomSection />

      {!rooms || rooms.length === 0 ? (
        <EmptyState
          illustration={<NoRoomsIllustration />}
          title="Chưa có phòng nào"
          description="Thêm phòng đầu tiên để bắt đầu quản lý tiền thuê, chỉ số điện nước và hóa đơn."
        />
      ) : (
        <DataList
          caption="Danh sách phòng"
          rows={rooms}
          getKey={(room) => room.id}
          rowHref={(room) => `/rooms/${room.id}`}
          columns={[
            { header: "Phòng", cell: (room) => room.name },
            { header: "Loại phòng", cell: (room) => ROOM_TYPE_LABEL_VI[room.room_type] },
            { header: "Số người", cell: (room) => room.num_occupants },
            { header: "Giá thuê", align: "right", cell: (room) => `${room.base_price.toLocaleString("vi-VN")} đ` },
          ]}
        />
      )}
    </div>
  );
}
