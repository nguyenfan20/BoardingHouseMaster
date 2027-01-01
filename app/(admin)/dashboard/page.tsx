import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth";
import { billingMonthFor, isInvoiceOverdue, missedBillingMonth } from "@/lib/billing/billing-cycle";
import { cn, formatDateTimeLabel, formatMonthLabel } from "@/lib/utils";
import { MiniBarChart } from "@/components/tenant-dashboard-charts";
import { NoRoomsIllustration } from "@/components/illustrations";
import { Card, CardHeader } from "@/components/ui/card";
import { FOCUS_RING } from "@/components/ui/styles";
import type { InvoiceBreakdown } from "@/lib/billing/types";

const CHART_MONTHS = 6;
/** Mỗi nhóm "Việc cần làm" chỉ hiện vài dòng đầu, còn lại xem ở trang riêng. */
const TODO_LIMIT = 4;

/** `n` tháng liên tiếp kết thúc ở `endMonth` (YYYY-MM-01), cũ → mới. */
function monthsEndingAt(endMonth: string, n: number): string[] {
  const [y, m] = endMonth.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(y, m - 1 - (n - 1 - i), 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  });
}

const LINK = cn("rounded-xl font-medium text-brand-700 hover:text-brand-600", FOCUS_RING);

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  const [
    profileResult,
    { data: rooms },
    { data: configs },
    { data: invoiceKeys },
    { data: unpaidRows },
    { data: recentInvoices },
    { data: pendingFees, count: pendingFeeCount },
    { data: parkingRequests, count: parkingCount },
    { data: activeTenancies },
  ] = await Promise.all([
    getCurrentProfile(),
    supabase.from("rooms").select("id, name").eq("is_active", true).order("created_at", { ascending: true }),
    supabase.from("billing_config").select("room_id, billing_day"),
    // Không giới hạn: cần đủ mọi (phòng, kỳ) để biết phòng nào chưa có hóa đơn kỳ này.
    supabase.from("invoices").select("room_id, month").eq("kind", "monthly"),
    // Không giới hạn: "Còn phải thu" phải cộng cả hóa đơn nợ cũ.
    supabase.from("invoices").select("id, room_id, month, status, total_amount").eq("status", "unpaid"),
    // Chart chỉ cần vài tháng gần nhất.
    supabase
      .from("invoices")
      .select("month, status, total_amount, breakdown")
      .order("month", { ascending: false })
      .limit(200),
    supabase
      .from("extra_fees")
      .select("id, fee_name, room_id, month", { count: "exact" })
      .in("status", ["pending", "declared"])
      .order("created_at", { ascending: true })
      .limit(TODO_LIMIT),
    supabase
      .from("parking_requests")
      .select("id, plate_number, scheduled_at, note, room_id", { count: "exact" })
      .gte("scheduled_at", nowIso)
      .order("scheduled_at", { ascending: true })
      .limit(5),
    supabase.from("tenancies").select("room_id, start_month").is("end_month", null),
  ]);
  const tenancyStartByRoomId = new Map((activeTenancies ?? []).map((t) => [t.room_id, t.start_month]));

  const roomNameById = new Map((rooms ?? []).map((r) => [r.id, r.name]));
  const billingDayByRoomId = new Map((configs ?? []).map((c) => [c.room_id, c.billing_day]));
  const invoiceMonths = new Set((invoiceKeys ?? []).map((inv) => `${inv.room_id}:${inv.month}`));

  // ── Còn phải thu ──
  // Quyết toán 0 đ đang chờ hoàn cọc không phải khoản phải thu.
  const unpaidInvoices = (unpaidRows ?? []).filter((inv) => inv.total_amount > 0);
  const unpaidTotal = unpaidInvoices.reduce((sum, inv) => sum + inv.total_amount, 0);
  const unpaidRoomCount = new Set(unpaidInvoices.map((inv) => inv.room_id)).size;

  // ── Việc cần làm ──
  // Phòng đã tới ngày chốt của kỳ hiện tại mà chưa có hóa đơn cho kỳ đó.
  const dueRooms = (rooms ?? [])
    .map((room) => {
      const billingDay = billingDayByRoomId.get(room.id) ?? 1;
      return { ...room, billingDay, month: billingMonthFor(billingDay) };
    })
    // Chỉ phòng đang có lượt thuê và đã tới kỳ đầu của lượt thuê (phòng trống không cần hóa đơn).
    .filter((room) => {
      const start = tenancyStartByRoomId.get(room.id);
      return start !== undefined && room.month >= start && !invoiceMonths.has(`${room.id}:${room.month}`);
    });
  // Kỳ liền trước chưa lập hóa đơn: màn Chốt tháng chỉ có kỳ hiện tại nên phải nhắc riêng, xếp lên đầu.
  const missedRooms = (rooms ?? []).flatMap((room) => {
    const startMonth = tenancyStartByRoomId.get(room.id);
    if (startMonth === undefined) return [];
    const month = missedBillingMonth({
      billingDay: billingDayByRoomId.get(room.id) ?? 1,
      startMonth,
      hasInvoice: (m) => invoiceMonths.has(`${room.id}:${m}`),
    });
    return month ? [{ ...room, month }] : [];
  });
  const createCount = missedRooms.length + dueRooms.length;
  // Hóa đơn còn nợ khi phòng đã sang kỳ chốt mới (docs/BILLING.md § 7d).
  const overdueInvoices = unpaidInvoices
    .filter((inv) => isInvoiceOverdue(inv, billingDayByRoomId.get(inv.room_id) ?? 1))
    .sort((a, b) => a.month.localeCompare(b.month));
  const todoCount = createCount + (pendingFeeCount ?? 0) + overdueInvoices.length;

  // ── Chart: cửa sổ `CHART_MONTHS` tháng kết thúc ở tháng có hóa đơn mới nhất ──
  const chartInvoices = recentInvoices ?? [];
  const latestMonth = chartInvoices[0]?.month ?? billingMonthFor(1);
  const months = monthsEndingAt(latestMonth, CHART_MONTHS);
  const revenueByMonth = new Map<string, number>();
  const kwhByMonth = new Map<string, number>();
  for (const inv of chartInvoices) {
    revenueByMonth.set(inv.month, (revenueByMonth.get(inv.month) ?? 0) + inv.total_amount);
    // Hóa đơn quyết toán không có phần điện (docs/BILLING.md § 9).
    const kwh = (inv.breakdown as unknown as Partial<InvoiceBreakdown>).electricity?.consumedKwh ?? 0;
    kwhByMonth.set(inv.month, (kwhByMonth.get(inv.month) ?? 0) + kwh);
  }
  const latestInvoices = chartInvoices.filter((inv) => inv.month === latestMonth);
  const paidAmount = latestInvoices.filter((i) => i.status === "paid").reduce((sum, i) => sum + i.total_amount, 0);
  const totalAmount = latestInvoices.reduce((sum, i) => sum + i.total_amount, 0);
  const paidPct = totalAmount > 0 ? Math.round((paidAmount / totalAmount) * 100) : 0;

  const firstName = profileResult?.profile.full_name?.trim().split(/\s+/).pop();

  return (
    <div className="space-y-6">
      {/* Hero clay nhỏ (skill ui-design §2) — chào + số tiền còn phải thu là thông tin quan trọng nhất */}
      <section className="relative overflow-hidden rounded-3xl bg-brand-50 px-6 py-10 md:px-10">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-10 -top-12 h-28 w-28 bg-brand-100 opacity-70 md:h-48 md:w-48"
          style={{
            borderRadius: "40% 60% 70% 30% / 40% 50% 60% 50%",
            boxShadow: "6px 6px 12px rgba(84,107,65,.12), inset 2px 2px 6px rgba(255,255,255,.65)",
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-10 left-1/3 h-20 w-20 bg-brand-200 opacity-50 md:h-32 md:w-32"
          style={{
            borderRadius: "60% 40% 30% 70% / 60% 30% 70% 40%",
            boxShadow: "4px 4px 10px rgba(84,107,65,.10), inset 1px 1px 4px rgba(255,255,255,.6)",
          }}
        />
        <div className="relative z-10 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm font-medium uppercase tracking-widest text-brand-600">Tổng quan</p>
            <h1 className="mt-1 text-2xl font-bold text-neutral-900 md:text-3xl">
              Xin chào{firstName ? `, ${firstName}` : ""}
            </h1>
            <p className="mt-1 text-sm text-neutral-600">
              {todoCount > 0 ? `Có ${todoCount} việc cần làm hôm nay.` : "Không có việc gì cần xử lý."}
            </p>
          </div>

          {/* "Còn phải thu" — thẻ số quan trọng nhất (issue #8) */}
          <Link
            href="/room-invoices?month=all&status=unpaid"
            className={cn("block rounded-xl bg-white/70 px-5 py-4 transition-colors duration-150 ease-out hover:bg-white md:min-w-[260px]", FOCUS_RING)}
          >
            <p className="text-sm text-neutral-600">Còn phải thu</p>
            <p className="mt-1 text-2xl font-semibold text-brand-700 md:text-3xl">
              {unpaidTotal.toLocaleString("vi-VN")} đ
            </p>
            <p className="mt-1 text-sm text-neutral-600">
              {unpaidRoomCount > 0 ? `${unpaidRoomCount} phòng · ${unpaidInvoices.length} hóa đơn` : "Đã thu đủ"}
            </p>
          </Link>
        </div>
      </section>

      {/* ── Việc cần làm ── */}
      <Card as="section" id="viec-can-lam" className="scroll-mt-4">
        <CardHeader
          title="Việc cần làm"
          description="Kỳ hóa đơn tính theo ngày chốt riêng của từng phòng (đổi ở trang phòng, tab Cấu hình)."
        />
        {todoCount === 0 ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <div className="w-full max-w-[160px]">
              <NoRoomsIllustration />
            </div>
            <p className="text-sm text-neutral-600">Mọi phòng đã có hóa đơn kỳ này, không có phụ phí chờ duyệt hay hóa đơn quá hạn.</p>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            <TodoGroup
              title="Cần tạo hóa đơn"
              count={createCount}
              empty="Mọi phòng đã có hóa đơn kỳ hiện tại."
              footer={createCount > TODO_LIMIT && <MoreLink href="/closing">Chốt tháng cả {dueRooms.length} phòng →</MoreLink>}
            >
              {missedRooms.map((room) => (
                <TodoRow
                  key={`missed-${room.id}`}
                  title={room.name}
                  meta={`Kỳ ${formatMonthLabel(room.month)} · chưa lập hóa đơn`}
                  action={<Link href={`/rooms/${room.id}?tab=ky-nay`} className={LINK}>Mở phòng</Link>}
                />
              ))}
              {dueRooms.slice(0, Math.max(TODO_LIMIT - missedRooms.length, 0)).map((room) => (
                <TodoRow
                  key={room.id}
                  title={room.name}
                  meta={`Kỳ ${formatMonthLabel(room.month)} · chốt ngày ${room.billingDay}`}
                  action={<Link href="/closing" className={LINK}>Chốt tháng</Link>}
                />
              ))}
            </TodoGroup>

            <TodoGroup
              title="Phụ phí chờ duyệt"
              count={pendingFeeCount ?? 0}
              empty="Không có phụ phí chờ duyệt."
              footer={
                (pendingFeeCount ?? 0) > (pendingFees?.length ?? 0) && (
                  <MoreLink href="/extra-fees-review">Xem tất cả {pendingFeeCount} phụ phí →</MoreLink>
                )
              }
            >
              {(pendingFees ?? []).map((fee) => (
                <TodoRow
                  key={fee.id}
                  title={fee.fee_name}
                  meta={`${roomNameById.get(fee.room_id) ?? "Phòng"} · tháng ${formatMonthLabel(fee.month)}`}
                  action={<Link href="/extra-fees-review" className={LINK}>Duyệt</Link>}
                />
              ))}
            </TodoGroup>

            <TodoGroup
              title="Hóa đơn quá hạn"
              count={overdueInvoices.length}
              empty="Không có hóa đơn quá hạn."
              footer={
                overdueInvoices.length > TODO_LIMIT && (
                  <MoreLink href="/room-invoices?month=all&status=unpaid">Xem hóa đơn chưa thu →</MoreLink>
                )
              }
            >
              {overdueInvoices.slice(0, TODO_LIMIT).map((inv) => (
                <TodoRow
                  key={inv.id}
                  title={roomNameById.get(inv.room_id) ?? "Phòng đã xoá"}
                  meta={`Kỳ ${formatMonthLabel(inv.month)} · ${inv.total_amount.toLocaleString("vi-VN")} đ`}
                  action={<Link href={`/room-invoices/${inv.id}`} className={LINK}>Xem</Link>}
                />
              ))}
            </TodoGroup>
          </div>
        )}
      </Card>

      {/* Chart: doanh thu, điện tiêu thụ, tiến độ thu tiền */}
      <div className="grid gap-4 lg:grid-cols-3">
        <MiniBarChart
          data={{
            label: `Tổng tiền hóa đơn ${CHART_MONTHS} tháng gần nhất`,
            items: months.map((month) => ({
              month,
              value: revenueByMonth.has(month) ? Math.round((revenueByMonth.get(month) ?? 0) / 1000) : null,
            })),
            unit: "nghìn đ",
            barColor: "bg-brand-500",
          }}
        />
        <MiniBarChart
          data={{
            label: `Điện tiêu thụ toàn nhà ${CHART_MONTHS} tháng gần nhất`,
            items: months.map((month) => ({
              month,
              value: kwhByMonth.has(month) ? Math.round(kwhByMonth.get(month) ?? 0) : null,
            })),
            unit: "kWh",
            barColor: "bg-info-600",
          }}
        />
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs font-medium text-neutral-600">Tiến độ thu tiền · Tháng {formatMonthLabel(latestMonth)}</p>
          {latestInvoices.length === 0 ? (
            <p className="mt-4 text-sm text-neutral-500">Chưa có dữ liệu</p>
          ) : (
            <>
              <p className="mt-1 text-2xl font-bold text-neutral-900">{paidPct}%</p>
              <div
                role="progressbar"
                aria-valuenow={paidPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Tỉ lệ đã thu"
                className="mt-3 h-3 overflow-hidden rounded-full bg-warning-50"
              >
                <div className="h-full rounded-full bg-brand-500" style={{ width: `${paidPct}%` }} />
              </div>
              <p className="mt-2 text-xs text-neutral-600">
                Đã thu {paidAmount.toLocaleString("vi-VN")} đ / {totalAmount.toLocaleString("vi-VN")} đ ·{" "}
                {latestInvoices.filter((i) => i.status === "paid").length}/{latestInvoices.length} hóa đơn
              </p>
            </>
          )}
        </div>
      </div>

      {/* Đăng ký gửi xe của tenant — để admin sắp xếp chỗ trước */}
      <Card as="section">
        <CardHeader
          title="Xe sắp đi"
          description="Người thuê đăng ký trước biển số và giờ xe đi để bạn sắp chỗ."
          action={
            <Link href="/parking-requests" className={cn(LINK, "text-sm")}>
              {(parkingCount ?? 0) > (parkingRequests?.length ?? 0) ? `Xem tất cả ${parkingCount} →` : "Xem tất cả →"}
            </Link>
          }
        />

        {!parkingRequests || parkingRequests.length === 0 ? (
          <p className="text-sm text-neutral-500">Không có đăng ký nào sắp tới.</p>
        ) : (
          <ul className="space-y-2">
            {parkingRequests.map((req) => (
              <li
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm"
              >
                <div>
                  <p className="font-semibold text-neutral-900">
                    {req.plate_number}
                    <span className="ml-2 font-normal text-neutral-600">
                      {roomNameById.get(req.room_id) ?? "Phòng đã xoá"}
                    </span>
                  </p>
                  {req.note && <p className="mt-0.5 text-xs text-neutral-500">{req.note}</p>}
                </div>
                <span className="font-medium text-brand-700">{formatDateTimeLabel(req.scheduled_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function MoreLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={cn(LINK, "inline-flex min-h-10 items-center text-sm")}>
      {children}
    </Link>
  );
}

function TodoGroup({
  title,
  count,
  empty,
  footer,
  children,
}: {
  title: string;
  count: number;
  empty: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
        {title}
        <span
          className={cn(
            "rounded-full px-2 text-xs font-semibold leading-5",
            count > 0 ? "bg-warning-50 text-warning-600" : "bg-neutral-100 text-neutral-600"
          )}
        >
          {count}
        </span>
      </h3>
      {count === 0 ? <p className="text-sm text-neutral-500">{empty}</p> : <ul className="space-y-2">{children}</ul>}
      {footer}
    </div>
  );
}

function TodoRow({ title, meta, action }: { title: string; meta: string; action: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm">
      <div className="min-w-0">
        <p className="truncate font-semibold text-neutral-900">{title}</p>
        <p className="mt-0.5 text-xs text-neutral-500">{meta}</p>
      </div>
      <div className="shrink-0">{action}</div>
    </li>
  );
}
