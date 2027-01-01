"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { billingMonthFor } from "@/lib/billing/billing-cycle";
import { validateMeterReading } from "@/lib/billing/meter-reading";
import { getPreviousNewIndexes } from "@/lib/people";
import { getActiveTenancy } from "@/lib/tenancies";
import { formatMonthLabel } from "@/lib/utils";
import type { MeterType } from "@/types";

export interface SubmitResult {
  success: boolean;
  error?: string;
}

export interface ReadingInput {
  oldIndex: number;
  newIndex: number;
}

export interface TenantReadingsInput {
  single?: ReadingInput;
  indoor?: ReadingInput;
  outdoor?: ReadingInput;
  water?: ReadingInput;
}

const METER_LABEL: Record<MeterType, string> = {
  single: "Điện",
  indoor: "Điện đồng hồ trong",
  outdoor: "Điện đồng hồ ngoài",
};

/**
 * Lưu chỉ số điện (+ nước nếu tính theo m³) của kỳ đang chốt — docs/SERVER_ACTIONS.md § Tenant — Meter input.
 * Không nhận `month` từ client: kỳ = billingMonthFor(billing_day) theo giờ VN, cùng kỳ admin chốt (issue #4).
 * Chỉ số cũ lấy từ kỳ trước; chỉ dùng số client gửi khi chưa có kỳ trước.
 */
export async function submitTenantReadings(input: TenantReadingsInput): Promise<SubmitResult> {
  const { profile } = await requireRole("tenant");
  const roomId = profile.room_id;
  if (!roomId) return { success: false, error: "Tài khoản chưa được gán phòng." };

  const supabase = await createClient();
  const { data: config } = await supabase
    .from("billing_config")
    .select("allow_tenant_meter_input, has_dual_meter, water_calc_type, billing_day")
    .eq("room_id", roomId)
    .single();
  if (!config?.allow_tenant_meter_input) {
    return { success: false, error: "Phòng này chưa được phép tự nhập chỉ số. Vui lòng liên hệ quản lý." };
  }

  const month = billingMonthFor(config.billing_day);
  const monthLabel = formatMonthLabel(month);

  // Kỳ trước kỳ đầu lượt thuê là của người thuê trước (docs/SCHEMA.md Quyết định #14).
  const tenancy = await getActiveTenancy(supabase, roomId);
  if (!tenancy || month < tenancy.start_month) {
    return {
      success: false,
      error: tenancy
        ? `Kỳ đầu tiên của bạn là ${formatMonthLabel(tenancy.start_month)} — chưa tới kỳ nhập chỉ số.`
        : "Phòng chưa có lượt thuê. Vui lòng liên hệ quản lý.",
    };
  }

  const [{ data: invoice }, { data: meterRows }, previous] = await Promise.all([
    supabase.from("invoices").select("id").eq("room_id", roomId).eq("month", month).eq("kind", "monthly").maybeSingle(),
    supabase
      .from("meter_readings")
      .select("month, meter_type, new_index, recorded_by")
      .eq("room_id", roomId)
      .eq("month", month),
    // Chỉ số mới kỳ trước có thể thuộc người thuê trước → đọc bằng service role, chỉ lấy con số.
    getPreviousNewIndexes(roomId, month),
  ]);

  if (invoice) {
    return {
      success: false,
      error: `Kỳ ${monthLabel} đã có hóa đơn nên không sửa được chỉ số. Vui lòng liên hệ quản lý.`,
    };
  }
  if ((meterRows ?? []).some((r) => r.month === month && r.recorded_by === "admin")) {
    return {
      success: false,
      error: `Quản lý đã nhập chỉ số kỳ ${monthLabel}. Vui lòng liên hệ quản lý nếu cần sửa.`,
    };
  }

  const meterTypes: MeterType[] = config.has_dual_meter ? ["indoor", "outdoor"] : ["single"];

  // Chuẩn hoá + validate hết trước khi ghi, tránh lưu dở một nửa.
  const meterRowsToSave: { meter_type: MeterType; old_index: number; new_index: number }[] = [];
  for (const type of meterTypes) {
    const reading = input[type];
    if (!reading) return { success: false, error: `Thiếu chỉ số ${METER_LABEL[type].toLowerCase()}.` };
    const oldIndex = previous[type] ?? reading.oldIndex;
    const err = validateMeterReading(oldIndex, reading.newIndex);
    if (err) return { success: false, error: `${METER_LABEL[type]}: ${err}` };
    meterRowsToSave.push({ meter_type: type, old_index: oldIndex, new_index: reading.newIndex });
  }

  let waterToSave: { old_index: number; new_index: number } | null = null;
  if (config.water_calc_type === "per_m3") {
    if (!input.water) return { success: false, error: "Thiếu chỉ số nước." };
    const oldIndex = previous.water ?? input.water.oldIndex;
    const err = validateMeterReading(oldIndex, input.water.newIndex);
    if (err) return { success: false, error: `Nước: ${err}` };
    waterToSave = { old_index: oldIndex, new_index: input.water.newIndex };
  }

  const { error: meterError } = await supabase.from("meter_readings").upsert(
    meterRowsToSave.map((r) => ({ ...r, room_id: roomId, month, recorded_by: "tenant" as const })),
    { onConflict: "room_id,month,meter_type" }
  );
  if (meterError) return { success: false, error: "Không thể lưu chỉ số điện. Vui lòng thử lại." };

  if (waterToSave) {
    const { error: waterError } = await supabase
      .from("water_readings")
      .upsert({ ...waterToSave, room_id: roomId, month }, { onConflict: "room_id,month" });
    if (waterError) return { success: false, error: "Không thể lưu chỉ số nước. Vui lòng thử lại." };
  }

  revalidatePath("/meter-input");
  revalidatePath(`/rooms/${roomId}`);
  return { success: true };
}
