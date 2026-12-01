import { PageHeader } from "@/components/ui/page-header";
import { CreateRoomForm } from "../create-room-form";

export default function NewRoomPage() {
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader back={{ href: "/rooms", label: "Danh sách phòng" }} title="Thêm phòng" description="Cấu hình tính tiền chi tiết (đơn giá điện, chi phí khác) sửa sau ở tab Cấu hình của phòng." />
      <CreateRoomForm />
    </div>
  );
}
