import { describe, expect, it } from "vitest";
import { formatVnDate } from "../utils";

describe("formatVnDate", () => {
  it("theo lịch VN, không theo UTC", () => {
    // 2026-12-09T18:30Z = 01:30 ngày 10/12 giờ VN
    expect(formatVnDate("2026-12-09T18:30:00Z")).toBe("10/12/2026");
    expect(formatVnDate("2026-12-09T16:59:59Z")).toBe("09/12/2026");
  });
});
