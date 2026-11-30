"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createNotification } from "@/lib/notifications";
import { getAdminIds } from "@/lib/people";

export interface DeclareExtraFeeResult {
  success: boolean;
  error?: string;
}

export async function declareExtraFee(
  month: string,
  feeName: string,
  note?: string
): Promise<DeclareExtraFeeResult> {
  const { user, profile } = await requireRole("tenant");
  if (!profile.room_id) return { success: false, error: "Tài khoản chưa được gán phòng." };
  if (!feeName.trim()) return { success: false, error: "Vui lòng nhập tên phụ phí." };

  const supabase = await createClient();
  const { data: fee, error } = await supabase
    .from("extra_fees")
    .insert({
      room_id: profile.room_id,
      month,
      fee_name: feeName.trim(),
      amount: null,
      note: note?.trim() || null,
      status: "declared",
      created_by: user.id,
    })
    .select()
    .single();

  if (error || !fee) return { success: false, error: "Không thể gửi phụ phí. Vui lòng thử lại." };

  // Thông báo cho admin khi có phụ phí mới. Tìm admin bằng service role (lib/people.ts) — RLS
  // `users` không cho tenant đọc dòng admin, trước đây query này luôn rỗng nên admin không nhận được.
  try {
    const adminIds = await getAdminIds();
    const { data: room } = await supabase.from("rooms").select("name").eq("id", profile.room_id).single();
    const roomName = room?.name ?? "Một phòng";
    for (const adminId of adminIds) {
      await createNotification({
        userId: adminId,
        type: "general",
        title: `Phụ phí mới từ ${roomName}`,
        body: `${profile.full_name || "Khách thuê"} vừa khai báo phụ phí "${feeName.trim()}"`,
        relatedTable: "extra_fees",
        relatedId: fee.id,
      });
    }
  } catch {
    // Non-blocking notification
  }

  revalidatePath("/extra-fees");
  revalidatePath("/extra-fees-review");
  return { success: true };
}

/** Tenant hủy phụ phí do chính mình khai khi còn chờ duyệt (RLS migration 0009). */
export async function cancelMyExtraFee(feeId: string): Promise<DeclareExtraFeeResult> {
  const { user, profile } = await requireRole("tenant");
  if (!profile.room_id) return { success: false, error: "Tài khoản chưa được gán phòng." };

  const supabase = await createClient();
  const { data: deleted, error } = await supabase
    .from("extra_fees")
    .delete()
    .eq("id", feeId)
    .eq("room_id", profile.room_id)
    .eq("created_by", user.id)
    .in("status", ["declared", "pending"])
    .select("id");

  if (error) return { success: false, error: "Không thể hủy phụ phí. Vui lòng thử lại." };
  if (!deleted || deleted.length === 0) {
    return { success: false, error: "Phụ phí này đã được quản lý xử lý nên không hủy được nữa." };
  }

  revalidatePath("/extra-fees");
  revalidatePath("/extra-fees-review");
  return { success: true };
}
