import { describe, expect, it } from "vitest";
import { normalizeVnPhone, phoneLinks } from "../contact";

describe("normalizeVnPhone", () => {
  it("chuẩn hoá về 10 số bắt đầu bằng 0", () => {
    expect(normalizeVnPhone("0912 345 678")).toBe("0912345678");
    expect(normalizeVnPhone("+84 912-345-678")).toBe("0912345678");
  });

  it("không hợp lệ → null", () => {
    expect(normalizeVnPhone(null)).toBeNull();
    expect(normalizeVnPhone("12345")).toBeNull();
    expect(normalizeVnPhone("")).toBeNull();
  });
});

describe("phoneLinks", () => {
  it("tạo link gọi + Zalo + số dễ đọc", () => {
    expect(phoneLinks("0912345678")).toEqual({
      tel: "tel:0912345678",
      zalo: "https://zalo.me/0912345678",
      display: "0912 345 678",
    });
  });
});
