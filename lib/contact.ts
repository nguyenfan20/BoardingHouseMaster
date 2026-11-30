// Link liên hệ từ số điện thoại (nút Gọi / Zalo ở trang Hồ sơ tenant). Pure function, có test.

/** Chỉ giữ chữ số; "+84 912 345 678" → "0912345678" (Zalo/tel dùng số nội địa). Không hợp lệ → null. */
export function normalizeVnPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("84") && digits.length === 11) digits = `0${digits.slice(2)}`;
  return /^0\d{9}$/.test(digits) ? digits : null;
}

export function phoneLinks(phone: string | null | undefined): { tel: string; zalo: string; display: string } | null {
  const digits = normalizeVnPhone(phone);
  if (!digits) return null;
  return {
    tel: `tel:${digits}`,
    zalo: `https://zalo.me/${digits}`,
    display: `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`,
  };
}
