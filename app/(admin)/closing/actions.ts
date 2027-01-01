"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { validateMeterReading } from "@/lib/billing/meter-reading";
import { formatMonthLabel } from "@/lib/utils";
import { generateInvoiceForRoom } from "../rooms/[roomId]/actions";
import { getTenancyForMonth } from "@/lib/tenancies";
import type { MeterKey, SavedReading } from "./types";

export interface ClosingActionResult {
  success: boolean;
  error?: string;
}

const METER_LABEL: Record<MeterKey, string> = {
  single: "Điện",
  indoor: "Điện trong nhà",
  outdoor: "Điện ngoài trời",
  water: "Nước",
};

/**
 * Lưu chỉ số của một phòng trên màn Chốt tháng (issue #11). Validate HẾT rồi mới ghi để không
 * lưu dở. `recorded_by = 'admin'`, upsert theo unique key — giống upsertMeterReadingAsAdmin.
 */
export async function saveClosingReadings(
  roomId: string,
  month: string,
  readings: Partial<Record<MeterKey, SavedReading>>
): Promise<ClosingActionResult> {
  await requireAdmin();
  if (!/^\d{4}-\d{2}-01$/.test(month)) return { success: false, error: "Kỳ không hợp lệ." };

  const entries = Object.entries(readings) as [MeterKey, SavedReading][];
  if (entries.length === 0) return { success: false, error: "Chưa nhập chỉ số nào." };
  for (const [key, r] of entries) {
    const err = validateMeterReading(r.oldIndex, r.newIndex);
    if (err) return { success: false, error: `${METER_LABEL[key]}: ${err}` };
  }

  const supabase = await createClient();
  const { data: invoice } = await supabase
    .from("invoices")
    .select("status")
    .eq("room_id", roomId)
    .eq("month", month)
    .eq("kind", "monthly")
    .maybeSingle();
  if (invoice) {
    return {
      success: false,
      error: `Kỳ ${formatMonthLabel(month)} đã có hóa đơn — sửa chỉ số ở trang phòng rồi tạo lại hóa đơn.`,
    };
  }

  const meterRows = entries
    .filter(([key]) => key !== "water")
    .map(([key, r]) => ({
      room_id: roomId,
      month,
      meter_type: key as "single" | "indoor" | "outdoor",
      old_index: r.oldIndex,
      new_index: r.newIndex,
      recorded_by: "admin" as const,
    }));
  if (meterRows.length > 0) {
    const { error } = await supabase.from("meter_readings").upsert(meterRows, { onConflict: "room_id,month,meter_type" });
    if (error) return { success: false, error: "Không thể lưu chỉ số điện. Vui lòng thử lại." };
  }
  const water = readings.water;
  if (water) {
    const { error } = await supabase
      .from("water_readings")
      .upsert({ room_id: roomId, month, old_index: water.oldIndex, new_index: water.newIndex }, { onConflict: "room_id,month" });
    if (error) return { success: false, error: "Không thể lưu chỉ số nước. Vui lòng thử lại." };
  }

  revalidatePath("/closing");
  revalidatePath(`/rooms/${roomId}`);
  revalidatePath("/meter-input");
  return { success: true };
}

export interface BulkInvoiceResult {
  created: { roomId: string; totalAmount: number }[];
  failed: { roomId: string; error: string }[];
}

/**
 * "Tạo hóa đơn cho các phòng đã đủ chỉ số": gọi lần lượt generateInvoiceForRoom (cùng logic,
 * cùng thông báo cho tenant như tạo từng phòng). Một phòng lỗi không chặn các phòng khác.
 */
export async function generateInvoicesForRooms(rooms: { roomId: string; month: string }[]): Promise<BulkInvoiceResult> {
  await requireAdmin();
  const result: BulkInvoiceResult = { created: [], failed: [] };
  for (const { roomId, month } of rooms) {
    try {
      const r = await generateInvoiceForRoom(roomId, month);
      if (r.success) result.created.push({ roomId, totalAmount: r.totalAmount ?? 0 });
      else result.failed.push({ roomId, error: r.error ?? "Có lỗi xảy ra." });
    } catch (e) {
      result.failed.push({ roomId, error: e instanceof Error ? e.message : "Có lỗi xảy ra." });
    }
  }
  revalidatePath("/closing");
  revalidatePath("/dashboard");
  revalidatePath("/room-invoices");
  return result;
}

