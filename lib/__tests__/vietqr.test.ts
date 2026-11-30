import { describe, expect, it } from "vitest";
import { buildTransferContent, buildVietQrUrl, parseVietQrUrl } from "../vietqr";

describe("parseVietQrUrl", () => {
  it("đọc ngược đúng URL do buildVietQrUrl tạo", () => {
    const url = buildVietQrUrl({
      bankCode: "VCB",
      accountNo: "0123456789",
      accountName: "NGUYEN VAN A",
      amount: 2850000,
      addInfo: "Phong 101 T11 2026",
    });
    expect(parseVietQrUrl(url)).toEqual({
      bankCode: "VCB",
      accountNo: "0123456789",
      accountName: "NGUYEN VAN A",
      amount: 2850000,
      addInfo: "Phong 101 T11 2026",
    });
  });

  it("URL lạ hoặc hỏng → null", () => {
    expect(parseVietQrUrl("not a url")).toBeNull();
    expect(parseVietQrUrl("https://example.com/image/VCB-1-qr_only.png")).toBeNull();
    expect(parseVietQrUrl("https://img.vietqr.io/other")).toBeNull();
  });
});

describe("buildTransferContent", () => {
  it("bỏ dấu, thêm kỳ", () => {
    expect(buildTransferContent("Phòng 101", "2026-11-01")).toBe("Phong 101 T11 2026");
    expect(buildTransferContent("Đặc biệt #2", "2027-01-01")).toBe("Dac biet 2 T01 2027");
  });

  it("không vượt 25 ký tự, luôn giữ kỳ", () => {
    const content = buildTransferContent("Phòng tầng trệt mặt tiền đường lớn", "2026-11-01");
    expect(content.length).toBeLessThanOrEqual(25);
    expect(content.endsWith("T11 2026")).toBe(true);
  });

  it("tên phòng rỗng sau khi lọc → chỉ còn kỳ", () => {
    expect(buildTransferContent("###", "2026-11-01")).toBe("T11 2026");
  });
});
