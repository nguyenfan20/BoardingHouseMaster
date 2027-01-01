import { createClient } from "@/lib/supabase/server";
import { billingMonthFor, vietnamToday } from "@/lib/billing/billing-cycle";
import { handoverRows, previousNewIndex } from "@/lib/billing/meter-reading";
import { selectEligibleExtraFees, toExtraFeeItems } from "@/lib/billing/build-invoice-input";
import { carryOutOf, creditsLockedMonths, rowsOfTenancy } from "@/lib/billing/credits";
import { EmptyState } from "@/components/ui/empty-state";
import { NoRoomsIllustration } from "@/components/illustrations";
import { PageHeader } from "@/components/ui/page-header";
import { ClosingBoard } from "./closing-board";
import type { ClosingRow, MeterKey, SavedReading } from "./types";

export const dynamic = "force-dynamic";

/** "YYYY-MM-01" lùi `n` tháng. */
function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 - n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

export default async function ClosingPage() {
  const supabase = await createClient();
  const today = vietnamToday();
  const thisMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`;
  // Kỳ sớm nhất có thể là tháng trước; thêm 12 tháng để luôn tìm được "chỉ số mới kỳ trước".
  const since = shiftMonth(thisMonth, 14);

  const [
    { data: rooms },
    { data: configs },
    { data: meterReadings },
    { data: waterReadings },
    { data: invoices },
    { data: approvedFees },
    { data: tenancies },
    { data: credits },
  ] = await Promise.all([
    supabase
      .from("rooms")
      .select("id, name, base_price, num_occupants")
      .eq("is_active", true)
      .order("created_at", { ascending: true }),
    supabase.from("billing_config").select("*"),
    supabase.from("meter_readings").select("room_id, month, meter_type, old_index, new_index").gte("month", since),
    supabase.from("water_readings").select("room_id, month, old_index, new_index").gte("month", since),
    // breakdown để đọc credits.carryOut (phần trừ chuyển kỳ sau, docs/BILLING.md § 5b).
    supabase.from("invoices").select("id, room_id, month, status, kind, total_amount, tenancy_id, breakdown"),
    supabase
      .from("extra_fees")
      .select("id, room_id, fee_name, amount, note, status, month, invoice_id, tenancy_id")
      .eq("status", "approved"),
    // Chỉ chốt phòng đang có lượt thuê (docs/SCHEMA.md Quyết định #14); lượt cũ để lấy chỉ số lúc trả phòng.
    supabase.from("tenancies").select("id, room_id, start_month, end_month, move_out_readings"),
    supabase.from("invoice_credits").select("id, room_id, month, name, amount, tenancy_id").gte("month", since).order("created_at"),
  ]);
  const tenancyByRoom = new Map((tenancies ?? []).filter((t) => !t.end_month).map((t) => [t.room_id, t]));

  const configByRoom = new Map((configs ?? []).map((c) => [c.room_id, c]));

  const rows: ClosingRow[] = (rooms ?? []).flatMap((room) => {
    const config = configByRoom.get(room.id);
    const tenancy = tenancyByRoom.get(room.id);
    if (!config || !tenancy) return [];
    const month = billingMonthFor(config.billing_day);
    // Người mới vào chưa tới kỳ đầu → chưa có gì để chốt.
    if (month < tenancy.start_month) return [];
    const prevMonth = shiftMonth(month, 1);
    const roomMeters = (meterReadings ?? []).filter((r) => r.room_id === room.id);
    const pastTenancies = (tenancies ?? []).filter((t) => t.room_id === room.id);
    const roomWater = (waterReadings ?? []).filter((r) => r.room_id === room.id);

    const meters: MeterKey[] = [
      ...(config.has_dual_meter ? (["indoor", "outdoor"] as const) : (["single"] as const)),
      ...(config.water_calc_type === "per_m3" ? (["water"] as const) : []),
    ];

    const rowsOf = (key: MeterKey) => (key === "water" ? roomWater : roomMeters.filter((r) => r.meter_type === key));
    const saved: Partial<Record<MeterKey, SavedReading>> = {};
    const previousNew: Partial<Record<MeterKey, number>> = {};
    for (const key of meters) {
      const current = rowsOf(key).find((r) => r.month === month);
      if (current) saved[key] = { oldIndex: current.old_index, newIndex: current.new_index };
      const prev = previousNewIndex([...rowsOf(key), ...handoverRows(pastTenancies, key)], month);
      if (prev !== undefined) previousNew[key] = prev;
    }

    // kWh kỳ trước (tổng các đồng hồ điện) — mốc cảnh báo tăng > 50%.
    const prevElectric = roomMeters.filter((r) => r.month === prevMonth);
    const electricKeys = meters.filter((k) => k !== "water");
    const previousKwh =
      prevElectric.length === electricKeys.length && prevElectric.length > 0
        ? prevElectric.reduce((sum, r) => sum + (r.new_index - r.old_index), 0)
        : null;

    const roomInvoices = (invoices ?? []).filter((inv) => inv.room_id === room.id);
    const invoice = roomInvoices.find((inv) => inv.kind === "monthly" && inv.month === month);
    // Phần trừ chuyển từ hóa đơn kỳ trước gần nhất CÙNG lượt thuê.
    const previousInvoice = roomInvoices
      .filter((inv) => inv.tenancy_id === tenancy.id && inv.month < month)
      .sort((a, b) => b.month.localeCompare(a.month))[0];
    const fees = selectEligibleExtraFees(
      rowsOfTenancy(approvedFees ?? [], tenancy.id).filter((f) => f.room_id === room.id && f.month <= month),
      roomInvoices,
      month
    );

    const tenancyCredits = rowsOfTenancy((credits ?? []).filter((c) => c.room_id === room.id), tenancy.id)
      .filter((c) => c.month >= tenancy.start_month)
      .map((c) => ({ id: c.id, month: c.month, name: c.name, amount: Number(c.amount) }));

    return [
      {
        roomId: room.id,
        roomName: room.name,
        month,
        billingDay: config.billing_day,
        room: { base_price: room.base_price, num_occupants: room.num_occupants },
        config: {
          electricity_rate: config.electricity_rate,
          electricity_tax_percent: config.electricity_tax_percent,
          has_dual_meter: config.has_dual_meter,
          dual_meter_surcharge_percent: config.dual_meter_surcharge_percent,
          water_calc_type: config.water_calc_type,
          water_rate: config.water_rate,
          other_fees: config.other_fees,
        },
        meters,
        saved,
        previousNew,
        previousKwh,
        extraFees: toExtraFeeItems(fees, month),
        credits: tenancyCredits.filter((c) => c.month === month),
        allCredits: tenancyCredits,
        startMonth: tenancy.start_month,
        carryIn: carryOutOf(previousInvoice?.breakdown ?? null),
        creditsLockedMonths: creditsLockedMonths(roomInvoices),
        invoice: invoice
          ? { id: invoice.id, status: invoice.status as "paid" | "unpaid", totalAmount: invoice.total_amount }
          : null,
      },
    ];
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Chốt tháng"
        description={`Nhập chỉ số và tạo hóa đơn cho mọi phòng đang cho thuê. Kỳ của mỗi phòng tính theo ngày chốt riêng.${
          (rooms?.length ?? 0) > rows.length ? ` ${(rooms?.length ?? 0) - rows.length} phòng trống/chưa tới kỳ đầu không hiện ở đây.` : ""
        }`}
      />
      {rows.length === 0 ? (
        <EmptyState
          illustration={<NoRoomsIllustration />}
          title="Chưa có phòng nào"
          description="Thêm phòng và cấu hình tính tiền trước, rồi quay lại đây để chốt chỉ số hằng tháng."
        />
      ) : (
        <ClosingBoard rows={rows} />
      )}
    </div>
  );
}
