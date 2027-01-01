import { getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatMonthLabel } from "@/lib/utils";
import { billingMonthFor } from "@/lib/billing/billing-cycle";
import { getPreviousNewIndexes } from "@/lib/people";
import { getActiveTenancy } from "@/lib/tenancies";
import type { WaterCalcType } from "@/types";
import { MeterInputForm } from "./meter-input-form";

export const dynamic = "force-dynamic";

export default async function TenantMeterInputPage() {
  const result = await getCurrentProfile();
  const roomId = result?.profile.room_id;

  if (!roomId) {
    return <p className="text-sm text-neutral-600">Tài khoản chưa được gán phòng.</p>;
  }

  const supabase = await createClient();
  const { data: config } = await supabase
    .from("billing_config")
    .select("allow_tenant_meter_input, has_dual_meter, water_calc_type, billing_day")
    .eq("room_id", roomId)
    .single();

  if (!config?.allow_tenant_meter_input) {
    return (
      <div className="rounded-xl border border-dashed border-neutral-200 p-6 text-center text-sm text-neutral-600">
        Phòng của bạn chưa được quản lý cho phép tự nhập chỉ số điện/nước. Vui lòng liên hệ quản lý nếu cần cập nhật.
      </div>
    );
  }

  // Kỳ đang chốt của phòng — cùng hàm admin dùng để nhập chỉ số/tạo hóa đơn (issue #4).
  const month = billingMonthFor(config.billing_day);

  // Người mới vào chưa tới kỳ đầu của lượt thuê → kỳ hiện tại còn là của người thuê trước.
  const tenancy = await getActiveTenancy(supabase, roomId);
  if (tenancy && month < tenancy.start_month) {
    return (
      <div className="rounded-xl border border-dashed border-neutral-200 p-6 text-center text-sm text-neutral-600">
        Kỳ hóa đơn đầu tiên của bạn là {formatMonthLabel(tenancy.start_month)}. Tới ngày chốt kỳ đó bạn sẽ nhập chỉ số ở đây.
      </div>
    );
  }

  // Fetch full history (last 12 months) for both tables in parallel
  const [{ data: allMeterReadings }, { data: allWaterReadings }, { data: invoice }] = await Promise.all([
    supabase
      .from("meter_readings")
      .select("*")
      .eq("room_id", roomId)
      .order("month", { ascending: false })
      .limit(36), // dual meter = 2 rows/month → 36 covers 12 months
    config.water_calc_type === "per_m3"
      ? supabase
          .from("water_readings")
          .select("*")
          .eq("room_id", roomId)
          .order("month", { ascending: false })
          .limit(12)
      : Promise.resolve({ data: [] as never[] }),
    supabase.from("invoices").select("id").eq("room_id", roomId).eq("month", month).eq("kind", "monthly").maybeSingle(),
  ]);

  const meterReadings = allMeterReadings ?? [];
  const waterReadings = allWaterReadings ?? [];

  // Current month slice — passed to form inputs as default values
  const currentMeterReadings = meterReadings.filter((r) => r.month === month);
  const currentWaterReading = waterReadings.find((r) => r.month === month) ?? null;

  // Đã nhập đủ chưa (để đổi nhãn nút "Lưu" → "Cập nhật")
  const hasElectricity = config.has_dual_meter
    ? currentMeterReadings.some((r) => r.meter_type === "indoor") &&
      currentMeterReadings.some((r) => r.meter_type === "outdoor")
    : currentMeterReadings.some((r) => r.meter_type === "single");
  const hasWater =
    config.water_calc_type !== "per_m3" || currentWaterReading !== null;
  const isCurrentMonthComplete = hasElectricity && hasWater;

  // Khoá form khi kỳ đã có hóa đơn, hoặc admin đã nhập chỉ số kỳ này (RLS cũng chặn — migration 0008).
  const lockReason: "invoiced" | "admin" | null = invoice
    ? "invoiced"
    : currentMeterReadings.some((r) => r.recorded_by === "admin")
      ? "admin"
      : null;

  // Chỉ số cũ = chỉ số mới kỳ trước; undefined → chưa có kỳ trước, tenant tự nhập.
  // Kỳ trước có thể thuộc người thuê trước (RLS không cho đọc) → lấy con số bằng service role.
  const previousIndexes = await getPreviousNewIndexes(roomId, month);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-neutral-900">Nhập chỉ số</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Chỉ số cho kỳ {formatMonthLabel(month)}
        </p>
      </div>
      <div className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-6">
        <MeterInputForm
          month={month}
          hasDualMeter={config.has_dual_meter}
          waterCalcType={config.water_calc_type as WaterCalcType}
          currentMeterReadings={currentMeterReadings}
          currentWaterReading={currentWaterReading}
          isCurrentMonthComplete={isCurrentMonthComplete}
          lockReason={lockReason}
          previousIndexes={previousIndexes}
          meterHistory={meterReadings}
          waterHistory={waterReadings}
        />
      </div>
    </div>
  );
}
