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
    if (r.month < month && (!best || r.month > best.month)) best = r;
  }
  return best?.new_index;
}

/** Trả về thông báo lỗi tiếng Việt, hoặc null nếu cặp chỉ số hợp lệ. */
export function validateMeterReading(oldIndex: number, newIndex: number): string | null {
  if (!Number.isFinite(oldIndex) || !Number.isFinite(newIndex)) return "Chỉ số phải là số.";
  if (oldIndex < 0 || newIndex < 0) return "Chỉ số không được âm.";
  if (newIndex < oldIndex) return "Chỉ số mới không được nhỏ hơn chỉ số cũ.";
  return null;
}
