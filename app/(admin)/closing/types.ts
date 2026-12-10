// Dữ liệu một dòng (một phòng) của màn Chốt tháng — server dựng, client hiển thị + tính dự tính.
import type { BillingConfigLike } from "@/lib/billing/build-invoice-input";
import type { ExtraFeeItem } from "@/lib/billing/types";

export type MeterKey = "single" | "indoor" | "outdoor" | "water";

export interface SavedReading {
  oldIndex: number;
  newIndex: number;
}

export interface ClosingRow {
  roomId: string;
  roomName: string;
  /** Kỳ đang chốt của phòng, "YYYY-MM-01" (billingMonthFor theo billing_day). */
  month: string;
  billingDay: number;
  room: { base_price: number; num_occupants: number };
  config: BillingConfigLike;
  /** Các đồng hồ cần nhập cho phòng này, theo thứ tự hiển thị. */
  meters: MeterKey[];
  /** Chỉ số đã lưu của kỳ này (nếu có). */
  saved: Partial<Record<MeterKey, SavedReading>>;
  /** Chỉ số mới của kỳ trước — làm chỉ số cũ; undefined = chưa có kỳ trước, admin tự nhập. */
  previousNew: Partial<Record<MeterKey, number>>;
  /** kWh tiêu thụ kỳ trước (để cảnh báo tăng > 50%); null = không có dữ liệu. */
  previousKwh: number | null;
  /** Phụ phí đã duyệt sẽ vào hóa đơn kỳ này (cho tiền dự tính). */
  extraFees: ExtraFeeItem[];
  /** Khoản trừ cho tenant của kỳ này (docs/BILLING.md § 5b). */
  credits: { id: string; name: string; amount: number }[];
  /** Phần trừ chuyển từ hóa đơn kỳ trước cùng lượt thuê. */
  carryIn: number;
  /** Có giá trị = hóa đơn kỳ này đã thu tiền, không đổi khoản trừ được. */
  creditsLocked: string | null;
  invoice: { id: string; status: "paid" | "unpaid"; totalAmount: number } | null;
}
