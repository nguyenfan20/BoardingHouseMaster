import { describe, expect, it } from "vitest";
import { invoiceFiltersQuery, parseInvoiceFilters, summarizeInvoices } from "../invoice-filters";

describe("parseInvoiceFilters", () => {
  it("mặc định kỳ mới nhất, không lọc trạng thái/phòng", () => {
    expect(parseInvoiceFilters({}, "2026-11-01")).toEqual({ month: "2026-11-01", status: null, roomId: null });
  });

  it("month=all → mọi kỳ; month=YYYY-MM → kỳ đó", () => {
    expect(parseInvoiceFilters({ month: "all" }, "2026-11-01").month).toBeNull();
    expect(parseInvoiceFilters({ month: "2026-09" }, "2026-11-01").month).toBe("2026-09-01");
  });

  it("bỏ qua giá trị lạ", () => {
    expect(parseInvoiceFilters({ month: "x", status: "abc", room: "a b;" }, null)).toEqual({ month: null, status: null, roomId: null });
  });

  it("đọc status + room", () => {
    expect(parseInvoiceFilters({ status: "unpaid", room: "r1" }, null)).toEqual({ month: null, status: "unpaid", roomId: "r1" });
  });
});

describe("invoiceFiltersQuery", () => {
  it("round-trip với parseInvoiceFilters, bỏ tham số mặc định", () => {
    const latest = "2026-11-01";
    expect(invoiceFiltersQuery({ month: latest, status: null, roomId: null }, latest)).toBe("");
    const q = invoiceFiltersQuery({ month: null, status: "unpaid", roomId: "r1" }, latest);
    expect(q).toBe("?month=all&status=unpaid&room=r1");
    const params = Object.fromEntries(new URLSearchParams(q.slice(1)));
    expect(parseInvoiceFilters(params, latest)).toEqual({ month: null, status: "unpaid", roomId: "r1" });
  });
});

describe("summarizeInvoices", () => {
  it("cộng riêng đã thu / còn nợ", () => {
    expect(
      summarizeInvoices([
        { status: "paid", total_amount: 100 },
        { status: "unpaid", total_amount: 250 },
        { status: "unpaid", total_amount: 50 },
        { status: "unpaid", total_amount: 0 },
      ])
    ).toEqual({ paidAmount: 100, paidCount: 1, unpaidAmount: 300, unpaidCount: 2 });
  });
});
