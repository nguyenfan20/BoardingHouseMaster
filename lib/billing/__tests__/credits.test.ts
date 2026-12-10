import { describe, expect, it } from "vitest";
import { applyCredits, carryOutOf } from "../credits";
import { calculateSettlement } from "../settlement";
import type { InvoiceBreakdown } from "../types";

const base = (totalAmount: number) => ({ totalAmount }) as InvoiceBreakdown;

describe("applyCredits", () => {
  it("không có khoản trừ, không có phần chuyển → giữ nguyên breakdown", () => {
    const b = base(3000000);
    expect(applyCredits(b, [], 0)).toBe(b);
  });

  it("trừ một phần → tổng giảm, không chuyển kỳ sau", () => {
    const r = applyCredits(base(3000000), [{ name: "Tenant ứng sửa ống nước", amount: 400000 }], 0);
    expect(r.totalAmount).toBe(2600000);
    expect(r.credits).toMatchObject({ creditsTotal: 400000, carryIn: 0, subtotal: 3000000, net: 2600000, carryOut: 0 });
  });

  it("trừ quá tổng → hóa đơn 0 đ, phần âm chuyển kỳ sau", () => {
    const r = applyCredits(base(1000000), [{ name: "Hoàn tiền cọc xe", amount: 1500000 }], 0);
    expect(r.totalAmount).toBe(0);
    expect(r.credits).toMatchObject({ net: -500000, carryOut: 500000 });
  });

  it("nhận phần chuyển từ kỳ trước, cộng dồn với khoản trừ kỳ này", () => {
    const r = applyCredits(base(2000000), [{ name: "A", amount: 100000 }], 500000);
    expect(r.totalAmount).toBe(1400000);
    expect(r.credits).toMatchObject({ creditsTotal: 100000, carryIn: 500000, carryOut: 0 });
  });

  it("chuỗi 2 kỳ: kỳ 1 âm 300.000 → kỳ 2 trừ tiếp", () => {
    const k1 = applyCredits(base(700000), [{ name: "A", amount: 1000000 }], 0);
    const k2 = applyCredits(base(2500000), [], carryOutOf(k1));
    expect(k1.totalAmount).toBe(0);
    expect(k2.totalAmount).toBe(2200000);
    expect(k2.credits?.carryIn).toBe(300000);
  });

  it("bỏ khoản không tên hoặc ≤ 0", () => {
    const r = applyCredits(base(100), [{ name: "", amount: 50 }, { name: "B", amount: 0 }], 0);
    expect(r.totalAmount).toBe(100);
  });
});

describe("carryOutOf", () => {
  it("đọc an toàn từ breakdown cũ không có credits", () => {
    expect(carryOutOf({})).toBe(0);
    expect(carryOutOf(null)).toBe(0);
    expect(carryOutOf({ credits: { carryOut: 250000 } })).toBe(250000);
  });
});

describe("quyết toán với phần trừ còn dư", () => {
  it("phần trừ chưa hết được cộng vào tiền hoàn cọc", () => {
    const finalPeriod = applyCredits(base(1000000), [{ name: "A", amount: 1300000 }], 0); // dư 300.000
    const s = calculateSettlement({
      finalPeriod,
      handoverItems: [],
      unpaidInvoices: [],
      depositAmount: 2000000,
      depositMonths: 1,
      moveOutDate: "2026-12-20",
    });
    expect(s.finalPeriodTotal).toBe(-300000);
    expect(s.refundAmount).toBe(2300000);
  });
});
