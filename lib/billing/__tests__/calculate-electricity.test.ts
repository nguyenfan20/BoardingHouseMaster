import { describe, expect, it } from "vitest";
import { calculateDualMeterElectricity, calculateSingleMeterElectricity } from "../calculate-electricity";

describe("calculateSingleMeterElectricity", () => {
  it("tính đúng phòng thường có thuế điện", () => {
    const result = calculateSingleMeterElectricity({
      oldIndex: 100,
      newIndex: 150,
      electricityRate: 3500,
      electricityTaxPercent: 4.5,
    });
    expect(result.consumedKwh).toBe(50);
    expect(result.electricity).toBe(175000);
    expect(result.tax).toBeCloseTo(7875);
    expect(result.totalElectric).toBeCloseTo(182875);
  });

  it("không cộng gì thêm nếu tax = 0", () => {
    const result = calculateSingleMeterElectricity({
      oldIndex: 0,
      newIndex: 10,
      electricityRate: 3500,
      electricityTaxPercent: 0,
    });
    expect(result.totalElectric).toBe(35000);
  });
});

describe("calculateDualMeterElectricity", () => {
  it("mặt bằng: chỉ áp dụng phụ thu 10%, KHÔNG cộng thuế", () => {
    const result = calculateDualMeterElectricity({
      indoor: { oldIndex: 100, newIndex: 130 },
      outdoor: { oldIndex: 200, newIndex: 220 },
      electricityRate: 3500,
      electricityTaxPercent: 0,
      dualMeterSurchargePercent: 10,
    });
    expect(result.consumedIndoor).toBe(30);
    expect(result.consumedOutdoor).toBe(20);
    expect(result.consumedKwh).toBe(50);
    expect(result.electricity).toBe(175000);
    expect(result.surcharge).toBeCloseTo(17500);
    expect(result.tax).toBe(0);
    expect(result.totalElectric).toBeCloseTo(192500);
  });

  it("phòng thường 2 đồng hồ: chỉ áp dụng thuế 4.5%, KHÔNG cộng phụ thu", () => {
    const result = calculateDualMeterElectricity({
      indoor: { oldIndex: 0, newIndex: 30 },
      outdoor: { oldIndex: 0, newIndex: 20 },
      electricityRate: 3500,
      electricityTaxPercent: 4.5,
      dualMeterSurchargePercent: 0,
    });
    expect(result.surcharge).toBe(0);
    expect(result.tax).toBeCloseTo(7875);
    expect(result.totalElectric).toBeCloseTo(182875);
  });

  it("cả hai đều 0 -> tổng tiền điện = tiền điện gốc", () => {
    const result = calculateDualMeterElectricity({
      indoor: { oldIndex: 0, newIndex: 10 },
      outdoor: { oldIndex: 0, newIndex: 10 },
      electricityRate: 3500,
      electricityTaxPercent: 0,
      dualMeterSurchargePercent: 0,
    });
    expect(result.totalElectric).toBe(70000);
  });
});

describe("làm tròn tiền về đồng (docs/BILLING.md § 0)", () => {
  it("thuế 4,5% ra số lẻ → làm tròn, tổng là số nguyên", () => {
    // 1.023 kWh × 3.500 = 3.580.500; thuế 4,5% = 161.122,5 → 161.123 (ca thật phòng Test 12/2026)
    const r = calculateDualMeterElectricity({
      indoor: { oldIndex: 6173, newIndex: 6277 },
      outdoor: { oldIndex: 1097, newIndex: 2016 },
      electricityRate: 3500,
      electricityTaxPercent: 4.5,
      dualMeterSurchargePercent: 0,
    });
    expect(r.tax).toBe(161123);
    expect(r.totalElectric).toBe(3741623);
    expect(Number.isInteger(r.totalElectric)).toBe(true);
  });

  it("chỉ số lẻ (kWh thập phân) → tiền điện gốc làm tròn", () => {
    const r = calculateSingleMeterElectricity({ oldIndex: 100, newIndex: 100.3, electricityRate: 3500, electricityTaxPercent: 0 });
    expect(r.electricity).toBe(1050);
  });

  it("phụ thu 2 đồng hồ làm tròn", () => {
    const r = calculateDualMeterElectricity({
      indoor: { oldIndex: 0, newIndex: 1 },
      outdoor: { oldIndex: 0, newIndex: 0 },
      electricityRate: 3333,
      electricityTaxPercent: 0,
      dualMeterSurchargePercent: 10,
    });
    expect(r.surcharge).toBe(333);
  });
});
