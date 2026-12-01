// Tiện ích chuỗi tiếng Việt dùng chung. Pure function, có test.

/** Bỏ dấu tiếng Việt: "Đặng Thị Ánh" → "Dang Thi Anh". */
export function stripDiacritics(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

/**
 * Tên chủ tài khoản theo cách ngân hàng in: IN HOA, không dấu, chỉ chữ/số/khoảng trắng.
 * "Nguyễn  văn a" → "NGUYEN VAN A". `trimEnd = false` khi đang gõ để không nuốt dấu cách cuối.
 */
export function normalizeAccountName(name: string, trimEnd = true): string {
  const cleaned = stripDiacritics(name)
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, "")
    .replace(/ {2,}/g, " ")
    .replace(/^ /, "");
  return trimEnd ? cleaned.trimEnd() : cleaned;
}
