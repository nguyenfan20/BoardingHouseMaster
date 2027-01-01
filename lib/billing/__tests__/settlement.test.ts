import { describe, expect, it } from "vitest";
import { addMonths, calculateSettlement, depositFor, firstMonthForMoveIn, outstandingCredits, settlementMonthFor, settlementSlot } from "../settlement";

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

describe("trả phòng rồi có người vào ngay trong kỳ", () => {
  it("người mới bắt đầu từ chính kỳ quyết toán của người cũ", () => {
    const slot = settlementSlot(10, new Date(2026, 11, 20), "2026-06-01", ["2026-12-01"]);
    expect(slot).toBe("2027-01-01");
    expect(firstMonthForMoveIn(10, new Date(2026, 11, 22), addMonths(slot, -1))).toBe("2027-01-01");
  });
});

describe("depositFor", () => {
  it("giá phòng × 1 hoặc 2 tháng", () => {
    expect(depositFor(2500000, 1)).toBe(2500000);
    expect(depositFor(2500000, 2)).toBe(5000000);
  });
});

describe("settlementSlot", () => {
  const moveOut = new Date(2026, 11, 5); // chốt ngày 10 → theo ngày là kỳ 12/2026

  it("không có hóa đơn nào trùng → theo ngày trả phòng, không sớm hơn kỳ đầu", () => {
    expect(settlementSlot(10, moveOut, "2026-06-01", ["2026-11-01"])).toBe("2026-12-01");
    expect(settlementSlot(10, moveOut, "2027-01-01", [])).toBe("2027-01-01");
  });

  it("kỳ đó đã có hóa đơn tháng → lùi sang kỳ sau, không đè hóa đơn", () => {
    expect(settlementSlot(10, moveOut, "2026-06-01", ["2026-11-01", "2026-12-01"])).toBe("2027-01-01");
  });
});

describe("outstandingCredits", () => {
  const credit = (month: string, amount: number, tenancy_id: string | null = "t1") => ({ month, name: "Ứng sửa", amount, tenancy_id });

  it("lấy khoản của kỳ chưa có hóa đơn (kể cả tháng sau) + phần dư hóa đơn gần nhất, đúng lượt thuê", () => {
    const r = outstandingCredits({
      tenancyId: "t1",
      startMonth: "2026-10-01",
      credits: [
        credit("2026-09-01", 1), // trước lượt thuê
        credit("2026-12-01", 2), // đã vào hóa đơn kỳ 12
        credit("2027-03-01", 300000),
        credit("2027-03-01", 4, "t0"), // lượt thuê khác
      ],
      roomInvoices: [
        { month: "2026-12-01", tenancy_id: "t1", breakdown: { credits: { carryOut: 50000 } } },
        { month: "2026-11-01", tenancy_id: "t1", breakdown: { credits: { carryOut: 999 } } },
      ],
    });
    expect(r).toEqual({ items: [{ name: "Ứng sửa (T03/2027)", amount: 300000 }], carryIn: 50000 });
  });
});

describe("calculateSettlement", () => {
  const base = { credits: [], carryIn: 0, unpaidInvoices: [], handoverItems: [], depositMonths: 1, moveOutDate: "2026-12-20" };

  it("không nhập khoản nào → hoàn đủ cọc, không tự cộng tiền phòng", () => {
    const s = calculateSettlement({ ...base, depositAmount: 3000000 });
    expect(s).toMatchObject({ totalCharges: 0, refundAmount: 3000000, owedAmount: 0 });
    expect(s.finalPeriodTotal).toBeUndefined();
  });

  it("chỉ trừ các khoản admin nhập → hoàn phần dư", () => {
    const s = calculateSettlement({
      ...base,
      handoverItems: [{ name: "Tiền điện", amount: 400000 }, { name: "Tiền vệ sinh", amount: 200000 }],
      depositAmount: 3000000,
    });
    expect(s).toMatchObject({ handoverTotal: 600000, totalCharges: 600000, refundAmount: 2400000, owedAmount: 0 });
  });

  it("cọc không đủ → còn phải trả thêm", () => {
    const s = calculateSettlement({
      ...base,
      handoverItems: [{ name: "Sửa chữa", amount: 1000000 }],
      unpaidInvoices: [{ id: "i1", month: "2026-11-01", amount: 2500000 }],
      depositAmount: 3000000,
    });
    expect(s).toMatchObject({ unpaidTotal: 2500000, totalCharges: 3500000, refundAmount: 0, owedAmount: 500000 });
  });

  it("khoản trừ còn lại + phần dư kỳ trước được cộng vào tiền hoàn", () => {
    const s = calculateSettlement({
      ...base,
      handoverItems: [{ name: "Tiền vệ sinh", amount: 200000 }],
      credits: [{ name: "Ứng sửa ống nước", amount: 300000 }],
      carryIn: 100000,
      depositAmount: 2000000,
    });
    expect(s).toMatchObject({ creditsTotal: 400000, totalCharges: 200000, refundAmount: 2200000 });
  });

  it("bỏ khoản không tên hoặc ≤ 0; cọc chưa nhập (0) → toàn bộ là còn nợ", () => {
    const s = calculateSettlement({
      ...base,
      handoverItems: [{ name: "", amount: 50000 }, { name: "Sửa khoá", amount: 0 }, { name: "Mất chìa", amount: 50000 }],
      depositAmount: 0,
      depositMonths: null,
    });
    expect(s.handoverItems).toEqual([{ name: "Mất chìa", amount: 50000 }]);
    expect(s.owedAmount).toBe(50000);
  });
});
