import { redirect } from "next/navigation";

// Cấu hình tính tiền đã gộp vào tab "Cấu hình" của trang phòng (issue #13). Giữ route này để link
// cũ (bookmark, thông báo) vẫn dẫn đúng chỗ.
export default async function BillingConfigDetailPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  redirect(`/rooms/${roomId}?tab=cau-hinh`);
}
