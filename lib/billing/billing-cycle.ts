// Kỳ tính tiền theo "ngày chốt" riêng của từng phòng (billing_config.billing_day).
// Pure function, có unit test — xem docs/BILLING.md § Kỳ tính tiền.

/** Việt Nam dùng UTC+7 cố định (không có giờ mùa hè). */
const VIETNAM_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Ngày lịch hiện tại ở Việt Nam, trả về Date lúc 00:00 giờ local của máy đang chạy
 * (chỉ dùng getFullYear/getMonth/getDate). Server (Vercel) chạy UTC còn trình duyệt chạy
 * giờ VN — nếu mỗi bên tự lấy `new Date()` thì 00:00–07:00 giờ VN hai bên lệch một ngày,
 * đúng ngày chốt sẽ ra hai kỳ khác nhau (issue #4).
 */
export function vietnamToday(now = new Date()): Date {
  const vn = new Date(now.getTime() + VIETNAM_UTC_OFFSET_MS);
  return new Date(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate());
}

/** Chuẩn hoá billing_day về 1..31. */
export function normalizeBillingDay(day: number): number {
  if (!Number.isFinite(day)) return 1;
  return Math.min(31, Math.max(1, Math.trunc(day)));
}

/**
 * Tháng cần lập hóa đơn tại thời điểm `today`, trả về chuỗi "YYYY-MM-01".
 * Chưa tới ngày chốt → kỳ đang chốt vẫn là tháng trước.
 */
export function billingMonthFor(billingDay: number, today = vietnamToday()): string {
  const day = normalizeBillingDay(billingDay);
  const year = today.getFullYear();
  const month = today.getMonth(); // 0-based
  const shift = today.getDate() >= day ? 0 : -1;
  const d = new Date(year, month + shift, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

/**
 * Kỳ LIỀN TRƯỚC kỳ đang chốt mà lượt thuê đang ở chưa có hóa đơn tháng (quên lập) — null nếu không sót.
 * Chốt tháng chỉ hiện kỳ hiện tại nên kỳ bị sót sẽ không được nhắc ở đâu khác (docs/BILLING.md § 7f).
 */
export function missedBillingMonth(
  input: { billingDay: number; startMonth: string; hasInvoice: (month: string) => boolean },
  today = vietnamToday()
): string | null {
  const [y, m] = billingMonthFor(input.billingDay, today).split("-").map(Number);
  const d = new Date(y, m - 2, 1);
  const previous = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  return previous >= input.startMonth && !input.hasInvoice(previous) ? previous : null;
}

/** Các kỳ chưa có hóa đơn mà việc tự lập hóa đơn cần xét: kỳ liền trước bị sót rồi tới kỳ đang chốt. */
export function autoInvoiceMonths(input: Parameters<typeof missedBillingMonth>[0], today = vietnamToday()): string[] {
  const missed = missedBillingMonth(input, today);
  const current = billingMonthFor(input.billingDay, today);
  const currentDue = current >= input.startMonth && !input.hasInvoice(current);
  return [...(missed ? [missed] : []), ...(currentDue ? [current] : [])];
}

/**
 * Ngày chốt của kỳ hiện tại (để hiển thị "đã tới ngày chốt từ ...").
 * Nếu tháng không có đủ ngày (VD: tháng 2 chỉ có 28/29 ngày), dùng ngày cuối tháng.
 */
export function billingCycleDate(billingDay: number, today = vietnamToday()): Date {
  const month = billingMonthFor(billingDay, today);
  const [y, m] = month.split("-").map(Number);
  const day = normalizeBillingDay(billingDay);
  // Số ngày thực tế của tháng (month 0-based: new Date(y, m, 0).getDate())
  const daysInMonth = new Date(y, m, 0).getDate();
  return new Date(y, m - 1, Math.min(day, daysInMonth));
}

/**
 * Hóa đơn "quá hạn": còn `unpaid` trong khi phòng đã sang kỳ chốt mới — tức kỳ của hóa đơn
 * nhỏ hơn kỳ đang chốt `billingMonthFor(billingDay, today)`. Schema không có hạn thanh toán
 * riêng nên mốc là ngày chốt kỳ kế tiếp (docs/BILLING.md § 7d).
 */
export function isInvoiceOverdue(
  invoice: { month: string; status: string },
  billingDay: number,
  today = vietnamToday()
): boolean {
  return invoice.status === "unpaid" && invoice.month < billingMonthFor(billingDay, today);
}

/**
 * Hạn đóng tiền của hóa đơn kỳ `month`: ngày chốt của kỳ KẾ TIẾP (kẹp về ngày cuối tháng nếu
 * tháng đó ngắn hơn). Trả về trước hạn này thì chưa quá hạn — cùng mốc với isInvoiceOverdue.
 */
export function invoiceDueDate(month: string, billingDay: number): Date {
  const [y, m] = month.split("-").map(Number);
  const day = normalizeBillingDay(billingDay);
  // m là tháng 1-based của kỳ hóa đơn → tháng kế tiếp (0-based) chính là m.
  const daysInNextMonth = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(day, daysInNextMonth));
}
