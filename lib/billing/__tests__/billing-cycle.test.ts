import { describe, expect, it } from "vitest";
import {
  autoInvoiceMonths,
  billingCycleDate,
  billingMonthFor,
  invoiceDueDate,
  isInvoiceOverdue,
  missedBillingMonth,
  normalizeBillingDay,
  vietnamToday,
} from "../billing-cycle";

describe("normalizeBillingDay", () => {
  it("kẹp về khoảng 1..31", () => {
    expect(normalizeBillingDay(0)).toBe(1);
    expect(normalizeBillingDay(32)).toBe(31);
    expect(normalizeBillingDay(31)).toBe(31);
    expect(normalizeBillingDay(15)).toBe(15);
    expect(normalizeBillingDay(NaN)).toBe(1);
  });
});

describe("billingMonthFor", () => {
  it("đã qua ngày chốt → kỳ là tháng hiện tại", () => {
    expect(billingMonthFor(5, new Date(2026, 8, 13))).toBe("2026-09-01");
    expect(billingMonthFor(13, new Date(2026, 8, 13))).toBe("2026-09-01");
  });

  it("chưa tới ngày chốt → kỳ vẫn là tháng trước", () => {
    expect(billingMonthFor(20, new Date(2026, 8, 13))).toBe("2026-08-01");
  });

  it("lùi qua mốc năm", () => {
    expect(billingMonthFor(10, new Date(2026, 0, 3))).toBe("2025-12-01");
  });
});

describe("billingCycleDate", () => {
  it("trả ngày chốt của kỳ đang tính", () => {
    const d = billingCycleDate(20, new Date(2026, 8, 13));
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(7); // tháng 8
    expect(d.getDate()).toBe(20);
  });

  it("tháng không đủ ngày → dùng ngày cuối tháng (VD: ngày 31 trong tháng 2)", () => {
    // Tháng 2/2026 có 28 ngày → billing day 31 fallback về 28
    const d = billingCycleDate(31, new Date(2026, 2, 15)); // tháng 3, chưa tới ngày 31 → kỳ tháng 2
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(1); // tháng 2
    expect(d.getDate()).toBe(28); // ngày cuối tháng 2
  });

  it("tháng 30 ngày với billing day 31 → dùng ngày 30", () => {
    const d = billingCycleDate(31, new Date(2026, 9, 5)); // tháng 10, chưa tới 31 → kỳ tháng 9
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(8); // tháng 9 (30 ngày)
    expect(d.getDate()).toBe(30);
  });

  it("tháng đủ 31 ngày → dùng đúng ngày 31", () => {
    const d = billingCycleDate(31, new Date(2026, 7, 5)); // tháng 8, chưa tới 31 → kỳ tháng 7
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(6); // tháng 7 (31 ngày)
    expect(d.getDate()).toBe(31);
  });
});

describe("vietnamToday", () => {
  const ymd = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

  it("00:00–06:59 giờ VN vẫn là ngày VN dù UTC còn ở hôm trước", () => {
    // 2026-12-09T18:30Z = 01:30 ngày 10/12 giờ VN
    expect(ymd(vietnamToday(new Date("2026-12-09T18:30:00Z")))).toEqual([2026, 12, 10]);
  });

  it("qua mốc năm theo giờ VN", () => {
    // 2026-12-31T17:00Z = 00:00 ngày 01/01/2027 giờ VN
    expect(ymd(vietnamToday(new Date("2026-12-31T17:00:00Z")))).toEqual([2027, 1, 1]);
    expect(ymd(vietnamToday(new Date("2026-12-31T16:59:59Z")))).toEqual([2026, 12, 31]);
  });

  it("tenant và admin cùng một thời điểm → cùng một kỳ (ngày chốt 10, 01:30 ngày 10/12 giờ VN)", () => {
    const now = new Date("2026-12-09T18:30:00Z");
    expect(billingMonthFor(10, vietnamToday(now))).toBe("2026-12-01");
  });

  it("ví dụ issue #4: ngày chốt 10, nhập ngày 03/12 → kỳ 11/2026", () => {
    expect(billingMonthFor(10, vietnamToday(new Date("2026-12-03T03:00:00Z")))).toBe("2026-11-01");
  });
});

