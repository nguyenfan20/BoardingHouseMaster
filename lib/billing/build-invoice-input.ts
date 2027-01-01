// Ghép dữ liệu đã đọc từ DB thành input cho calculateInvoice — docs/BILLING.md § 7.
// Pure function, có unit test. Dùng chung cho Server Action generateInvoiceForRoom, cron
// auto-invoice và tiền dự tính ở màn Chốt tháng (issue #11) — trước đây viết lặp 2 nơi.
// Import tương đối (không "@/") để vitest chạy được không cần alias.
import { formatMonthLabel } from "../utils";
import type { CalculateInvoiceInput } from "./generate-invoice";
import type { ExtraFeeItem } from "./types";

/** Các cột billing_config cần cho tính tiền (khớp Database["public"]["Tables"]["billing_config"]["Row"]). */
export interface BillingConfigLike {
  electricity_rate: number;
  electricity_tax_percent: number;
  has_dual_meter: boolean;
  dual_meter_surcharge_percent: number;
  water_calc_type: string;
  water_rate: number;
  other_fees: unknown;
}

export interface MeterReadingLike {
  meter_type: string;
  old_index: number;
  new_index: number;
}

export interface WaterReadingLike {
  old_index: number;
  new_index: number;
}

export interface ApprovedFeeLike {
  id: string;
  fee_name: string;
  amount: number | null;
  note: string | null;
  status: string;
  month: string;
  invoice_id: string | null;
}

export interface RoomInvoiceLike {
  id: string;
  month: string;
  status: string;
  kind: string;
}

/**
 * Phụ phí đã duyệt được đưa vào hóa đơn kỳ `month`:
 * 1. Bỏ fee đã nằm trong hóa đơn ĐÃ THANH TOÁN hoặc hóa đơn quyết toán.
 * 2. Fee của chính kỳ này → lấy.
 * 3. Fee kỳ trước → chỉ lấy (chuyển kỳ) nếu chưa gắn hóa đơn nào hoặc hóa đơn tháng đó đã thanh toán.
 */
export function selectEligibleExtraFees<T extends ApprovedFeeLike>(
  approvedFees: readonly T[],
  roomInvoices: readonly RoomInvoiceLike[],
  month: string
): T[] {
  const paid = roomInvoices.filter((inv) => inv.status === "paid");
  const closedInvoiceIds = new Set(
    roomInvoices.filter((inv) => inv.status === "paid" || inv.kind === "settlement").map((inv) => inv.id)
  );
  const paidMonths = new Set(paid.filter((inv) => inv.kind === "monthly").map((inv) => inv.month));
  return approvedFees.filter((fee) => {
    if (fee.status !== "approved") return false;
    if (fee.invoice_id && closedInvoiceIds.has(fee.invoice_id)) return false;
    if (fee.month === month) return true;
    if (fee.month < month) return !fee.invoice_id || paidMonths.has(fee.month);
    return false;
  });
}

/** Fee chuyển kỳ được ghi rõ tháng gốc trong tên + ghi chú. */
export function toExtraFeeItems(fees: readonly ApprovedFeeLike[], month: string): ExtraFeeItem[] {
  return fees.map((f) => {
    const isRollover = f.month < month;
    return {
      feeName: isRollover ? `${f.fee_name} (T${formatMonthLabel(f.month)})` : f.fee_name,
      amount: f.amount ?? null,
      note: isRollover ? `Bổ sung từ tháng ${formatMonthLabel(f.month)}${f.note ? ` · ${f.note}` : ""}` : f.note,
      status: f.status as ExtraFeeItem["status"],
    };
  });
}

/** Chi phí cố định hằng tháng từ billing_config.other_fees (bỏ dòng thiếu tên hoặc số tiền ≤ 0). */
export function otherFeesFromConfig(otherFees: unknown): { name: string; amount: number }[] {
  if (!Array.isArray(otherFees)) return [];
  return (otherFees as { name?: string; amount?: number }[])
    .filter((f) => f.name?.trim() && Number(f.amount) > 0)
    .map((f) => ({ name: f.name!, amount: Number(f.amount) }));
}

export type BuildInvoiceInputResult =
  | { ok: true; input: CalculateInvoiceInput }
  | { ok: false; missing: "meter" | "water"; error: string };

export function buildInvoiceInput(args: {
  room: { base_price: number; num_occupants: number };
  config: BillingConfigLike;
  /** Chỉ số điện của ĐÚNG kỳ cần tính. */
  meterReadings: readonly MeterReadingLike[];
  /** Chỉ số nước của đúng kỳ (chỉ cần khi water_calc_type = per_m3). */
  waterReading: WaterReadingLike | null;
  extraFees: ExtraFeeItem[];
}): BuildInvoiceInputResult {
  const { room, config, meterReadings, waterReading, extraFees } = args;

  let electricity: CalculateInvoiceInput["electricity"];
  if (config.has_dual_meter) {
    const indoor = meterReadings.find((m) => m.meter_type === "indoor");
    const outdoor = meterReadings.find((m) => m.meter_type === "outdoor");
    if (!indoor || !outdoor) return { ok: false, missing: "meter", error: "Thiếu chỉ số điện (2 đồng hồ) của tháng này." };
    electricity = {
      meterType: "dual",
      input: {
        indoor: { oldIndex: indoor.old_index, newIndex: indoor.new_index },
        outdoor: { oldIndex: outdoor.old_index, newIndex: outdoor.new_index },
        electricityRate: config.electricity_rate,
        electricityTaxPercent: config.electricity_tax_percent,
        dualMeterSurchargePercent: config.dual_meter_surcharge_percent,
      },
    };
  } else {
    const single = meterReadings.find((m) => m.meter_type === "single");
    if (!single) return { ok: false, missing: "meter", error: "Thiếu chỉ số điện của tháng này." };
    electricity = {
      meterType: "single",
      input: {
        oldIndex: single.old_index,
        newIndex: single.new_index,
        electricityRate: config.electricity_rate,
        electricityTaxPercent: config.electricity_tax_percent,
      },
    };
  }

  let water: CalculateInvoiceInput["water"];
  if (config.water_calc_type === "per_m3") {
    if (!waterReading) return { ok: false, missing: "water", error: "Thiếu chỉ số nước của tháng này." };
    water = { calcType: "per_m3", oldIndex: waterReading.old_index, newIndex: waterReading.new_index, waterRate: config.water_rate };
  } else if (config.water_calc_type === "per_person") {
    water = { calcType: "per_person", numOccupants: room.num_occupants, waterRate: config.water_rate };
  } else {
    water = { calcType: "fixed", waterRate: config.water_rate };
  }

  return {
    ok: true,
    input: { basePrice: room.base_price, electricity, water, otherFees: otherFeesFromConfig(config.other_fees), extraFees },
  };
}
