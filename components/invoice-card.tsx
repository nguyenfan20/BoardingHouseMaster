import { StatusBadge } from "@/components/ui/badge";
import { formatMonthLabel } from "@/lib/utils";
import type { InvoiceBreakdown } from "@/lib/billing/types";

function formatVnd(amount: number) {
  return `${amount.toLocaleString("vi-VN")} đ`;
}

const num = (n: number) => n.toLocaleString("vi-VN");

/** Dòng phụ dưới "Tiền điện": chỉ số cũ → mới (từng đồng hồ nếu có 2). */
function electricityIndexLabel(electricity: InvoiceBreakdown["electricity"]) {
  if (electricity.meterType === "single") {
    return `Chỉ số ${num(electricity.oldIndex)} → ${num(electricity.newIndex)}`;
  }
  return `Trong nhà ${num(electricity.indoor.oldIndex)} → ${num(electricity.indoor.newIndex)} · Ngoài trời ${num(electricity.outdoor.oldIndex)} → ${num(electricity.outdoor.newIndex)}`;
}

function electricityTaxLabel(breakdown: InvoiceBreakdown) {
  const isSurcharge = breakdown.electricity.meterType === "dual" && breakdown.electricity.surcharge > 0;
  if (isSurcharge) {
    return { label: `Phụ thu 2 đồng hồ (${breakdown.ratesSnapshot.dualMeterSurchargePercent}%)`, amount: (breakdown.electricity as { surcharge: number }).surcharge };
  }
  return { label: `Thuế điện (${breakdown.ratesSnapshot.electricityTaxPercent}%)`, amount: breakdown.electricity.tax };
}

/** Thẻ hóa đơn dùng chung cho tenant (/invoices/[id]) và admin (/room-invoices/[id]). */
export function InvoiceCard({
  invoice,
  roomName,
  qrOnlyWhenPrinting = false,
}: {
  invoice: { month: string; status: string; total_amount: number; qr_url: string | null; breakdown: unknown };
  roomName: string | undefined;
  /** true khi trang đã có PaymentPanel (QR lớn ở trên) — QR trong thẻ chỉ còn để bản in có mã. */
  qrOnlyWhenPrinting?: boolean;
}) {
  const breakdown = invoice.breakdown as InvoiceBreakdown;
  const tax = electricityTaxLabel(breakdown);

  return (
    // Toàn bộ khối này là nội dung được in khi bấm "Tải hóa đơn" — xem globals.css @media print.
    <div id="invoice-print-area" className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-6 print:border-0 print:p-0">
      <div className="flex items-start justify-between border-b border-neutral-200 pb-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-neutral-600">Hóa đơn tiền trọ</p>
          <h2 className="mt-1 text-xl font-semibold text-neutral-900">{roomName ?? "—"}</h2>
          <p className="mt-0.5 text-sm text-neutral-600">Tháng {formatMonthLabel(invoice.month)}</p>
        </div>
        <StatusBadge status={invoice.status as "paid" | "unpaid"}>{invoice.status === "paid" ? "Đã thanh toán" : "Chưa thanh toán"}</StatusBadge>
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_auto]">
        <dl className="space-y-2 text-sm">
          <Row label="Tiền phòng" value={formatVnd(breakdown.basePrice)} />
          <Row
            label={`Tiền điện — ${num(breakdown.electricity.consumedKwh)} kWh × ${formatVnd(breakdown.ratesSnapshot.electricityRate)}`}
            sub={electricityIndexLabel(breakdown.electricity)}
            value={formatVnd(breakdown.electricity.electricity)}
          />
          {tax.amount > 0 && <Row label={tax.label} value={formatVnd(tax.amount)} />}
          <Row label="Tiền nước" value={formatVnd(breakdown.water.water)} />
          {breakdown.otherFees?.items?.map((item, i) => (
            <Row key={`other-${i}`} label={item.name} value={formatVnd(item.amount)} />
          ))}
          {breakdown.extraFees.items.map((item, i) => (
            <Row key={`extra-${i}`} label={item.feeName} value={formatVnd(item.amount)} />
          ))}
          <div className="!mt-4 flex justify-between border-t border-neutral-200 pt-3 text-base font-semibold text-neutral-900">
            <span>Tổng cộng</span>
            <span>{formatVnd(invoice.total_amount)}</span>
          </div>
        </dl>

        {invoice.qr_url && invoice.status === "unpaid" && (
          <div
            className={`flex-col items-center gap-2 rounded-xl bg-neutral-50 p-4 print:flex print:bg-white lg:w-56 ${
              qrOnlyWhenPrinting ? "hidden" : "flex"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh QR động từ VietQR, không phù hợp next/image */}
            <img src={invoice.qr_url} alt="Mã QR chuyển khoản" className="h-44 w-44 rounded-xl border border-neutral-200 bg-white" />
            <p className="text-center text-xs text-neutral-600">Quét mã QR để chuyển khoản</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex justify-between gap-3 text-neutral-600">
      <span className="min-w-0">
        {label}
        {sub && <span className="mt-0.5 block text-xs text-neutral-500">{sub}</span>}
      </span>
      <span className="shrink-0 text-neutral-900">{value}</span>
    </div>
  );
}
