import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/badge";
import { NoInvoicesIllustration } from "@/components/illustrations";
import { cn, formatMonthLabel } from "@/lib/utils";
import { dueLabelFor } from "@/lib/payment";
import { FOCUS_RING } from "@/components/ui/styles";
import { StatCard, MiniBarChart } from "@/components/tenant-dashboard-charts";
import type { TrendData, BarChartData } from "@/components/tenant-dashboard-charts";
import type { InvoiceBreakdown } from "@/lib/billing/types";

export const dynamic = "force-dynamic";

// ── helpers ──────────────────────────────────────────────────────────────────

function currentMonthIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
}

function prevMonthIso(monthIso: string): string {
  const [y, m] = monthIso.split("-").map(Number);
  const d = new Date(y, m - 2, 1); // m-1 là tháng hiện tại (0-based), m-2 là tháng trước
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

/** Extract consumed kWh from invoice breakdown */
function getConsumedKwh(breakdown: InvoiceBreakdown): number {
  return breakdown.electricity.consumedKwh;
}

/** Extract water amount from invoice breakdown */
function getWaterUsage(breakdown: InvoiceBreakdown): { value: number; unit: string } {
  if (breakdown.water.calcType === "per_m3" && breakdown.water.consumedM3 != null) {
    return { value: breakdown.water.consumedM3, unit: "m³" };
  }
  return { value: breakdown.water.water, unit: "đ" };
}

// ── page ─────────────────────────────────────────────────────────────────────

export default async function TenantInvoicesPage() {
  const supabase = await createClient();
  const result = await getCurrentProfile();
  const roomId = result?.profile.room_id;
  const month = currentMonthIso();
  const prevMonth = prevMonthIso(month);

  // Fetch invoices
  const { data: invoices } = await supabase
    .from("invoices")
    .select("*")
    .order("month", { ascending: false });

  // Fetch meter history (last 6 months) for charts
  const [{ data: meterReadings }, { data: waterReadings }, { data: config }] = await Promise.all([
    roomId
      ? supabase
          .from("meter_readings")
          .select("month, meter_type, old_index, new_index")
          .eq("room_id", roomId)
          .order("month", { ascending: false })
          .limit(36) // covers 6 months dual meter
      : Promise.resolve({ data: [] as never[] }),
    roomId
      ? supabase
          .from("water_readings")
          .select("month, old_index, new_index")
          .eq("room_id", roomId)
          .order("month", { ascending: false })
          .limit(6)
      : Promise.resolve({ data: [] as never[] }),
    roomId
      ? supabase.from("billing_config").select("billing_day").eq("room_id", roomId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  // ── Build trend data from invoices ─────────────────────────────────────────

  // Find current and previous month invoices (by billing month)
  // So sánh tháng này/tháng trước chỉ trên hóa đơn thường — hóa đơn quyết toán đã trừ cọc nên không so được.
  const monthlyInvoices = invoices?.filter((inv) => inv.kind !== "settlement");
  const currentInvoice = monthlyInvoices?.find((inv) => inv.month <= month);
  const prevInvoice = currentInvoice
    ? monthlyInvoices?.find((inv) => inv.month < currentInvoice.month)
    : null;

  const currentBreakdown = currentInvoice
    ? (currentInvoice.breakdown as unknown as InvoiceBreakdown)
    : null;
  const prevBreakdown = prevInvoice
    ? (prevInvoice.breakdown as unknown as InvoiceBreakdown)
    : null;

  // Build stat cards
  const statCards: TrendData[] = [];

  if (currentBreakdown) {
    // Tiền điện
    statCards.push({
      label: "Tiêu thụ điện",
      currentValue: getConsumedKwh(currentBreakdown),
      previousValue: prevBreakdown ? getConsumedKwh(prevBreakdown) : null,
      unit: "kWh",
      colorClass: "brand",
    });

    // Tiền nước
    const waterCurrent = getWaterUsage(currentBreakdown);
    const waterPrev = prevBreakdown ? getWaterUsage(prevBreakdown) : null;
    if (waterCurrent.unit === "m³") {
      statCards.push({
        label: "Tiêu thụ nước",
        currentValue: waterCurrent.value,
        previousValue: waterPrev?.unit === "m³" ? waterPrev.value : null,
        unit: "m³",
        colorClass: "info",
      });
    }

    // Tổng hóa đơn
    statCards.push({
      label: "Tổng hóa đơn gần nhất",
      currentValue: currentInvoice!.total_amount,
      previousValue: prevInvoice ? prevInvoice.total_amount : null,
      unit: "đ",
      colorClass: "warning",
    });
  }

  // ── Build bar chart data from meter history ────────────────────────────────

  // Electricity: group by month, sum consumed kWh
  const electricMonths = new Map<string, number>();
  for (const r of meterReadings ?? []) {
    const consumed = r.new_index - r.old_index;
    electricMonths.set(r.month, (electricMonths.get(r.month) ?? 0) + consumed);
  }
  const electricChartItems = [...electricMonths.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-6)
    .map(([month, value]) => ({ month, value }));

  const electricChart: BarChartData = {
    label: "Tiêu thụ điện theo tháng (kWh)",
    items: electricChartItems,
    unit: "kWh",
    barColor: "bg-brand-500",
  };

  // Water: if per_m3
  const waterChartItems = (waterReadings ?? [])
    .map((r) => ({ month: r.month, value: r.new_index - r.old_index }))
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-6);

  const waterChart: BarChartData | null =
    waterChartItems.length > 0
      ? {
          label: "Tiêu thụ nước theo tháng (m³)",
          items: waterChartItems,
          unit: "m³",
          barColor: "bg-info-600",
        }
      : null;

  // ── Unpaid invoices ────────────────────────────────────────────────────────
  // Cũ nhất trước: trả nợ cũ trước, và hóa đơn quá hạn nổi lên đầu.
  // Quyết toán trả phòng mà được hoàn cọc có total_amount = 0 → không phải khoản cần trả.
  const unpaidInvoices = (invoices?.filter((inv) => inv.status === "unpaid" && inv.total_amount > 0) ?? []).sort((a, b) =>
    a.month.localeCompare(b.month)
  );
  const settlementInvoice = invoices?.find((inv) => inv.kind === "settlement") ?? null;
  const settlementInfo = settlementInvoice
    ? (settlementInvoice.breakdown as unknown as { settlement?: { refundAmount: number; owedAmount: number } }).settlement
    : undefined;
  const unpaidTotal = unpaidInvoices.reduce((sum, inv) => sum + inv.total_amount, 0);
  const billingDay = config?.billing_day ?? 1;
  const paidInvoices = invoices?.filter((inv) => inv.status === "paid") ?? [];

  return (
    <div className="space-y-6">
      {/* Đã trả phòng: quyết toán cọc lên đầu (docs/BILLING.md § 9) */}
      {/* Còn nợ thì đã nằm trong khối "Cần thanh toán" — thẻ riêng chỉ cho trường hợp được hoàn cọc. */}
      {settlementInvoice && settlementInfo && settlementInfo.owedAmount === 0 && (
        <Link
          href={`/invoices/${settlementInvoice.id}`}
          className={cn(
            "block rounded-xl border border-neutral-200 bg-white p-4 transition-colors duration-150 ease-out hover:border-brand-300",
            FOCUS_RING
          )}
        >
          <p className="text-sm text-neutral-600">Quyết toán trả phòng · kỳ {formatMonthLabel(settlementInvoice.month)}</p>
          <p className="mt-1 text-lg font-semibold text-neutral-900">
            {settlementInfo.owedAmount > 0
              ? `Còn phải trả thêm ${settlementInfo.owedAmount.toLocaleString("vi-VN")} đ`
              : `Được hoàn lại ${settlementInfo.refundAmount.toLocaleString("vi-VN")} đ tiền cọc`}
          </p>
          <p className="mt-1 text-sm font-medium text-brand-700">Xem chi tiết →</p>
        </Link>
      )}

      <h1 className="sr-only">Trang chủ</h1>

      {/* ── Cần thanh toán: hero clay (skill ui-design §2), thông tin quan trọng nhất của tenant (issue #9) ── */}
      <section
        aria-labelledby="can-thanh-toan"
        className="relative overflow-hidden rounded-3xl bg-brand-50 px-6 py-10 print:hidden"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 bg-brand-100 opacity-70 sm:h-40 sm:w-40"
          style={{
            borderRadius: "70% 30% 50% 50% / 30% 60% 40% 70%",
            boxShadow: "6px 6px 12px rgba(84,107,65,.12), inset 2px 2px 6px rgba(255,255,255,.65)",
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-8 -left-6 h-20 w-20 bg-brand-200 opacity-50 sm:h-28 sm:w-28"
          style={{
            borderRadius: "40% 60% 70% 30% / 40% 50% 60% 50%",
            boxShadow: "4px 4px 10px rgba(84,107,65,.10), inset 1px 1px 4px rgba(255,255,255,.6)",
          }}
        />

        <div className="relative z-10">
          <p id="can-thanh-toan" className="text-sm font-medium uppercase tracking-widest text-brand-600">
            Cần thanh toán
          </p>
          {unpaidInvoices.length === 0 ? (
            <div className="mt-2">
              <p className="text-2xl font-bold text-neutral-900">Không có khoản nào cần trả</p>
              <p className="mt-1 text-sm text-neutral-600">
                {invoices && invoices.length > 0
                  ? "Bạn đã thanh toán hết các hóa đơn. Hóa đơn kỳ sau sẽ hiện ở đây."
                  : "Hóa đơn hằng tháng sẽ hiện ở đây sau khi quản lý tạo."}
              </p>
            </div>
          ) : (
            <>
              <p className="mt-2 text-4xl font-extrabold text-neutral-900">
                {unpaidTotal.toLocaleString("vi-VN")} <span className="text-2xl font-bold">đ</span>
              </p>
              <ul className="mt-4 space-y-2">
                {unpaidInvoices.map((inv) => {
                  const due =
                    inv.kind === "settlement"
                      ? { text: "Quyết toán trả phòng — trả phần còn thiếu sau khi trừ cọc", overdue: false }
                      : dueLabelFor(inv, billingDay);
                  return (
                    <li key={inv.id} className="flex flex-col gap-3 rounded-xl bg-white/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="font-semibold text-neutral-900">
                          Kỳ {formatMonthLabel(inv.month)}
                          {unpaidInvoices.length > 1 && (
                            <span className="font-normal text-neutral-600"> · {inv.total_amount.toLocaleString("vi-VN")} đ</span>
                          )}
                        </p>
                        <p className={cn("mt-0.5 text-sm", due.overdue ? "font-medium text-error-600" : "text-neutral-600")}>
                          {due.text}
                        </p>
                      </div>
                      <Link
                        href={`/invoices/${inv.id}`}
                        className={cn(
                          "inline-flex shrink-0 items-center justify-center rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-medium text-white transition-colors duration-150 ease-out hover:bg-brand-700 active:bg-brand-700",
                          FOCUS_RING
                        )}
                      >
                        Xem QR &amp; thanh toán
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </section>

      {/* ── Stats row ──────────────────────────────────────────────────────── */}
      {statCards.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {statCards.map((card) => (
            <StatCard key={card.label} data={card} />
          ))}
        </div>
      )}

      {/* ── Charts ─────────────────────────────────────────────────────────── */}
      {(electricChartItems.length > 0 || waterChart) && (
        <div className={`grid gap-3 ${waterChart ? "sm:grid-cols-2" : ""}`}>
          {electricChartItems.length > 0 && <MiniBarChart data={electricChart} />}
          {waterChart && <MiniBarChart data={waterChart} />}
        </div>
      )}

      {/* ── All invoices ───────────────────────────────────────────────────── */}
      <section>
        <h2 className="mb-3 text-sm font-semibold text-neutral-900">
          {paidInvoices.length > 0 ? "Lịch sử hóa đơn" : "Hóa đơn"}
        </h2>

        {!invoices || invoices.length === 0 ? (
          <EmptyState
            illustration={<NoInvoicesIllustration />}
            title="Chưa có hóa đơn nào"
            description="Hóa đơn hàng tháng sẽ hiện ở đây sau khi quản lý tạo."
          />
        ) : paidInvoices.length === 0 && unpaidInvoices.length > 0 ? (
          <p className="text-sm text-neutral-500">Chưa có hóa đơn nào đã thanh toán.</p>
        ) : (
          <ul className="space-y-2">
            {paidInvoices.map((invoice) => (
              <InvoiceRow key={invoice.id} invoice={invoice} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ── Invoice row component ────────────────────────────────────────────────────

function InvoiceRow({
  invoice,
  highlight = false,
}: {
  invoice: { id: string; month: string; total_amount: number; status: string };
  highlight?: boolean;
}) {
  const isPaid = invoice.status === "paid";
  return (
    <li>
      <Link
        href={`/invoices/${invoice.id}`}
        className={`group flex items-center justify-between gap-3 rounded-xl border p-4 transition-colors duration-150 ease-out active:bg-neutral-50 ${
          highlight
            ? "border-warning-600/30 bg-warning-50/50 hover:border-warning-600/50"
            : "border-neutral-200 bg-white hover:border-brand-300"
        }`}
      >
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-neutral-900 group-hover:text-brand-700">
            Tháng {formatMonthLabel(invoice.month)}
          </p>
          <p className="mt-0.5 text-sm font-medium text-neutral-600">
            {invoice.total_amount.toLocaleString("vi-VN")} đ
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={isPaid ? "paid" : "unpaid"}>
            {isPaid ? (invoice.total_amount === 0 ? "Không cần thu" : "Đã thanh toán") : "Chưa thanh toán"}
          </StatusBadge>
          <svg
            className="h-4 w-4 text-neutral-400 transition-transform group-hover:translate-x-0.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </div>
      </Link>
    </li>
  );
}
