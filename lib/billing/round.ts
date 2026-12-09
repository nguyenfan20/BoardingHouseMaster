// Làm tròn tiền về đồng gần nhất — docs/BILLING.md § 0. Mọi khoản tiền trong breakdown đi qua đây
// để hóa đơn không có số lẻ dưới 1 đồng (VD thuế 4,5% của 3.580.500 đ = 161.122,5 → 161.123).
export function roundVnd(amount: number): number {
  return Math.round(amount);
}
