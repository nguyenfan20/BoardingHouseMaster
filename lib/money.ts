// Định dạng/parse số tiền cho ô nhập (MoneyInput). Pure function, có unit test.
// Chỉ nhận số nguyên không âm (đơn vị đồng) — tiền trong app không có phần lẻ.

/** 150000 → "150.000"; null → "". */
export function formatMoneyInput(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  return Math.trunc(Math.abs(value)).toLocaleString("vi-VN");
}

/** "150.000" / "150000" / "150,000 đ" → 150000; chuỗi không có chữ số → null. */
export function parseMoneyInput(text: string): number | null {
  const digits = text.replace(/\D/g, "");
  if (digits === "") return null;
  // Bỏ số 0 thừa ở đầu, giới hạn 15 chữ số để không vượt Number.MAX_SAFE_INTEGER.
  return Number(digits.replace(/^0+(?=\d)/, "").slice(0, 15));
}

/**
 * Vị trí con trỏ sau khi định dạng lại: giữ nguyên số chữ số đứng trước con trỏ,
 * để gõ/xoá ở giữa chuỗi không làm con trỏ nhảy về cuối.
 */
export function caretAfterFormat(formatted: string, digitsBeforeCaret: number): number {
  if (digitsBeforeCaret <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (/\d/.test(formatted[i])) seen++;
    if (seen === digitsBeforeCaret) return i + 1;
  }
  return formatted.length;
}
