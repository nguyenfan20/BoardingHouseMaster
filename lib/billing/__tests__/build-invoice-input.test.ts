import { describe, expect, it } from "vitest";
import {
  buildInvoiceInput,
  otherFeesFromConfig,
  selectEligibleExtraFees,
  toExtraFeeItems,
  type ApprovedFeeLike,
} from "../build-invoice-input";
import { calculateInvoice } from "../generate-invoice";

const fee = (over: Partial<ApprovedFeeLike>): ApprovedFeeLike => ({
  id: "f",
  fee_name: "Sửa vòi",
  amount: 100000,
  note: null,
  status: "approved",
  month: "2026-11-01",
  invoice_id: null,
  ...over,
});

describe("selectEligibleExtraFees", () => {
  const invoices = [
    { id: "paid-oct", month: "2026-10-01", status: "paid", kind: "monthly" },
    { id: "unpaid-sep", month: "2026-09-01", status: "unpaid", kind: "monthly" },
  ];

  it("lấy fee cùng kỳ, bỏ fee đã nằm trong hóa đơn đã thanh toán", () => {
    const fees = [fee({ id: "a" }), fee({ id: "b", invoice_id: "paid-oct", month: "2026-10-01" })];
    expect(selectEligibleExtraFees(fees, invoices, "2026-11-01").map((f) => f.id)).toEqual(["a"]);
  });

  it("fee kỳ trước: chuyển kỳ nếu chưa gắn hóa đơn hoặc tháng đó đã thanh toán", () => {
    const fees = [
      fee({ id: "no-invoice", month: "2026-08-01" }),
      fee({ id: "month-paid", month: "2026-10-01", invoice_id: "other" }),
      fee({ id: "month-unpaid", month: "2026-09-01", invoice_id: "unpaid-sep" }),
    ];
    expect(selectEligibleExtraFees(fees, invoices, "2026-11-01").map((f) => f.id)).toEqual(["no-invoice", "month-paid"]);
  });

  it("bỏ fee của kỳ sau và fee chưa duyệt", () => {
    const fees = [fee({ id: "future", month: "2026-12-01" }), fee({ id: "pending", status: "pending" })];
    expect(selectEligibleExtraFees(fees, invoices, "2026-11-01")).toEqual([]);
  });
});

describe("toExtraFeeItems", () => {
  it("fee chuyển kỳ ghi rõ tháng gốc", () => {
    const [item] = toExtraFeeItems([fee({ month: "2026-09-01", note: "bếp" })], "2026-11-01");
    expect(item.feeName).toBe("Sửa vòi (T09/2026)");
    expect(item.note).toBe("Bổ sung từ tháng 09/2026 · bếp");
  });
});

describe("otherFeesFromConfig", () => {
  it("bỏ dòng thiếu tên hoặc số tiền ≤ 0, chịu được dữ liệu sai kiểu", () => {
    expect(otherFeesFromConfig([{ name: "Rác", amount: 30000 }, { name: "", amount: 5 }, { name: "X", amount: 0 }])).toEqual([
      { name: "Rác", amount: 30000 },
    ]);
    expect(otherFeesFromConfig(null)).toEqual([]);
  });
});

describe("buildInvoiceInput", () => {
  const room = { base_price: 2000000, num_occupants: 2 };
  const config = {
    electricity_rate: 3500,
    electricity_tax_percent: 0,
    has_dual_meter: false,
    dual_meter_surcharge_percent: 0,
    water_calc_type: "per_person",
    water_rate: 100000,
    other_fees: [{ name: "Rác", amount: 30000 }],
  };

  it("1 đồng hồ + nước theo người → input đúng, tổng tiền khớp calculateInvoice", () => {
    const result = buildInvoiceInput({
      room,
      config,
      meterReadings: [{ meter_type: "single", old_index: 100, new_index: 200 }],
      waterReading: null,
      extraFees: [],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // 2.000.000 + 100 kWh × 3.500 + 2 × 100.000 + 30.000
    expect(calculateInvoice(result.input).totalAmount).toBe(2000000 + 350000 + 200000 + 30000);
  });

  it("thiếu chỉ số điện / 2 đồng hồ thiếu một bên → missing meter", () => {
    expect(buildInvoiceInput({ room, config, meterReadings: [], waterReading: null, extraFees: [] })).toMatchObject({
      ok: false,
      missing: "meter",
    });
    expect(
      buildInvoiceInput({
        room,
        config: { ...config, has_dual_meter: true },
        meterReadings: [{ meter_type: "indoor", old_index: 1, new_index: 2 }],
        waterReading: null,
        extraFees: [],
      })
    ).toMatchObject({ ok: false, missing: "meter" });
  });

  it("nước theo m³ mà thiếu chỉ số nước → missing water", () => {
    expect(
      buildInvoiceInput({
        room,
        config: { ...config, water_calc_type: "per_m3" },
        meterReadings: [{ meter_type: "single", old_index: 1, new_index: 2 }],
        waterReading: null,
        extraFees: [],
      })
    ).toMatchObject({ ok: false, missing: "water" });
  });
});
