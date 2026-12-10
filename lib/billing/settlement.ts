// Quyết toán khi trả phòng + kỳ đầu/cuối của lượt thuê — docs/BILLING.md § 9.
// Pure function, có unit test. Không đọc DB, không tạo hóa đơn (việc đó ở Server Action).
import { billingMonthFor } from "./billing-cycle";
import type { InvoiceBreakdownWithCredits } from "./credits";

/** "YYYY-MM-01" + n tháng. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

/**
 * Kỳ quyết toán khi trả phòng ngày `moveOutDate`: kỳ NGAY SAU kỳ đang chốt. Kỳ M lập vào ngày chốt
 * tháng M, tính phần đã dùng tới ngày chốt đó → phần từ ngày chốt gần nhất tới ngày trả phòng
 * thuộc kỳ kế tiếp. Tiền phòng kỳ này tính đủ tháng (quyết định chủ dự án).
 */
export function settlementMonthFor(billingDay: number, moveOutDate: Date): string {
  return addMonths(billingMonthFor(billingDay, moveOutDate), 1);
}

/**
 * Kỳ hóa đơn đầu tiên của lượt thuê mới: kỳ sau kỳ đang chốt lúc vào ở, và luôn SAU kỳ cuối của lượt
 * thuê trước (không 2 lượt thuê cùng một kỳ — UNIQUE (room_id, month) của invoices).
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
  finalPeriodTotal: number;
  totalCharges: number;
  refundAmount: number;
  owedAmount: number;
  handoverNote: string | null;
}

export function calculateSettlement(input: {
  finalPeriod: InvoiceBreakdownWithCredits;
  handoverItems: HandoverItem[];
  unpaidInvoices: SettlementUnpaidInvoice[];
  depositAmount: number;
  depositMonths: number | null;
  moveOutDate: string;
  handoverNote?: string | null;
}): SettlementBreakdown {
  const handoverItems = input.handoverItems.filter((i) => i.name.trim() && i.amount > 0);
  const handoverTotal = handoverItems.reduce((sum, i) => sum + i.amount, 0);
  const unpaidTotal = input.unpaidInvoices.reduce((sum, i) => sum + i.amount, 0);
  // Đã trừ khoản trừ cho tenant; phần trừ còn dư (carryOut) trừ tiếp vào đây — có thể âm (§ 5b).
  const finalPeriodTotal = input.finalPeriod.totalAmount - (input.finalPeriod.credits?.carryOut ?? 0);
  const totalCharges = finalPeriodTotal + handoverTotal + unpaidTotal;
  const balance = input.depositAmount - totalCharges;
  return {
    depositAmount: input.depositAmount,
    depositMonths: input.depositMonths,
    moveOutDate: input.moveOutDate,
    handoverItems,
    handoverTotal,
    unpaidInvoices: input.unpaidInvoices,
    unpaidTotal,
    finalPeriodTotal,
    totalCharges,
    refundAmount: Math.max(balance, 0),
    owedAmount: Math.max(-balance, 0),
    handoverNote: input.handoverNote?.trim() || null,
  };
}
