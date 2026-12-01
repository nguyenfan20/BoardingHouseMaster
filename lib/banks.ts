// Danh sách ngân hàng cho VietQR (issue #14): admin chọn theo tên thay vì tự gõ mã BIN.
// Danh sách TĨNH các ngân hàng phổ biến — BIN theo chuẩn NAPAS/VietQR (api.vietqr.io/v2/banks).
// Môi trường dev không truy cập được API đó để đối chiếu tự động: khi thêm/sửa, kiểm tra lại BIN
// trên trang VietQR. Ngân hàng không có trong danh sách vẫn giữ được mã đã lưu (xem findBank).
import { stripDiacritics } from "./text";

export interface Bank {
  /** Mã BIN 6 số — lưu vào bank_info.bank_code, dùng trong URL img.vietqr.io. */
  bin: string;
  /** Mã viết tắt VietQR (VD "VCB"); bank_code cũ có thể đang lưu dạng này. */
  code: string;
  shortName: string;
  name: string;
}

export const BANKS: readonly Bank[] = [
  { bin: "970436", code: "VCB", shortName: "Vietcombank", name: "Ngân hàng TMCP Ngoại thương Việt Nam" },
  { bin: "970415", code: "ICB", shortName: "VietinBank", name: "Ngân hàng TMCP Công thương Việt Nam" },
  { bin: "970418", code: "BIDV", shortName: "BIDV", name: "Ngân hàng TMCP Đầu tư và Phát triển Việt Nam" },
  { bin: "970405", code: "VBA", shortName: "Agribank", name: "Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam" },
  { bin: "970407", code: "TCB", shortName: "Techcombank", name: "Ngân hàng TMCP Kỹ thương Việt Nam" },
  { bin: "970422", code: "MB", shortName: "MB Bank", name: "Ngân hàng TMCP Quân đội" },
  { bin: "970416", code: "ACB", shortName: "ACB", name: "Ngân hàng TMCP Á Châu" },
  { bin: "970432", code: "VPB", shortName: "VPBank", name: "Ngân hàng TMCP Việt Nam Thịnh Vượng" },
  { bin: "970423", code: "TPB", shortName: "TPBank", name: "Ngân hàng TMCP Tiên Phong" },
  { bin: "970403", code: "STB", shortName: "Sacombank", name: "Ngân hàng TMCP Sài Gòn Thương Tín" },
  { bin: "970437", code: "HDB", shortName: "HDBank", name: "Ngân hàng TMCP Phát triển TP. Hồ Chí Minh" },
  { bin: "970441", code: "VIB", shortName: "VIB", name: "Ngân hàng TMCP Quốc tế Việt Nam" },
  { bin: "970443", code: "SHB", shortName: "SHB", name: "Ngân hàng TMCP Sài Gòn – Hà Nội" },
  { bin: "970431", code: "EIB", shortName: "Eximbank", name: "Ngân hàng TMCP Xuất Nhập khẩu Việt Nam" },
  { bin: "970426", code: "MSB", shortName: "MSB", name: "Ngân hàng TMCP Hàng Hải Việt Nam" },
  { bin: "970448", code: "OCB", shortName: "OCB", name: "Ngân hàng TMCP Phương Đông" },
  { bin: "970440", code: "SEAB", shortName: "SeABank", name: "Ngân hàng TMCP Đông Nam Á" },
  { bin: "970449", code: "LPB", shortName: "LPBank", name: "Ngân hàng TMCP Lộc Phát Việt Nam" },
  { bin: "970428", code: "NAB", shortName: "Nam A Bank", name: "Ngân hàng TMCP Nam Á" },
  { bin: "970409", code: "BAB", shortName: "Bac A Bank", name: "Ngân hàng TMCP Bắc Á" },
  { bin: "970427", code: "VAB", shortName: "VietABank", name: "Ngân hàng TMCP Việt Á" },
  { bin: "970412", code: "PVCB", shortName: "PVcomBank", name: "Ngân hàng TMCP Đại Chúng Việt Nam" },
  { bin: "970429", code: "SCB", shortName: "SCB", name: "Ngân hàng TMCP Sài Gòn" },
  { bin: "970425", code: "ABB", shortName: "ABBANK", name: "Ngân hàng TMCP An Bình" },
  { bin: "970438", code: "BVB", shortName: "BaoViet Bank", name: "Ngân hàng TMCP Bảo Việt" },
  { bin: "970452", code: "KLB", shortName: "KienlongBank", name: "Ngân hàng TMCP Kiên Long" },
  { bin: "970419", code: "NCB", shortName: "NCB", name: "Ngân hàng TMCP Quốc Dân" },
  { bin: "970400", code: "SGICB", shortName: "Saigonbank", name: "Ngân hàng TMCP Sài Gòn Công Thương" },
  { bin: "970430", code: "PGB", shortName: "PG Bank", name: "Ngân hàng TMCP Thịnh vượng và Phát triển" },
  { bin: "970408", code: "GPB", shortName: "GPBank", name: "Ngân hàng Thương mại TNHH MTV Dầu Khí Toàn Cầu" },
  { bin: "970406", code: "DOB", shortName: "DongA Bank", name: "Ngân hàng TMCP Đông Á" },
  { bin: "970433", code: "VIETBANK", shortName: "VietBank", name: "Ngân hàng TMCP Việt Nam Thương Tín" },
  { bin: "970454", code: "VCCB", shortName: "BVBank", name: "Ngân hàng TMCP Bản Việt" },
];

/** Tra theo BIN hoặc mã viết tắt (không phân biệt hoa/thường) — bank_code cũ có thể lưu dạng "VCB". */
export function findBank(codeOrBin: string | null | undefined): Bank | null {
  if (!codeOrBin) return null;
  const key = codeOrBin.trim().toUpperCase();
  return BANKS.find((b) => b.bin === key || b.code === key) ?? null;
}

/** Nhãn hiển thị cho bank_code đã lưu: "Vietcombank" hoặc nguyên mã nếu không có trong danh sách. */
export function bankLabel(codeOrBin: string): string {
  return findBank(codeOrBin)?.shortName ?? codeOrBin;
}

/** Tìm theo tên ngắn, tên đầy đủ, mã, BIN — không phân biệt dấu/hoa thường. Rỗng → cả danh sách. */
export function searchBanks(query: string): Bank[] {
  const q = stripDiacritics(query).toLowerCase().trim();
  if (!q) return [...BANKS];
  return BANKS.filter((b) =>
    [b.shortName, b.name, b.code, b.bin].some((field) => stripDiacritics(field).toLowerCase().includes(q))
  );
}
