// Quy tắc nhập chỉ số điện/nước dùng chung cho admin và tenant.
// Pure function, có unit test — xem docs/BILLING.md § 7c.

/**
 * Chỉ số cũ của kỳ `month`: chỉ số mới của kỳ gần nhất TRƯỚC `month` (cùng loại đồng hồ —
 * caller tự lọc `rows` theo loại). Không có kỳ trước → undefined (lần nhập đầu tiên,
 * người nhập tự điền chỉ số cũ).
 */
export function previousNewIndex<T extends { month: string; new_index: number }>(
  rows: T[],
  month: string
): number | undefined {
  let best: T | undefined;
  for (const r of rows) {
    if (r.month >= month) continue;
    // Cùng kỳ: chỉ số chốt tháng và chỉ số lúc trả phòng (handoverRows) → lấy số lớn hơn (ghi sau).
    if (!best || r.month > best.month || (r.month === best.month && r.new_index > best.new_index)) best = r;
  }
  return best?.new_index;
}

export type MoveOutReadings = Partial<Record<"single" | "indoor" | "outdoor" | "water", number>>;

/**
 * Chỉ số lúc trả phòng của các lượt thuê trước, dưới dạng dòng chỉ số ở kỳ cuối của họ — ghép vào `rows`
 * của previousNewIndex để người thuê sau bắt đầu từ đúng chỉ số bàn giao.
 */
export function handoverRows(
  tenancies: readonly { end_month: string | null; move_out_readings: unknown }[],
  key: keyof MoveOutReadings
): { month: string; new_index: number }[] {
  return tenancies.flatMap((t) => {
    const value = (t.move_out_readings as MoveOutReadings | null)?.[key];
    return t.end_month && typeof value === "number" ? [{ month: t.end_month, new_index: value }] : [];
  });
}

/** Trả về thông báo lỗi tiếng Việt, hoặc null nếu cặp chỉ số hợp lệ. */
export function validateMeterReading(oldIndex: number, newIndex: number): string | null {
  if (!Number.isFinite(oldIndex) || !Number.isFinite(newIndex)) return "Chỉ số phải là số.";
  if (oldIndex < 0 || newIndex < 0) return "Chỉ số không được âm.";
  if (newIndex < oldIndex) return "Chỉ số mới không được nhỏ hơn chỉ số cũ.";
  return null;
}

/**
 * Điện tăng bất thường: kỳ trước có tiêu thụ > 0 và kỳ này vượt quá (1 + threshold) lần
 * (mặc định > 50%). Kỳ trước không có / bằng 0 → false. docs/BILLING.md § 7e.
 */
export function isConsumptionSpike(current: number, previous: number | null | undefined, threshold = 0.5): boolean {
  if (previous === null || previous === undefined || previous <= 0) return false;
  return current > previous * (1 + threshold);
}
