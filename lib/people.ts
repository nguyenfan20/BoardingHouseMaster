// Đọc thông tin người KHÁC mà RLS `users` không cho tenant tự đọc (tenant chỉ SELECT được dòng
// của chính mình — docs/RLS.md § users). Dùng service role, chỉ lấy đúng cột cần hiển thị.
// CHỈ gọi từ Server Component/Action đã kiểm tra role (requireRolePage/requireRole) —
// không bao giờ import vào Client Component.
import { createServiceRoleClient } from "@/lib/supabase/server";

export interface LandlordContact {
  fullName: string | null;
  phone: string | null;
}

/** SĐT liên hệ chủ nhà = `users.phone` của tài khoản admin (quyết định issue #10). */
export async function getLandlordContacts(): Promise<LandlordContact[]> {
  const { data } = await createServiceRoleClient()
    .from("users")
    .select("full_name, phone")
    .eq("role", "admin")
    .order("created_at", { ascending: true });
  return (data ?? []).map((u) => ({ fullName: u.full_name, phone: u.phone }));
}

/** Họ tên người cùng phòng (trừ chính mình). Chỉ họ tên — không lộ SĐT/email (quyết định issue #10). */
export async function getRoommateNames(roomId: string, excludeUserId: string): Promise<string[]> {
  const { data } = await createServiceRoleClient()
    .from("users")
    .select("full_name")
    .eq("room_id", roomId)
    .eq("role", "tenant")
    .neq("id", excludeUserId)
    .order("created_at", { ascending: true });
  return (data ?? []).map((u) => u.full_name?.trim() || "Chưa đặt tên");
}

/** id các tài khoản admin — để gửi thông báo từ action của tenant (RLS không cho tenant tự tìm). */
export async function getAdminIds(): Promise<string[]> {
  const { data } = await createServiceRoleClient().from("users").select("id").eq("role", "admin");
  return (data ?? []).map((u) => u.id);
}
