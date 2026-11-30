import { describe, expect, it } from "vitest";
import { caretAfterFormat, formatMoneyInput, parseMoneyInput } from "../money";

describe("formatMoneyInput", () => {
  it("chấm nghìn kiểu Việt Nam", () => {
    expect(formatMoneyInput(150000)).toBe("150.000");
    expect(formatMoneyInput(1234567)).toBe("1.234.567");
    expect(formatMoneyInput(0)).toBe("0");
  });

  it("rỗng khi không có giá trị", () => {
    expect(formatMoneyInput(null)).toBe("");
    expect(formatMoneyInput(undefined)).toBe("");
    expect(formatMoneyInput(Number.NaN)).toBe("");
  });
});

describe("parseMoneyInput", () => {
  it("bỏ mọi ký tự không phải số", () => {
    expect(parseMoneyInput("150.000")).toBe(150000);
    expect(parseMoneyInput("150,000 đ")).toBe(150000);
    expect(parseMoneyInput("007")).toBe(7);
    expect(parseMoneyInput("0")).toBe(0);
  });

  it("null khi không có chữ số", () => {
    expect(parseMoneyInput("")).toBeNull();
    expect(parseMoneyInput("đ")).toBeNull();
  });
});

describe("caretAfterFormat", () => {
  it("giữ con trỏ sau đúng số chữ số", () => {
    // "1.500.000": sau 2 chữ số ("15") là vị trí 3
    expect(caretAfterFormat("1.500.000", 2)).toBe(3);
    expect(caretAfterFormat("1.500.000", 7)).toBe(9);
    expect(caretAfterFormat("1.500.000", 0)).toBe(0);
  });
});
