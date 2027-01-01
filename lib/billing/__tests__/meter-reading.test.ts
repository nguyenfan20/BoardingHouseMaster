import { describe, expect, it } from "vitest";
import { handoverRows, isConsumptionSpike, previousNewIndex, validateMeterReading } from "../meter-reading";

describe("previousNewIndex", () => {
  const rows = [
    { month: "2026-09-01", new_index: 100 },
    { month: "2026-11-01", new_index: 180 },
    { month: "2026-10-01", new_index: 140 },
  ];

  it("lấy chỉ số mới của kỳ gần nhất trước kỳ đang nhập", () => {
    expect(previousNewIndex(rows, "2026-12-01")).toBe(180);
    expect(previousNewIndex(rows, "2026-11-01")).toBe(140);
  });

  it("bỏ qua chính kỳ đang nhập và các kỳ sau", () => {
    expect(previousNewIndex(rows, "2026-10-01")).toBe(100);
  });

  it("không có kỳ trước → undefined", () => {
    expect(previousNewIndex(rows, "2026-09-01")).toBeUndefined();
    expect(previousNewIndex([], "2026-12-01")).toBeUndefined();
  });
});

describe("validateMeterReading", () => {
  it("hợp lệ khi mới >= cũ", () => {
    expect(validateMeterReading(100, 150)).toBeNull();
    expect(validateMeterReading(100, 100)).toBeNull();
  });

  it("báo lỗi khi mới < cũ, âm hoặc không phải số", () => {
    expect(validateMeterReading(150, 100)).toMatch(/nhỏ hơn/);
    expect(validateMeterReading(-1, 10)).toMatch(/âm/);
    expect(validateMeterReading(Number.NaN, 10)).toMatch(/số/);
  });
});

describe("isConsumptionSpike", () => {
  it("tăng hơn 50% → cảnh báo, đúng 50% thì không", () => {
    expect(isConsumptionSpike(151, 100)).toBe(true);
    expect(isConsumptionSpike(150, 100)).toBe(false);
    expect(isConsumptionSpike(80, 100)).toBe(false);
  });

  it("không có kỳ trước hoặc kỳ trước = 0 → không cảnh báo", () => {
    expect(isConsumptionSpike(100, null)).toBe(false);
    expect(isConsumptionSpike(100, 0)).toBe(false);
  });
});

describe("handoverRows", () => {
  it("người thuê sau bắt đầu từ chỉ số lúc trả phòng, không phải chỉ số chốt tháng trước đó", () => {
    const tenancies = [
      { end_month: "2026-12-01", move_out_readings: { single: 200 } },
      { end_month: null, move_out_readings: null },
    ];
    const rows = [{ month: "2026-12-01", new_index: 180 }, ...handoverRows(tenancies, "single")];
    expect(previousNewIndex(rows, "2027-01-01")).toBe(200);
    expect(handoverRows(tenancies, "water")).toEqual([]);
  });
});
