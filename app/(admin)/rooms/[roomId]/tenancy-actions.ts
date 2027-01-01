"use server";

// Nhận phòng / sửa cọc / Trả phòng (quyết toán) — docs/SCHEMA.md Quyết định #14, docs/BILLING.md § 9.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { validateMeterReading, type MoveOutReadings } from "@/lib/billing/meter-reading";
import { selectEligibleExtraFees } from "@/lib/billing/build-invoice-input";
import { rowsOfTenancy } from "@/lib/billing/credits";
import {
  addMonths,
  calculateSettlement,
  depositFor,
  firstMonthForMoveIn,
  outstandingCredits,
  settlementSlot,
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
      return { success: false, error: `Kỳ đầu phải sau kỳ hóa đơn cuối của người trước (${formatMonthLabel(lastEnd)}).` };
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
  /** Chỉ số cuối (không bắt buộc, KHÔNG tính tiền) — lưu lại làm chỉ số đầu cho người thuê sau. */
  readings: Partial<Record<"single" | "indoor" | "outdoor" | "water", { oldIndex: number; newIndex: number }>>;
  /** Các khoản admin tự nhập (tiền phòng, điện, nước, vệ sinh, sửa chữa…). */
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
 * Trả phòng: các khoản admin nhập (+ hóa đơn chưa thu nếu chọn) − khoản trừ còn lại − tiền cọc.
 * KHÔNG tự cộng tiền phòng/điện/nước của kỳ nào (quyết định chủ dự án 2027-01-01). Lưu chỉ số cuối
 * nếu có, tạo hóa đơn `kind = 'settlement'` (QR chỉ khi còn phải trả), đóng lượt thuê, gỡ người thuê khỏi phòng (họ vẫn xem lại được lượt thuê của mình).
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

  if (input.handoverItems.some((i) => !i.name.trim() || !Number.isFinite(i.amount) || i.amount <= 0)) {
    return { success: false, error: "Mỗi khoản cần có tên và số tiền lớn hơn 0." };
  }

  const { data: allInvoices, error: roomInvoicesError } = await supabase
    .from("invoices")
    .select("id, month, status, kind, tenancy_id, total_amount, breakdown")
    .eq("room_id", roomId)
    .order("month");
  if (roomInvoicesError) return { success: false, error: "Không đọc được hóa đơn của phòng. Vui lòng thử lại." };
  // Lần trước đã lưu quyết toán nhưng chưa đóng được lượt thuê → ghi lại đúng hóa đơn đó, không coi là nợ cũ.
  const isOwnSettlement = (i: { kind: string; tenancy_id: string | null }) => i.kind === "settlement" && i.tenancy_id === tenancyId;
  const roomInvoices = (allInvoices ?? []).filter((i) => !isOwnSettlement(i));
  const ownSettlement = (allInvoices ?? []).find(isOwnSettlement);
  const monthlyInvoices = roomInvoices.filter((i) => i.kind === "monthly");
  const month =
    ownSettlement?.month ??
    settlementSlot(config.billing_day, localDate(input.moveOutDate), tenancy.start_month, monthlyInvoices.map((i) => i.month));

  // ── Chỉ số cuối (không bắt buộc) ──
  const meterTypes = config.has_dual_meter ? (["indoor", "outdoor"] as const) : (["single"] as const);
  for (const key of [...meterTypes, "water"] as const) {
    const r = input.readings[key];
    if (!r) continue;
    const err = validateMeterReading(r.oldIndex, r.newIndex);
    if (err) return { success: false, error: `${key === "water" ? "Nước" : "Điện"}: ${err}` };
  }
  // Chỉ số lúc trả phòng lưu ở lượt thuê, KHÔNG lưu thành chỉ số kỳ `month` (kỳ đó là của người thuê sau).
  // Chỉ số kỳ đó đã lỡ nhập trước thì coi là chỉ số cuối của người đang trả phòng.
  const [{ data: laterMeters, error: laterMetersError }, { data: laterWaters, error: laterWatersError }] = await Promise.all([
    supabase.from("meter_readings").select("meter_type, month, new_index").eq("room_id", roomId).gte("month", month).order("month"),
    supabase.from("water_readings").select("month, new_index").eq("room_id", roomId).gte("month", month).order("month"),
  ]);
  if (laterMetersError || laterWatersError) return { success: false, error: "Không đọc được chỉ số của phòng. Vui lòng thử lại." };
  const moveOutReadings: MoveOutReadings = {};
  for (const r of laterMeters ?? []) moveOutReadings[r.meter_type as "single" | "indoor" | "outdoor"] = r.new_index;
  for (const r of laterWaters ?? []) moveOutReadings.water = r.new_index;
  for (const key of [...meterTypes, "water"] as const) {
    const r = input.readings[key];
    if (r) moveOutReadings[key] = r.newIndex;
  }

  const [{ data: approvedFees }, { data: credits, error: creditsError }, { data: bankInfo }] = await Promise.all([
    supabase
      .from("extra_fees")
      .select("id, fee_name, amount, note, status, month, invoice_id, tenancy_id")
      .eq("room_id", roomId)
      .eq("status", "approved")
      .lte("month", month),
    supabase.from("invoice_credits").select("month, name, amount, tenancy_id").eq("room_id", roomId).order("month"),
    supabase.from("bank_info").select("*").limit(1).maybeSingle(),
  ]);
  if (creditsError) return { success: false, error: "Không đọc được khoản trừ. Vui lòng thử lại." };
  // Phụ phí chưa vào hóa đơn nào: chỉ gợi ý ở hộp thoại, không tự cộng; gắn vào quyết toán (bên dưới)
  // để không rơi sang hóa đơn của người thuê sau.
  const pendingFees = selectEligibleExtraFees(rowsOfTenancy(approvedFees ?? [], tenancyId), roomInvoices, month);

  const unpaid = input.deductUnpaid
    ? roomInvoices
        .filter((i) => i.tenancy_id === tenancyId && i.status === "unpaid")
        .map((i) => ({ id: i.id, month: i.month, amount: i.total_amount }))
    : [];
  const outstanding = outstandingCredits({
    tenancyId,
    startMonth: tenancy.start_month,
    credits: credits ?? [],
    roomInvoices: monthlyInvoices,
  });
  const settlement = calculateSettlement({
    handoverItems: input.handoverItems,
    credits: outstanding.items,
    carryIn: outstanding.carryIn,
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

  const row = {
    room_id: roomId,
    month,
    kind: "settlement",
    tenancy_id: tenancyId,
    breakdown: { settlement } as unknown as Json,
    total_amount: settlement.owedAmount,
    qr_url: qrUrl,
    status: "unpaid",
    paid_at: null,
  };
  const { data: saved, error: invoiceError } = await (ownSettlement
    ? supabase.from("invoices").update(row).eq("id", ownSettlement.id).select("id").single()
    : supabase.from("invoices").insert(row).select("id").single());
  if (invoiceError || !saved) return { success: false, error: "Không thể lưu hóa đơn quyết toán. Vui lòng thử lại." };

  if (pendingFees.length > 0) {
    await supabase.from("extra_fees").update({ invoice_id: saved.id }).in("id", pendingFees.map((f) => f.id));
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
      // Quyết toán không tính kỳ nào → kỳ hóa đơn cuối là kỳ trước; người thuê sau bắt đầu được từ `month`.
      end_month: addMonths(month, -1),
      move_out_readings: moveOutReadings,
      move_out_date: input.moveOutDate,
      handover_note: settlement.handoverNote,
      settlement_invoice_id: saved.id,
    })
    .eq("id", tenancyId);
  if (tenancyError) return { success: false, error: "Đã tạo hóa đơn quyết toán nhưng không đóng được lượt thuê — thử lại." };

  // Số đã chuyển vào move_out_readings; xoá dòng kỳ này trở đi để không thành chỉ số của người thuê sau.
  if (laterMeters?.length) await supabase.from("meter_readings").delete().eq("room_id", roomId).gte("month", month);
  if (laterWaters?.length) await supabase.from("water_readings").delete().eq("room_id", roomId).gte("month", month);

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

