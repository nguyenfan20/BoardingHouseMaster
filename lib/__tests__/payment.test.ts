import { describe, expect, it } from "vitest";
import { dueLabelFor, transferInfoFor } from "../payment";
import { buildVietQrUrl } from "../vietqr";

const bank = { bank_code: "ACB", account_no: "999", account_name: "TRAN THI B" };

describe("transferInfoFor", () => {
  it("lấy từ qr_url để khớp mã QR, kể cả khi bank_info đã đổi", () => {
    const qr = buildVietQrUrl({ bankCode: "VCB", accountNo: "123", accountName: "A", amount: 100, addInfo: "Phong 1 T11 2026" });
    expect(transferInfoFor({ month: "2026-11-01", total_amount: 100, qr_url: qr }, "Phòng 1", bank)).toEqual({
      bankCode: "VCB",
      accountNo: "123",
      accountName: "A",
      amount: 100,
      content: "Phong 1 T11 2026",
    });
  });

  it("không có QR → bank_info hiện tại + nội dung theo phòng/kỳ", () => {
    expect(transferInfoFor({ month: "2026-11-01", total_amount: 200, qr_url: null }, "Phòng 1", bank)).toEqual({
      bankCode: "ACB",
      accountNo: "999",
      accountName: "TRAN THI B",
      amount: 200,
      content: "Phong 1 T11 2026",
    });
  });

  it("không có QR lẫn bank_info → null", () => {
    expect(transferInfoFor({ month: "2026-11-01", total_amount: 200, qr_url: null }, "Phòng 1", null)).toBeNull();
  });
});

describe("dueLabelFor", () => {
  const inv = { month: "2026-11-01", status: "unpaid" };

  it("chưa tới hạn", () => {
    expect(dueLabelFor(inv, 10, new Date(2026, 11, 3))).toEqual({ text: "Hạn đóng: trước 10/12/2026", overdue: false });
  });

  it("đã quá hạn", () => {
    expect(dueLabelFor(inv, 10, new Date(2026, 11, 10))).toEqual({ text: "Quá hạn từ 10/12/2026", overdue: true });
  });
});
