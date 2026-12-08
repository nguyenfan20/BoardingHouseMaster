import { describe, expect, it } from "vitest";
import { addMonths, calculateSettlement, depositFor, firstMonthForMoveIn, settlementMonthFor } from "../settlement";
import type { InvoiceBreakdown } from "../types";

const finalPeriod = (totalAmount: number) => ({ totalAmount }) as InvoiceBreakdown;

describe("addMonths", () => {
  it("cộng/trừ tháng qua mốc năm", () => {
    expect(addMonths("2026-12-01", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-01", -1)).toBe("2025-12-01");
  });
});

describe("settlementMonthFor", () => {
  it("chốt ngày 10, trả phòng 20/12 → kỳ 12 đã lập 10/12 → quyết toán kỳ 01/2027", () => {
    expect(settlementMonthFor(10, new Date(2026, 11, 20))).toBe("2027-01-01");
  });

  it("chốt ngày 10, trả phòng 05/12 (chưa tới ngày chốt) → quyết toán kỳ 12/2026", () => {
    expect(settlementMonthFor(10, new Date(2026, 11, 5))).toBe("2026-12-01");
  });
});

describe("firstMonthForMoveIn", () => {
  it("kỳ sau kỳ đang chốt lúc vào ở", () => {
    expect(firstMonthForMoveIn(10, new Date(2026, 11, 15))).toBe("2027-01-01");
    expect(firstMonthForMoveIn(10, new Date(2026, 11, 5))).toBe("2026-12-01");
  });

  it("luôn sau kỳ quyết toán của lượt thuê trước", () => {
    // người trước quyết toán kỳ 01/2027, người mới vào 05/12 → theo ngày là 12/2026 nhưng phải từ 02/2027
    expect(firstMonthForMoveIn(10, new Date(2026, 11, 5), "2027-01-01")).toBe("2027-02-01");
    expect(firstMonthForMoveIn(10, new Date(2027, 2, 15), "2027-01-01")).toBe("2027-04-01");
  });
});

describe("depositFor", () => {
  it("giá phòng × 1 hoặc 2 tháng", () => {
    expect(depositFor(2500000, 1)).toBe(2500000);
    expect(depositFor(2500000, 2)).toBe(5000000);
  });
});

describe("calculateSettlement", () => {
  const base = { unpaidInvoices: [], depositMonths: 1, moveOutDate: "2026-12-20" };

  it("cọc đủ → hoàn phần dư, không còn nợ", () => {
    const s = calculateSettlement({
      ...base,
      finalPeriod: finalPeriod(2400000),
      handoverItems: [{ name: "Tiền vệ sinh", amount: 200000 }],
      depositAmount: 3000000,
    });
    expect(s).toMatchObject({ handoverTotal: 200000, totalCharges: 2600000, refundAmount: 400000, owedAmount: 0 });
  });

  it("cọc không đủ → còn phải trả thêm", () => {
    const s = calculateSettlement({
      ...base,
      finalPeriod: finalPeriod(2400000),
      handoverItems: [],
      unpaidInvoices: [{ id: "i1", month: "2026-11-01", amount: 2500000 }],
      depositAmount: 3000000,
    });
    expect(s).toMatchObject({ unpaidTotal: 2500000, totalCharges: 4900000, refundAmount: 0, owedAmount: 1900000 });
  });

  it("bỏ khoản bàn giao không tên hoặc ≤ 0; cọc chưa nhập (0) → toàn bộ là còn nợ", () => {
    const s = calculateSettlement({
      ...base,
      finalPeriod: finalPeriod(1000000),
      handoverItems: [{ name: "", amount: 50000 }, { name: "Sửa khoá", amount: 0 }, { name: "Mất chìa", amount: 50000 }],
      depositAmount: 0,
      depositMonths: null,
    });
    expect(s.handoverItems).toEqual([{ name: "Mất chìa", amount: 50000 }]);
    expect(s.owedAmount).toBe(1050000);
  });
});
