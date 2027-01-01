// Quyết toán khi trả phòng + kỳ đầu/cuối của lượt thuê — docs/BILLING.md § 9.
// Pure function, có unit test. Không đọc DB, không tạo hóa đơn (việc đó ở Server Action).
import { billingMonthFor } from "./billing-cycle";
import { carryOutOf, rowsOfTenancy, type CreditItem } from "./credits";
import { roundVnd } from "./round";
import { formatMonthLabel } from "../utils";

/** "YYYY-MM-01" + n tháng. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

/**
 * Kỳ quyết toán khi trả phòng ngày `moveOutDate`: kỳ NGAY SAU kỳ đang chốt. Kỳ M lập vào ngày chốt
 * tháng M, tính phần đã dùng tới ngày chốt đó → phần từ ngày chốt gần nhất tới ngày trả phòng
 * thuộc kỳ kế tiếp. Kỳ này chỉ là chỗ lưu hóa đơn quyết toán, KHÔNG tự tính tiền phòng/điện/nước.
 */
export function settlementMonthFor(billingDay: number, moveOutDate: Date): string {
  return addMonths(billingMonthFor(billingDay, moveOutDate), 1);
}

/**
 * Kỳ ghi trên hóa đơn quyết toán: `settlementMonthFor`, không sớm hơn kỳ đầu lượt thuê và luôn SAU mọi
 * hóa đơn THÁNG đã có của phòng. Kỳ hóa đơn tháng cuối của lượt thuê (`end_month`) là kỳ ngay trước đó,
 * nên người thuê mới có thể bắt đầu từ chính kỳ này.
 */
export function settlementSlot(
  billingDay: number,
  moveOutDate: Date,
  startMonth: string,
  invoiceMonths: readonly string[]
): string {
  const afterInvoices = invoiceMonths.map((m) => addMonths(m, 1));
  return [settlementMonthFor(billingDay, moveOutDate), startMonth, ...afterInvoices].reduce((a, b) => (a > b ? a : b));
}

/**
 * Khoản trừ admin còn thiếu người thuê lúc trả phòng: các khoản đặt cho kỳ chưa có hóa đơn (kể cả
 * tháng sau ngày trả phòng) + phần chuyển kỳ sau của hóa đơn gần nhất trong lượt thuê.
 */
export function outstandingCredits(input: {
  tenancyId: string;
  startMonth: string;
  credits: readonly { month: string; name: string; amount: number; tenancy_id: string | null }[];
  roomInvoices: readonly { month: string; tenancy_id: string | null; breakdown: unknown }[];
}): { items: CreditItem[]; carryIn: number } {
  const invoiced = new Set(input.roomInvoices.map((i) => i.month));
  const items = rowsOfTenancy(input.credits, input.tenancyId)
    .filter((c) => c.month >= input.startMonth && !invoiced.has(c.month))
    .map((c) => ({ name: `${c.name} (T${formatMonthLabel(c.month)})`, amount: Number(c.amount) }));
  const last = input.roomInvoices
    .filter((i) => i.tenancy_id === input.tenancyId)
    .reduce<{ month: string; breakdown: unknown } | null>((a, b) => (!a || b.month > a.month ? b : a), null);
  return { items, carryIn: carryOutOf(last?.breakdown ?? null) };
}

/**
 * Kỳ hóa đơn đầu tiên của lượt thuê mới: kỳ sau kỳ đang chốt lúc vào ở, và luôn SAU kỳ cuối của lượt
 * thuê trước (không 2 lượt thuê cùng một kỳ hóa đơn tháng).
 */
export function firstMonthForMoveIn(billingDay: number, moveInDate: Date, previousEndMonth?: string | null): string {
  const byDate = addMonths(billingMonthFor(billingDay, moveInDate), 1);
  if (!previousEndMonth) return byDate;
  const afterPrevious = addMonths(previousEndMonth, 1);
  return byDate > afterPrevious ? byDate : afterPrevious;
}

/** Tiền cọc = giá phòng × số tháng (1 hoặc 2). */
export function depositFor(basePrice: number, months: 1 | 2): number {
  return basePrice * months;
}

export interface HandoverItem {
  name: string;
  amount: number;
}

export interface SettlementUnpaidInvoice {
  id: string;
  month: string;
  amount: number;
}

export interface SettlementBreakdown {
  depositAmount: number;
  depositMonths: number | null;
  moveOutDate: string;
  handoverItems: HandoverItem[];
  handoverTotal: number;
  unpaidInvoices: SettlementUnpaidInvoice[];
  unpaidTotal: number;
  /** Khoản admin thiếu người thuê, trừ vào số phải trả (không có ở quyết toán trước 2027-01-01). */
  creditItems?: CreditItem[];
  creditsTotal?: number;
  /** CHỈ có ở quyết toán cũ (trước 2027-01-01), khi kỳ cuối còn tự tính đủ tháng. */
  finalPeriodTotal?: number;
  totalCharges: number;
  refundAmount: number;
  owedAmount: number;
  handoverNote: string | null;
}

export function calculateSettlement(input: {
  /** Các khoản admin tự nhập — không tự cộng tiền phòng/điện/nước của kỳ nào. */
  handoverItems: HandoverItem[];
  credits: CreditItem[];
  carryIn: number;
  unpaidInvoices: SettlementUnpaidInvoice[];
  depositAmount: number;
  depositMonths: number | null;
  moveOutDate: string;
  handoverNote?: string | null;
}): SettlementBreakdown {
  const handoverItems = input.handoverItems
    .filter((i) => i.name.trim() && i.amount > 0)
    .map((i) => ({ name: i.name.trim(), amount: roundVnd(i.amount) }));
  const handoverTotal = handoverItems.reduce((sum, i) => sum + i.amount, 0);
  const unpaidTotal = input.unpaidInvoices.reduce((sum, i) => sum + i.amount, 0);
  const creditItems = [
    ...input.credits,
    ...(input.carryIn > 0 ? [{ name: "Khoản trừ còn lại từ kỳ trước", amount: input.carryIn }] : []),
  ];
  const creditsTotal = creditItems.reduce((sum, i) => sum + i.amount, 0);
  const totalCharges = handoverTotal + unpaidTotal;
  const balance = input.depositAmount + creditsTotal - totalCharges;
  return {
    depositAmount: input.depositAmount,
    depositMonths: input.depositMonths,
    moveOutDate: input.moveOutDate,
    handoverItems,
    handoverTotal,
    unpaidInvoices: input.unpaidInvoices,
    unpaidTotal,
    creditItems,
    creditsTotal,
    totalCharges,
    refundAmount: Math.max(balance, 0),
    owedAmount: Math.max(-balance, 0),
    handoverNote: input.handoverNote?.trim() || null,
  };
}
