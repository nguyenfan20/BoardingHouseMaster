import { describe, expect, it } from "vitest";
import { BANKS, bankLabel, findBank, searchBanks } from "../banks";
import { normalizeAccountName, stripDiacritics } from "../text";

describe("BANKS", () => {
  it("BIN 6 số và không trùng BIN/mã", () => {
    for (const b of BANKS) expect(b.bin).toMatch(/^\d{6}$/);
    expect(new Set(BANKS.map((b) => b.bin)).size).toBe(BANKS.length);
    expect(new Set(BANKS.map((b) => b.code)).size).toBe(BANKS.length);
  });
});

describe("findBank / bankLabel", () => {
  it("tra theo BIN hoặc mã viết tắt (bank_code cũ)", () => {
    expect(findBank("970436")?.shortName).toBe("Vietcombank");
    expect(findBank("vcb")?.bin).toBe("970436");
    expect(findBank("999999")).toBeNull();
  });

  it("không có trong danh sách → giữ nguyên mã", () => {
    expect(bankLabel("970422")).toBe("MB Bank");
    expect(bankLabel("XYZ")).toBe("XYZ");
  });
});

describe("searchBanks", () => {
  it("tìm không dấu, theo tên đầy đủ hoặc mã", () => {
    expect(searchBanks("ngoai thuong").map((b) => b.code)).toEqual(["VCB"]);
    expect(searchBanks("techcom").map((b) => b.code)).toEqual(["TCB"]);
    expect(searchBanks("9704").length).toBe(BANKS.length);
    expect(searchBanks("").length).toBe(BANKS.length);
  });
});

describe("normalizeAccountName", () => {
  it("IN HOA, không dấu, gọn khoảng trắng", () => {
    expect(normalizeAccountName("Nguyễn  văn á")).toBe("NGUYEN VAN A");
    expect(normalizeAccountName("Đặng Thị Ánh!")).toBe("DANG THI ANH");
  });

  it("đang gõ: giữ dấu cách cuối để gõ tiếp được", () => {
    expect(normalizeAccountName("nguyen ", false)).toBe("NGUYEN ");
  });
});

describe("stripDiacritics", () => {
  it("bỏ dấu cả chữ đ/Đ", () => {
    expect(stripDiacritics("Đường Ấp")).toBe("Duong Ap");
  });
});
