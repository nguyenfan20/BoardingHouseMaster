import { StatusBadge } from "@/components/ui/badge";
import { formatMonthLabel } from "@/lib/utils";
import type { InvoiceBreakdown } from "@/lib/billing/types";
import type { SettlementBreakdown } from "@/lib/billing/settlement";
import type { CreditsBreakdown, InvoiceBreakdownWithCredits } from "@/lib/billing/credits";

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
  const breakdown = invoice.breakdown as Partial<InvoiceBreakdownWithCredits> & { settlement?: SettlementBreakdown };
  // Hóa đơn quyết toán trả phòng (kind = 'settlement', docs/BILLING.md § 9).
  const settlement = breakdown.settlement;
  const statusLabel = settlement
    ? invoice.status === "paid"
      ? "Đã quyết toán"
      : "Chờ quyết toán"
    : invoice.status === "paid"
      ? invoice.total_amount === 0
        ? "Không cần thu"
        : "Đã thanh toán"
      : "Chưa thanh toán";

  return (
    // Toàn bộ khối này là nội dung được in khi bấm "Tải hóa đơn" — xem globals.css @media print.
    <div id="invoice-print-area" className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-6 print:border-0 print:p-0">
      <div className="flex items-start justify-between border-b border-neutral-200 pb-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-neutral-600">
            {settlement ? "Hóa đơn quyết toán trả phòng" : "Hóa đơn tiền trọ"}
          </p>
          <h2 className="mt-1 text-xl font-semibold text-neutral-900">{roomName ?? "—"}</h2>
          <p className="mt-0.5 text-sm text-neutral-600">
            {settlement ? `Trả phòng ngày ${formatIsoDate(settlement.moveOutDate)}` : `Tháng ${formatMonthLabel(invoice.month)}`}
          </p>
        </div>
        <StatusBadge status={invoice.status as "paid" | "unpaid"}>{statusLabel}</StatusBadge>
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_auto]">
        <dl className="space-y-2 text-sm">
          {/* Quyết toán từ 2027-01-01 chỉ có khoản admin nhập, không có kỳ cuối tự tính. */}
          {hasPeriod(breakdown) && <PeriodRows breakdown={breakdown} isSettlement={!!settlement} />}
          {settlement ? (
            <SettlementRows settlement={settlement} />
          ) : (
            <div className="!mt-4 flex justify-between border-t border-neutral-200 pt-3 text-base font-semibold text-neutral-900">
              <span>Tổng cộng</span>
              <span>{formatVnd(invoice.total_amount)}</span>
            </div>
          )}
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

function hasPeriod(breakdown: Partial<InvoiceBreakdownWithCredits>): breakdown is InvoiceBreakdownWithCredits {
  return breakdown.electricity !== undefined;
}

/** Tiền phòng, điện, nước, phụ phí, khoản trừ của một kỳ. */
function PeriodRows({ breakdown, isSettlement }: { breakdown: InvoiceBreakdownWithCredits; isSettlement: boolean }) {
  const credits = breakdown.credits;
  const tax = electricityTaxLabel(breakdown);
  return (
    <>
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
      {credits && <CreditRows credits={credits} isSettlement={isSettlement} />}
    </>
  );
}

/** "2026-12-20" → "20/12/2026". */
function formatIsoDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** Khoản trừ cho tenant + phần chuyển kỳ trước/kỳ sau — docs/BILLING.md § 5b. */
function CreditRows({ credits, isSettlement }: { credits: CreditsBreakdown; isSettlement: boolean }) {
  return (
    <>
      <div className="!mt-4 flex justify-between border-t border-neutral-200 pt-3 font-medium text-neutral-900">
        <span>Cộng tiền phòng & dịch vụ</span>
        <span>{formatVnd(credits.subtotal)}</span>
      </div>
      {credits.items.map((item, i) => (
        <Row key={`credit-${i}`} label={`Trừ: ${item.name}`} value={`− ${formatVnd(item.amount)}`} />
      ))}
      {credits.carryIn > 0 && <Row label="Trừ tiếp từ kỳ trước" value={`− ${formatVnd(credits.carryIn)}`} />}
      {credits.carryOut > 0 && (
        <p className="!mt-2 rounded-xl bg-brand-50 px-3 py-2 text-sm text-brand-700">
          {isSettlement
            ? `Còn ${formatVnd(credits.carryOut)} chưa trừ hết — đã cộng vào phần quyết toán bên dưới.`
            : `Kỳ này không phải trả. Còn ${formatVnd(credits.carryOut)} sẽ trừ tiếp vào hóa đơn kỳ sau.`}
        </p>
      )}
    </>
  );
}

/** Phần quyết toán: khoản admin nhập + nợ cũ − khoản trừ − cọc → hoàn lại / còn phải trả. */
function SettlementRows({ settlement: st }: { settlement: SettlementBreakdown }) {
  return (
    <>
      {st.finalPeriodTotal !== undefined && (
        <div className="!mt-4 flex justify-between border-t border-neutral-200 pt-3 font-medium text-neutral-900">
          <span>Tổng kỳ cuối (tính đủ tháng)</span>
          <span>{formatVnd(st.finalPeriodTotal)}</span>
        </div>
      )}
      {st.handoverItems.length > 0 && (
        <>
          <p className="!mt-4 text-xs font-medium uppercase tracking-wide text-neutral-600">{st.finalPeriodTotal === undefined ? "Các khoản quyết toán" : "Khoản bàn giao"}</p>
          {st.handoverItems.map((item, i) => (
            <Row key={`handover-${i}`} label={item.name} value={formatVnd(item.amount)} />
          ))}
        </>
      )}
      {st.unpaidInvoices.length > 0 && (
        <>
          <p className="!mt-4 text-xs font-medium uppercase tracking-wide text-neutral-600">Hóa đơn chưa thu, trừ vào cọc</p>
          {st.unpaidInvoices.map((inv) => (
            <Row key={inv.id} label={`Hóa đơn tháng ${formatMonthLabel(inv.month)}`} value={formatVnd(inv.amount)} />
          ))}
        </>
      )}
      <div className="!mt-4 flex justify-between border-t border-neutral-200 pt-3 font-medium text-neutral-900">
        <span>Tổng phải trả</span>
        <span>{formatVnd(st.totalCharges)}</span>
      </div>
      {st.creditItems?.map((item, i) => (
        <Row key={`credit-${i}`} label={`Trừ: ${item.name}`} value={`− ${formatVnd(item.amount)}`} />
      ))}
      <Row
        label={`Trừ tiền cọc${st.depositMonths ? ` (${st.depositMonths} tháng tiền phòng)` : ""}`}
        value={`− ${formatVnd(st.depositAmount)}`}
      />
      <div
        className={`!mt-4 flex justify-between rounded-xl px-3 py-2 text-base font-semibold ${
          st.owedAmount > 0 ? "bg-warning-50 text-warning-700" : "bg-brand-50 text-brand-700"
        }`}
      >
        <span>{st.owedAmount > 0 ? "Còn phải trả thêm" : "Hoàn lại tiền cọc"}</span>
        <span>{formatVnd(st.owedAmount > 0 ? st.owedAmount : st.refundAmount)}</span>
      </div>
      {st.handoverNote && <p className="!mt-3 whitespace-pre-line text-sm text-neutral-600">Ghi chú bàn giao: {st.handoverNote}</p>}
    </>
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
