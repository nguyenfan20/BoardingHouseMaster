// Khoản trừ cho tenant + trừ tiếp kỳ sau — docs/BILLING.md § 5b. Pure function, có unit test.
// Chạy SAU calculateInvoice: không đổi các dòng tiền, chỉ trừ ở cuối và ghi phần chuyển kỳ sau.
import { roundVnd } from "./round";
import type { InvoiceBreakdown } from "./types";

export interface CreditItem {
  name: string;
  amount: number;
}

export interface CreditsBreakdown {
  items: CreditItem[];
  creditsTotal: number;
  /** Phần trừ chuyển từ hóa đơn kỳ trước (cùng lượt thuê). */
  carryIn: number;
  /** Tiền phải trả trước khi trừ (= totalAmount của calculateInvoice). */
  subtotal: number;
  /** subtotal - creditsTotal - carryIn (có thể âm). */
  net: number;
  /** Phần trừ chưa hết → trừ tiếp vào kỳ sau. */
  carryOut: number;
}

export type InvoiceBreakdownWithCredits = InvoiceBreakdown & { credits?: CreditsBreakdown };

/** Phần trừ chuyển sang kỳ sau ghi trong breakdown của hóa đơn kỳ trước (0 nếu không có). */
export function carryOutOf(breakdown: unknown): number {
  const credits = (breakdown as { credits?: { carryOut?: unknown } } | null)?.credits;
  const value = Number(credits?.carryOut ?? 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * Chỉ giữ khoản trừ / phụ phí của đúng lượt thuê: khoản của người đã trả phòng không được tính vào
 * hóa đơn người thuê kế tiếp. `tenancy_id` null (không rõ lượt thuê) thì giữ như trước.
 */
export function rowsOfTenancy<T extends { tenancy_id: string | null }>(rows: readonly T[], tenancyId: string | null): T[] {
  return rows.filter((c) => c.tenancy_id === null || c.tenancy_id === tenancyId);
}

/** Các kỳ không đổi khoản trừ được nữa: hóa đơn THÁNG đã thu tiền thật (quyết toán là của người cũ, không tính). */
export function creditsLockedMonths(
  invoices: readonly { month: string; status: string; kind: string; total_amount: number }[]
): string[] {
  return invoices
    .filter((i) => i.kind === "monthly" && i.status === "paid" && i.total_amount > 0)
    .map((i) => i.month);
}

export function applyCredits(
  breakdown: InvoiceBreakdown,
  creditItems: readonly CreditItem[],
  carryIn: number
): InvoiceBreakdownWithCredits {
  const items = creditItems
    .filter((c) => c.name.trim() && c.amount > 0)
    .map((c) => ({ name: c.name.trim(), amount: roundVnd(c.amount) }));
  const creditsTotal = items.reduce((sum, c) => sum + c.amount, 0);
  const carry = Math.max(roundVnd(carryIn), 0);
  if (creditsTotal === 0 && carry === 0) return breakdown;

  const subtotal = breakdown.totalAmount;
  const net = subtotal - creditsTotal - carry;
  return {
    ...breakdown,
    totalAmount: Math.max(net, 0),
    credits: { items, creditsTotal, carryIn: carry, subtotal, net, carryOut: Math.max(-net, 0) },
  };
}
