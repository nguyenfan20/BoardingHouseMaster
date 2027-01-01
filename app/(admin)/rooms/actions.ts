"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { billingMonthFor, normalizeBillingDay } from "@/lib/billing/billing-cycle";
import { getActiveTenancy } from "@/lib/tenancies";
import type { RoomType, WaterCalcType } from "@/types";

export interface RoomActionResult {
  success: boolean;
  error?: string;
}

export interface CreateRoomInput {
  name: string;
  roomType: RoomType;
  basePrice: number;
  numOccupants: number;
  waterCalcType: WaterCalcType;
  waterRate: number;
  /** Ngày chốt 1..31 (issue #13 — trước đây luôn mặc định 1, phải vào Cấu hình sửa). */
  billingDay: number;
  allowTenantMeterInput: boolean;
}

function validateRoomBasics(input: { name: string; basePrice: number; numOccupants: number }): string | null {
  if (!input.name.trim()) return "Vui lòng nhập tên phòng.";
  if (!Number.isFinite(input.basePrice) || input.basePrice < 0) return "Giá thuê không hợp lệ.";
  if (!Number.isInteger(input.numOccupants) || input.numOccupants < 1) return "Số người phải là số nguyên từ 1 trở lên.";
  return null;
}

export async function createRoom(input: CreateRoomInput): Promise<RoomActionResult & { roomId?: string }> {
  await requireAdmin();
  const invalid = validateRoomBasics(input);
  if (invalid) return { success: false, error: invalid };

  const supabase = await createClient();
  const { data: room, error } = await supabase
    .from("rooms")
    .insert({
      name: input.name.trim(),
      room_type: input.roomType,
      base_price: input.basePrice,
      num_occupants: input.numOccupants,
    })
    .select()
    .single();
  if (error || !room) return { success: false, error: "Không thể tạo phòng. Vui lòng thử lại." };

  // Mặc định billing_config theo loại phòng — xem docs/BILLING.md §2 (invariant: chỉ MỘT
  // trong hai electricity_tax_percent / dual_meter_surcharge_percent khác 0).
  const isMatBang = input.roomType === "mat_bang";
  const { error: cfgError } = await supabase.from("billing_config").insert({
    room_id: room.id,
    has_dual_meter: input.roomType !== "normal",
    electricity_tax_percent: isMatBang ? 0 : 4.5,
    dual_meter_surcharge_percent: isMatBang ? 10 : 0,
    water_calc_type: input.waterCalcType,
    water_rate: input.waterRate,
    billing_day: normalizeBillingDay(input.billingDay),
    allow_tenant_meter_input: input.allowTenantMeterInput,
    other_fees: [],
  });
  if (cfgError) return { success: false, error: "Đã tạo phòng nhưng không lưu được cấu hình tính tiền — sửa ở tab Cấu hình." };

  revalidatePath("/rooms");
  revalidatePath("/closing");
  return { success: true, roomId: room.id };
}

/**
 * Sửa tên / giá thuê / số người (issue #13). `num_occupants` ảnh hưởng trực tiếp tiền nước tính
 * theo người — chỉ áp cho hóa đơn tạo SAU khi sửa (hóa đơn cũ giữ snapshot, docs/BILLING.md §6).
 * Không cho đổi loại phòng ở đây: loại phòng quyết định 1/2 đồng hồ và chỉ số đã nhập.
 */
export async function updateRoom(
  roomId: string,
  input: { name: string; basePrice: number; numOccupants: number }
): Promise<RoomActionResult> {
  await requireAdmin();
  const invalid = validateRoomBasics(input);
  if (invalid) return { success: false, error: invalid };

  const supabase = await createClient();
  const { error } = await supabase
    .from("rooms")
    .update({ name: input.name.trim(), base_price: input.basePrice, num_occupants: input.numOccupants })
    .eq("id", roomId);
  if (error) return { success: false, error: "Không thể lưu thông tin phòng. Vui lòng thử lại." };

  revalidatePath("/rooms");
  revalidatePath(`/rooms/${roomId}`);
  revalidatePath("/closing");
  return { success: true };
}

/**
 * Ngưng / mở lại phòng (`rooms.is_active`). Phòng ngưng bị ẩn khỏi dashboard, Chốt tháng và cron
 * tạo hóa đơn tự động. Chặn ngưng khi phòng còn người thuê — gỡ người thuê trước.
 */
export async function setRoomActive(roomId: string, active: boolean): Promise<RoomActionResult> {
  await requireAdmin();
  const supabase = await createClient();

  if (!active) {
    if (await getActiveTenancy(supabase, roomId)) {
      return { success: false, error: "Phòng đang có lượt thuê — bấm “Trả phòng” (quyết toán) trước khi ngưng phòng." };
    }
    const { count } = await supabase
      .from("users")
      .select("id", { count: "exact", head: true })
      .eq("room_id", roomId)
      .eq("role", "tenant");
    if ((count ?? 0) > 0) {
      return { success: false, error: "Phòng còn người thuê — gỡ người thuê ở tab Người thuê trước khi ngưng phòng." };
    }
  }

  const { data, error } = await supabase
    .from("rooms")
    .update({ is_active: active })
    .eq("id", roomId)
    .is("deleted_at", null)
    .select("id");
  if (!error && data.length === 0) return { success: false, error: "Phòng đã xoá — khôi phục phòng trước." };
  if (error) return { success: false, error: "Không thể cập nhật trạng thái phòng. Vui lòng thử lại." };

  revalidatePath("/rooms");
  revalidatePath(`/rooms/${roomId}`);
  revalidatePath("/dashboard");
  revalidatePath("/closing");
  return { success: true };
}

