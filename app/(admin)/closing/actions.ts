"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { validateMeterReading } from "@/lib/billing/meter-reading";
import { formatMonthLabel } from "@/lib/utils";
import { generateInvoiceForRoom } from "../rooms/[roomId]/actions";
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
