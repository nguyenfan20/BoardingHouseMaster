"use server";

// Nhận phòng / sửa cọc / Trả phòng (quyết toán) — docs/SCHEMA.md Quyết định #14, docs/BILLING.md § 9.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { validateMeterReading } from "@/lib/billing/meter-reading";
import { calculateInvoice } from "@/lib/billing/generate-invoice";
import { applyCredits } from "@/lib/billing/credits";
import { loadCreditsContext } from "@/lib/invoice-credits";
import { buildInvoiceInput, selectEligibleExtraFees, toExtraFeeItems } from "@/lib/billing/build-invoice-input";
import {
  calculateSettlement,
  depositFor,
  firstMonthForMoveIn,
  settlementMonthFor,
  type HandoverItem,
} from "@/lib/billing/settlement";
import { getActiveTenancy, getLastEndMonth } from "@/lib/tenancies";
import { buildTransferContent, buildVietQrUrl } from "@/lib/vietqr";
import { createNotification } from "@/lib/notifications";
import { formatMonthLabel } from "@/lib/utils";
import type { Json } from "@/types/database";

export interface TenancyActionResult {
  success: boolean;
  error?: string;
}

const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00`).getTime());
const localDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

function revalidateRoom(roomId: string) {
  revalidatePath(`/rooms/${roomId}`);
  revalidatePath("/rooms");
  revalidatePath("/closing");
  revalidatePath("/dashboard");
  revalidatePath("/room-invoices");
}

/**
 * Nhận phòng: mở lượt thuê mới (phòng phải đang trống). Cọc = giá phòng × 1 hoặc 2 tháng.
 * Kỳ đầu mặc định theo firstMonthForMoveIn; admin chọn kỳ khác được nhưng phải sau kỳ cuối của lượt trước.
 */
export async function startTenancy(
  roomId: string,
  input: { moveInDate: string; depositMonths: 1 | 2; startMonth?: string }
): Promise<TenancyActionResult> {
  await requireAdmin();
  if (!isIsoDate(input.moveInDate)) return { success: false, error: "Ngày vào ở không hợp lệ." };
  if (input.depositMonths !== 1 && input.depositMonths !== 2) return { success: false, error: "Cọc chỉ chọn 1 hoặc 2 tháng." };

  const supabase = await createClient();
  const [{ data: room }, { data: config }, active, lastEnd] = await Promise.all([
    supabase.from("rooms").select("base_price, is_active").eq("id", roomId).single(),
    supabase.from("billing_config").select("billing_day").eq("room_id", roomId).single(),
    getActiveTenancy(supabase, roomId),
    getLastEndMonth(supabase, roomId),
  ]);
  if (!room || !config) return { success: false, error: "Không tìm thấy phòng." };
  if (!room.is_active) return { success: false, error: "Phòng đang ngưng — mở lại phòng trước." };
  if (active) return { success: false, error: "Phòng đang có người thuê — trả phòng trước khi nhận người mới." };

  let startMonth = firstMonthForMoveIn(config.billing_day, localDate(input.moveInDate), lastEnd);
  if (input.startMonth) {
    if (!/^\d{4}-\d{2}$/.test(input.startMonth)) return { success: false, error: "Kỳ đầu không hợp lệ." };
    const chosen = `${input.startMonth}-01`;
    if (lastEnd && chosen <= lastEnd) {
      return { success: false, error: `Kỳ đầu phải sau kỳ quyết toán của người trước (${formatMonthLabel(lastEnd)}).` };
    }
    startMonth = chosen;
  }

  const { error } = await supabase.from("tenancies").insert({
    room_id: roomId,
    move_in_date: input.moveInDate,
    start_month: startMonth,
    deposit_months: input.depositMonths,
    deposit_amount: depositFor(room.base_price, input.depositMonths),
  });
  if (error) return { success: false, error: "Không thể nhận phòng. Vui lòng thử lại." };

  revalidateRoom(roomId);
  return { success: true };
}

/** Sửa số tháng cọc (lượt thuê cũ tạo từ dữ liệu trước đây chưa có cọc). Cọc = giá phòng hiện tại × số tháng. */
export async function updateTenancyDeposit(tenancyId: string, depositMonths: 1 | 2): Promise<TenancyActionResult> {
  await requireAdmin();
  if (depositMonths !== 1 && depositMonths !== 2) return { success: false, error: "Cọc chỉ chọn 1 hoặc 2 tháng." };
  const supabase = await createClient();
  const { data: tenancy } = await supabase.from("tenancies").select("room_id, end_month").eq("id", tenancyId).single();
  if (!tenancy) return { success: false, error: "Không tìm thấy lượt thuê." };
  if (tenancy.end_month) return { success: false, error: "Lượt thuê đã quyết toán, không sửa cọc được." };
  const { data: room } = await supabase.from("rooms").select("base_price").eq("id", tenancy.room_id).single();
  if (!room) return { success: false, error: "Không tìm thấy phòng." };

  const { error } = await supabase
    .from("tenancies")
    .update({ deposit_months: depositMonths, deposit_amount: depositFor(room.base_price, depositMonths) })
    .eq("id", tenancyId);
  if (error) return { success: false, error: "Không thể lưu tiền cọc. Vui lòng thử lại." };
  revalidateRoom(tenancy.room_id);
  return { success: true };
}

export interface SettleInput {
  moveOutDate: string;
  /** Chỉ số cuối của từng đồng hồ: single | indoor+outdoor, + water nếu tính nước theo m³. */
  readings: Partial<Record<"single" | "indoor" | "outdoor" | "water", { oldIndex: number; newIndex: number }>>;
  handoverItems: HandoverItem[];
  handoverNote: string;
  /** Trừ các hóa đơn chưa thu của lượt thuê vào tiền cọc. */
  deductUnpaid: boolean;
}

export interface SettleResult extends TenancyActionResult {
  invoiceId?: string;
  refundAmount?: number;
  owedAmount?: number;
}

/**
 * Trả phòng: lưu chỉ số cuối, tính hóa đơn kỳ quyết toán (đủ tháng tiền phòng) + khoản bàn giao
 * (+ hóa đơn chưa thu nếu chọn) − tiền cọc, tạo hóa đơn `kind = 'settlement'` (QR chỉ khi còn phải
 * trả), đóng lượt thuê, gỡ người thuê khỏi phòng (họ vẫn xem lại được lượt thuê của mình).
 */
export async function settleTenancy(tenancyId: string, input: SettleInput): Promise<SettleResult> {
  await requireAdmin();
  if (!isIsoDate(input.moveOutDate)) return { success: false, error: "Ngày trả phòng không hợp lệ." };

  const supabase = await createClient();
  const { data: tenancy } = await supabase.from("tenancies").select("*").eq("id", tenancyId).single();
  if (!tenancy) return { success: false, error: "Không tìm thấy lượt thuê." };
  if (tenancy.end_month) return { success: false, error: "Lượt thuê này đã quyết toán." };
  if (input.moveOutDate < tenancy.move_in_date) return { success: false, error: "Ngày trả phòng trước ngày vào ở." };
  const roomId = tenancy.room_id;

  const [{ data: room }, { data: config }] = await Promise.all([
    supabase.from("rooms").select("*").eq("id", roomId).single(),
    supabase.from("billing_config").select("*").eq("room_id", roomId).single(),
  ]);
  if (!room || !config) return { success: false, error: "Thiếu thông tin phòng hoặc cấu hình tính tiền." };

  // Kỳ quyết toán; người ở chưa tới kỳ đầu thì quyết toán luôn kỳ đầu.
  let month = settlementMonthFor(config.billing_day, localDate(input.moveOutDate));
  if (month < tenancy.start_month) month = tenancy.start_month;

  const { data: existing } = await supabase.from("invoices").select("id, status").eq("room_id", roomId).eq("month", month).maybeSingle();
  if (existing?.status === "paid") {
    return { success: false, error: `Hóa đơn kỳ ${formatMonthLabel(month)} đã thanh toán — không tạo quyết toán đè lên được.` };
  }

  // ── Chỉ số cuối ──
  const meterTypes = config.has_dual_meter ? (["indoor", "outdoor"] as const) : (["single"] as const);
  for (const key of [...meterTypes, ...(config.water_calc_type === "per_m3" ? (["water"] as const) : [])]) {
    const r = input.readings[key];
    if (!r) return { success: false, error: "Thiếu chỉ số cuối." };
    const err = validateMeterReading(r.oldIndex, r.newIndex);
    if (err) return { success: false, error: `${key === "water" ? "Nước" : "Điện"}: ${err}` };
  }
  const meterRows = meterTypes.map((t) => ({
    room_id: roomId,
    month,
    meter_type: t,
    old_index: input.readings[t]!.oldIndex,
    new_index: input.readings[t]!.newIndex,
    recorded_by: "admin" as const,
  }));
  const { error: meterError } = await supabase.from("meter_readings").upsert(meterRows, { onConflict: "room_id,month,meter_type" });
  if (meterError) return { success: false, error: "Không lưu được chỉ số điện cuối." };
  const water = input.readings.water;
  if (config.water_calc_type === "per_m3" && water) {
    const { error } = await supabase
      .from("water_readings")
      .upsert({ room_id: roomId, month, old_index: water.oldIndex, new_index: water.newIndex }, { onConflict: "room_id,month" });
    if (error) return { success: false, error: "Không lưu được chỉ số nước cuối." };
  }

  // ── Hóa đơn kỳ cuối (đủ tháng) — cùng logic tạo hóa đơn thường ──
  const [{ data: approvedFees }, { data: roomInvoices }, { data: tenancyUnpaid }, { data: bankInfo }] = await Promise.all([
    supabase
      .from("extra_fees")
      .select("id, fee_name, amount, note, status, month, invoice_id")
      .eq("room_id", roomId)
      .eq("status", "approved")
      .lte("month", month),
    supabase.from("invoices").select("id, month, status").eq("room_id", roomId),
    supabase
      .from("invoices")
      .select("id, month, total_amount")
      .eq("tenancy_id", tenancyId)
      .eq("status", "unpaid")
      .lt("month", month)
      .order("month"),
    supabase.from("bank_info").select("*").limit(1).maybeSingle(),
  ]);
  const eligibleFees = selectEligibleExtraFees(approvedFees ?? [], roomInvoices ?? [], month);
  const built = buildInvoiceInput({
    room,
    config,
    meterReadings: meterRows,
    waterReading: water ? { old_index: water.oldIndex, new_index: water.newIndex } : null,
    extraFees: toExtraFeeItems(eligibleFees, month),
  });
  if (!built.ok) return { success: false, error: built.error };
  // Khoản trừ cho tenant kỳ cuối + phần trừ chuyển từ kỳ trước; phần còn dư cộng vào hoàn cọc (§ 5b, § 9).
  const credits = await loadCreditsContext(supabase, roomId, month, tenancyId);
  const finalPeriod = applyCredits(calculateInvoice(built.input), credits.items, credits.carryIn);

  const unpaid = input.deductUnpaid
    ? (tenancyUnpaid ?? []).map((i) => ({ id: i.id, month: i.month, amount: i.total_amount }))
    : [];
  const settlement = calculateSettlement({
    finalPeriod,
    handoverItems: input.handoverItems,
    unpaidInvoices: unpaid,
    depositAmount: tenancy.deposit_amount ?? 0,
    depositMonths: tenancy.deposit_months,
    moveOutDate: input.moveOutDate,
    handoverNote: input.handoverNote,
  });

  // QR chỉ khi tenant còn phải trả thêm (quyết định chủ dự án).
  const qrUrl =
    settlement.owedAmount > 0 && bankInfo
      ? buildVietQrUrl({
          bankCode: bankInfo.bank_code,
          accountNo: bankInfo.account_no,
          accountName: bankInfo.account_name,
          amount: settlement.owedAmount,
          addInfo: buildTransferContent(room.name, month),
        })
      : null;

  const { data: saved, error: invoiceError } = await supabase
    .from("invoices")
    .upsert(
      {
        room_id: roomId,
        month,
        kind: "settlement",
        tenancy_id: tenancyId,
        breakdown: { ...finalPeriod, settlement } as unknown as Json,
        total_amount: settlement.owedAmount,
        qr_url: qrUrl,
        status: "unpaid",
        paid_at: null,
      },
      { onConflict: "room_id,month" }
    )
    .select("id")
    .single();
  if (invoiceError || !saved) return { success: false, error: "Không thể lưu hóa đơn quyết toán. Vui lòng thử lại." };

  if (eligibleFees.length > 0) {
    await supabase.from("extra_fees").update({ invoice_id: saved.id }).in("id", eligibleFees.map((f) => f.id));
  }
  if (unpaid.length > 0) {
    // Đã trừ vào cọc = coi như đã thu.
    await supabase
      .from("invoices")
      .update({ status: "paid", paid_at: new Date().toISOString() })
      .in("id", unpaid.map((i) => i.id));
  }

  const { error: tenancyError } = await supabase
    .from("tenancies")
    .update({
      end_month: month,
      move_out_date: input.moveOutDate,
      handover_note: settlement.handoverNote,
      settlement_invoice_id: saved.id,
    })
    .eq("id", tenancyId);
  if (tenancyError) return { success: false, error: "Đã tạo hóa đơn quyết toán nhưng không đóng được lượt thuê — thử lại." };

  // Gỡ người thuê khỏi phòng; họ vẫn là thành viên lượt thuê → xem lại được hóa đơn của mình.
  const { data: members } = await supabase.from("tenancy_members").select("user_id").eq("tenancy_id", tenancyId);
  const memberIds = (members ?? []).map((m) => m.user_id);
  if (memberIds.length > 0) {
    await supabase.from("users").update({ room_id: null }).in("id", memberIds).eq("room_id", roomId);
  }

  try {
    for (const userId of memberIds) {
      await createNotification({
        userId,
        type: "invoice_created",
        title: `Quyết toán trả phòng ${room.name}`,
        body:
          settlement.owedAmount > 0
            ? `Sau khi trừ cọc, bạn còn phải trả ${settlement.owedAmount.toLocaleString("vi-VN")} đ.`
            : `Sau khi trừ các khoản, bạn được hoàn lại ${settlement.refundAmount.toLocaleString("vi-VN")} đ tiền cọc.`,
        relatedTable: "invoices",
        relatedId: saved.id,
      });
    }
  } catch {
    // Non-blocking
  }

  revalidateRoom(roomId);
  revalidatePath(`/room-invoices/${saved.id}`);
  return { success: true, invoiceId: saved.id, refundAmount: settlement.refundAmount, owedAmount: settlement.owedAmount };
}