function revalidateRoomLists(roomId: string) {
  for (const path of ["/rooms", `/rooms/${roomId}`, "/dashboard", "/closing", "/billing-config", "/history", "/room-invoices"]) revalidatePath(path);
}

export interface DeleteRoomResult extends RoomActionResult {
  /** true = phòng có hóa đơn, được giữ ở trang Lịch sử; false = đã xoá hẳn. */
  kept?: boolean;
}

/**
 * Xoá phòng (docs/SCHEMA.md Quyết định #17): phòng ĐÃ có hóa đơn → ẩn (`deleted_at`) và giữ ở trang Lịch sử
 * cùng hóa đơn, cọc, chỉ số; phòng CHƯA có hóa đơn nào → xoá hẳn. Chặn khi còn lượt thuê/người thuê.
 */
export async function deleteRoom(roomId: string): Promise<DeleteRoomResult> {
  await requireAdmin();
  const supabase = await createClient();
  const [tenancies, tenants, invoices] = await Promise.all([
    supabase.from("tenancies").select("id", { count: "exact", head: true }).eq("room_id", roomId).is("end_month", null),
    supabase.from("users").select("id", { count: "exact", head: true }).eq("room_id", roomId).eq("role", "tenant"),
    supabase.from("invoices").select("id", { count: "exact", head: true }).eq("room_id", roomId),
  ]);
  // Không đếm được (lỗi hoặc thiếu số) thì không xoá — tránh xoá hẳn nhầm phòng có hóa đơn.
  if (tenancies.error || tenants.error || invoices.error || tenancies.count === null || tenants.count === null || invoices.count === null) {
    return { success: false, error: "Không kiểm tra được dữ liệu của phòng. Vui lòng thử lại." };
  }
  if (tenancies.count > 0) return { success: false, error: "Phòng đang có lượt thuê — bấm “Trả phòng” trước khi xoá." };
  if (tenants.count > 0) return { success: false, error: "Phòng còn người thuê — gỡ người thuê ở tab Người thuê trước khi xoá." };

  const kept = invoices.count > 0;
  if (kept) {
    const now = new Date().toISOString();
    const { error } = await supabase.from("rooms").update({ deleted_at: now, is_active: false }).eq("id", roomId);
    if (error) return { success: false, error: "Không thể xoá phòng. Vui lòng thử lại." };
    await supabase.from("room_invites").update({ revoked_at: now }).eq("room_id", roomId).is("used_at", null).is("revoked_at", null);
  } else {
    const { error } = await supabase.from("rooms").delete().eq("id", roomId);
    if (error) return { success: false, error: "Không thể xoá phòng. Vui lòng thử lại." };
  }

  revalidateRoomLists(roomId);
  return { success: true, kept };
}

/** Khôi phục phòng đã xoá — về trạng thái Ngưng, admin tự mở lại. */
export async function restoreRoom(roomId: string): Promise<RoomActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("rooms").update({ deleted_at: null }).eq("id", roomId);
  if (error) return { success: false, error: "Không thể khôi phục phòng. Vui lòng thử lại." };
  revalidateRoomLists(roomId);
  return { success: true };
}

/**
 * Gỡ người thuê đã trả phòng: `users.room_id = null` (RLS: admin UPDATE mọi dòng users, docs/RLS.md).
 * Tài khoản vẫn còn, đăng nhập sẽ thấy "chưa được gán phòng" và không xem được hóa đơn của phòng
 * cũ nữa (RLS invoices theo my_room_id()). Muốn ở lại phòng khác thì gửi link mời của phòng đó.
 */
export async function removeTenantFromRoom(userId: string, roomId: string): Promise<RoomActionResult> {
  await requireAdmin();
  const supabase = await createClient();

  // Người cuối cùng đi = trả phòng: phải quyết toán cọc + chỉ số cuối, không chỉ gỡ tài khoản.
  if (await getActiveTenancy(supabase, roomId)) {
    const { count } = await supabase
      .from("users")
      .select("id", { count: "exact", head: true })
      .eq("room_id", roomId)
      .eq("role", "tenant");
    if ((count ?? 0) <= 1) {
      return { success: false, error: "Đây là người thuê cuối cùng — dùng “Trả phòng” để quyết toán cọc thay vì gỡ." };
    }
  }

  const { data, error } = await supabase
    .from("users")
    .update({ room_id: null })
    .eq("id", userId)
    .eq("room_id", roomId)
    .eq("role", "tenant")
    .select("id");
  if (error) return { success: false, error: "Không thể gỡ người thuê. Vui lòng thử lại." };
  if (!data || data.length === 0) return { success: false, error: "Người này không còn ở phòng này." };

  // Rời giữa lượt thuê: vẫn xem lại được tới kỳ đang chốt, không thấy các kỳ sau (tenancy_members.until_month).
  const tenancy = await getActiveTenancy(supabase, roomId);
  if (tenancy) {
    const { data: config } = await supabase.from("billing_config").select("billing_day").eq("room_id", roomId).single();
    let untilMonth = billingMonthFor(config?.billing_day ?? 1);
    if (untilMonth < tenancy.start_month) untilMonth = tenancy.start_month;
    await supabase.from("tenancy_members").update({ until_month: untilMonth }).eq("tenancy_id", tenancy.id).eq("user_id", userId);
  }

  revalidatePath(`/rooms/${roomId}`);
  revalidatePath("/rooms");
  return { success: true };
}