describe("isInvoiceOverdue", () => {
  const unpaid = (month: string) => ({ month, status: "unpaid" });

  it("chưa tới ngày chốt kỳ sau → hóa đơn kỳ trước chưa quá hạn", () => {
    // chốt ngày 10, hôm nay 05/12 → kỳ đang chốt vẫn là 11/2026
    expect(isInvoiceOverdue(unpaid("2026-11-01"), 10, new Date(2026, 11, 5))).toBe(false);
  });

  it("đã tới ngày chốt kỳ sau mà còn unpaid → quá hạn", () => {
    expect(isInvoiceOverdue(unpaid("2026-11-01"), 10, new Date(2026, 11, 10))).toBe(true);
    expect(isInvoiceOverdue(unpaid("2026-10-01"), 10, new Date(2026, 11, 5))).toBe(true);
  });

  it("đã thanh toán thì không bao giờ quá hạn", () => {
    expect(isInvoiceOverdue({ month: "2026-01-01", status: "paid" }, 10, new Date(2026, 11, 10))).toBe(false);
  });
});

describe("invoiceDueDate", () => {
  const ymd = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

  it("ngày chốt của tháng kế tiếp", () => {
    expect(ymd(invoiceDueDate("2026-11-01", 10))).toEqual([2026, 12, 10]);
  });

  it("qua năm", () => {
    expect(ymd(invoiceDueDate("2026-12-01", 5))).toEqual([2027, 1, 5]);
  });

  it("tháng kế tiếp ngắn hơn ngày chốt → ngày cuối tháng", () => {
    expect(ymd(invoiceDueDate("2027-01-01", 31))).toEqual([2027, 2, 28]);
  });

  it("khớp isInvoiceOverdue: đúng ngày hạn là quá hạn, hôm trước thì chưa", () => {
    const inv = { month: "2026-11-01", status: "unpaid" };
    expect(isInvoiceOverdue(inv, 10, new Date(2026, 11, 9))).toBe(false);
    expect(isInvoiceOverdue(inv, 10, invoiceDueDate("2026-11-01", 10))).toBe(true);
  });
});

describe("missedBillingMonth", () => {
  const today = new Date(2027, 0, 1);
  const none = () => false;
  it("báo kỳ liền trước khi chưa có hóa đơn, kể cả qua năm", () => {
    expect(missedBillingMonth({ billingDay: 1, startMonth: "2026-08-01", hasInvoice: none }, today)).toBe("2026-12-01");
    expect(missedBillingMonth({ billingDay: 20, startMonth: "2026-08-01", hasInvoice: none }, today)).toBe("2026-11-01");
  });
  it("không báo khi đã có hóa đơn hoặc kỳ đó trước lượt thuê", () => {
    expect(missedBillingMonth({ billingDay: 1, startMonth: "2026-08-01", hasInvoice: (m) => m === "2026-12-01" }, today)).toBeNull();
    expect(missedBillingMonth({ billingDay: 1, startMonth: "2027-01-01", hasInvoice: none }, today)).toBeNull();
  });
});

describe("autoInvoiceMonths", () => {
  it("lấy cả kỳ bị sót và kỳ đang chốt, cũ trước", () => {
    expect(autoInvoiceMonths({ billingDay: 1, startMonth: "2026-08-01", hasInvoice: () => false }, new Date(2027, 0, 1))).toEqual([
      "2026-12-01",
      "2027-01-01",
    ]);
  });
  it("sang tháng mới nhưng chưa tới ngày chốt vẫn lập kỳ tháng trước", () => {
    expect(
      autoInvoiceMonths({ billingDay: 15, startMonth: "2026-08-01", hasInvoice: (m) => m === "2026-11-01" }, new Date(2027, 0, 3))
    ).toEqual(["2026-12-01"]);
  });
  it("chưa tới kỳ đầu hoặc đã đủ hóa đơn thì không có kỳ nào", () => {
    const today = new Date(2027, 0, 1);
    expect(autoInvoiceMonths({ billingDay: 1, startMonth: "2027-02-01", hasInvoice: () => false }, today)).toEqual([]);
    expect(autoInvoiceMonths({ billingDay: 1, startMonth: "2026-08-01", hasInvoice: () => true }, today)).toEqual([]);
  });
});
