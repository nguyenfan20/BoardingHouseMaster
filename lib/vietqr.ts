// Build URL ảnh QR chuyển khoản qua VietQR — không cần backend riêng.
// Mục 2 & 6, PROJECT.md: https://img.vietqr.io/image/{BANK_CODE}-{ACCOUNT_NO}-{TEMPLATE}.png?amount=...&addInfo=...

export interface BuildVietQrUrlInput {
  bankCode: string;
  accountNo: string;
  accountName: string;
  amount: number;
  addInfo: string;
  template?: string; // mặc định "qr_only" — chỉ hiện mã QR, không hiện khung thông tin người nhận
}

export function buildVietQrUrl(input: BuildVietQrUrlInput): string {
  const template = input.template ?? "qr_only";
  const base = `https://img.vietqr.io/image/${input.bankCode}-${input.accountNo}-${template}.png`;
  const params = new URLSearchParams({
    amount: String(Math.round(input.amount)),
    addInfo: input.addInfo,
    accountName: input.accountName,
  });
  return `${base}?${params.toString()}`;
}

export interface VietQrInfo {
  bankCode: string;
  accountNo: string;
  accountName: string | null;
  amount: number | null;
  addInfo: string | null;
}

/**
 * Đọc ngược URL do buildVietQrUrl tạo → thông tin chuyển khoản dạng chữ. Dùng để hiện
 * STK/số tiền/nội dung KHỚP ĐÚNG mã QR đã lưu trong `invoices.qr_url` (kể cả khi bank_info
 * đã đổi sau đó). URL không đúng dạng → null.
 */
export function parseVietQrUrl(url: string): VietQrInfo | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.hostname !== "img.vietqr.io") return null;
  // /image/{BANK_CODE}-{ACCOUNT_NO}-{TEMPLATE}.png
  const match = parsed.pathname.match(/^\/image\/([^-/]+)-([^-/]+)-[^/]+\.png$/);
  if (!match) return null;
  const amount = parsed.searchParams.get("amount");
  return {
    bankCode: decodeURIComponent(match[1]),
    accountNo: decodeURIComponent(match[2]),
    accountName: parsed.searchParams.get("accountName"),
    amount: amount !== null && /^\d+$/.test(amount) ? Number(amount) : null,
    addInfo: parsed.searchParams.get("addInfo"),
  };
}

/** Giới hạn an toàn cho nội dung chuyển khoản (một số ngân hàng cắt sau 25 ký tự). */
const TRANSFER_CONTENT_MAX = 25;

/**
 * Nội dung chuyển khoản cho hóa đơn: "<tên phòng không dấu> T<MM> <YYYY>", VD
 * "Phong 101 T11 2026" — đủ để chủ nhà biết tiền của phòng nào, kỳ nào khi xem sao kê.
 * Bỏ dấu + ký tự đặc biệt vì nhiều ngân hàng không nhận.
 */
export function buildTransferContent(roomName: string, month: string): string {
  const plainRoom = roomName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const period = `T${month.slice(5, 7)} ${month.slice(0, 4)}`;
  const roomPart = plainRoom.slice(0, TRANSFER_CONTENT_MAX - period.length - 1).trim();
  return roomPart ? `${roomPart} ${period}` : period;
}