/**
 * Hóa đơn kỳ đó đã thu tiền thật (paid với total > 0) thì không đổi khoản trừ nữa. Hóa đơn 0 đ
 * ("không cần thu") hoặc chưa thu thì vẫn đổi được — admin tạo lại hóa đơn để áp dụng.
 */
async function creditsLockedReason(
  supabase: Awaited<ReturnType<typeof createClient>>,
  roomId: string,
  month: string
): Promise<{ locked: string | null; invoiceExists: boolean }> {
  const { data: invoice } = await supabase
    .from("invoices")
    .select("status, total_amount")
    .eq("room_id", roomId)
    .eq("month", month)
    .eq("kind", "monthly")
    .maybeSingle();
  if ((await getTenancyForMonth(supabase, roomId, month))?.end_month) {
    return { locked: `Kỳ ${formatMonthLabel(month)} thuộc người thuê đã trả phòng — không đổi khoản trừ được nữa.`, invoiceExists: true };
  }
  if (invoice?.status === "paid" && invoice.total_amount > 0) {
    return { locked: `Hóa đơn kỳ ${formatMonthLabel(month)} đã thu tiền — không đổi khoản trừ được nữa.`, invoiceExists: true };
  }
  return { locked: null, invoiceExists: invoice !== null };
}

export interface CreditActionResult extends ClosingActionResult {
  /** Kỳ đó đã có hóa đơn → cần "Tạo / cập nhật hóa đơn" để áp dụng. */
  needsRegenerate?: boolean;
}

/** Thêm khoản admin thiếu tenant, trừ vào hóa đơn kỳ `month` (admin chọn tháng) (docs/BILLING.md § 5b). */
export async function addInvoiceCredit(
  roomId: string,
  month: string,
  name: string,
  amount: number
): Promise<CreditActionResult> {
  const { user } = await requireAdmin();
  if (!/^\d{4}-\d{2}-01$/.test(month)) return { success: false, error: "Kỳ không hợp lệ." };
  if (!name.trim()) return { success: false, error: "Nhập tên khoản trừ." };
  if (!Number.isFinite(amount) || amount <= 0) return { success: false, error: "Số tiền phải lớn hơn 0." };

  const supabase = await createClient();
  const { locked, invoiceExists } = await creditsLockedReason(supabase, roomId, month);
  if (locked) return { success: false, error: locked };
  const tenancy = await getTenancyForMonth(supabase, roomId, month);
  if (!tenancy) return { success: false, error: `Kỳ ${formatMonthLabel(month)} không thuộc lượt thuê nào — chọn tháng khác.` };

  const { error } = await supabase.from("invoice_credits").insert({
    room_id: roomId,
    month,
    tenancy_id: tenancy.id,
    name: name.trim(),
    amount: Math.round(amount),
    created_by: user.id,
  });
  if (error) return { success: false, error: "Không thể lưu khoản trừ. Vui lòng thử lại." };

  revalidatePath("/closing");
  revalidatePath(`/rooms/${roomId}`);
  return { success: true, needsRegenerate: invoiceExists };
}

export async function deleteInvoiceCredit(creditId: string): Promise<CreditActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { data: credit } = await supabase.from("invoice_credits").select("room_id, month").eq("id", creditId).maybeSingle();
  if (!credit) return { success: false, error: "Khoản trừ không còn tồn tại." };
  const { locked, invoiceExists } = await creditsLockedReason(supabase, credit.room_id, credit.month);
  if (locked) return { success: false, error: locked };

  const { error } = await supabase.from("invoice_credits").delete().eq("id", creditId);
  if (error) return { success: false, error: "Không thể xoá khoản trừ. Vui lòng thử lại." };

  revalidatePath("/closing");
  revalidatePath(`/rooms/${credit.room_id}`);
  return { success: true, needsRegenerate: invoiceExists };
}
