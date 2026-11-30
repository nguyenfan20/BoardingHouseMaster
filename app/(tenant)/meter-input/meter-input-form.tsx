"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatMonthLabel } from "@/lib/utils";
import { validateMeterReading } from "@/lib/billing/meter-reading";
import type { Database, WaterCalcType } from "@/types/database";
import { submitTenantReadings, type TenantReadingsInput } from "./actions";

type MeterReading = Database["public"]["Tables"]["meter_readings"]["Row"];
type WaterReading = Database["public"]["Tables"]["water_readings"]["Row"];
type FieldKey = "single" | "indoor" | "outdoor" | "water";

// ─── helpers ─────────────────────────────────────────────────────────────────

/** Collect all unique months that appear across meter + water readings, newest first */
function collectHistoryMonths(
  meterHistory: MeterReading[],
  waterHistory: WaterReading[]
): string[] {
  const months = new Set([
    ...meterHistory.map((r) => r.month),
    ...waterHistory.map((r) => r.month),
  ]);
  return [...months].sort((a, b) => b.localeCompare(a));
}

function toText(n: number | undefined | null) {
  return n === undefined || n === null ? "" : String(n);
}

// ─── một cặp ô chỉ số cũ/mới ─────────────────────────────────────────────────

interface FieldState {
  oldText: string;
  newText: string;
}

function ReadingField({
  id,
  label,
  unit,
  state,
  oldLocked,
  onChange,
}: {
  id: FieldKey;
  label: string;
  unit: string;
  state: FieldState;
  /** Chỉ số cũ lấy từ kỳ trước → khoá, tenant không sửa. */
  oldLocked: boolean;
  onChange: (next: FieldState) => void;
}) {
  const oldValue = Number(state.oldText);
  const newValue = Number(state.newText);
  const bothFilled = state.oldText !== "" && state.newText !== "";
  const error = bothFilled ? validateMeterReading(oldValue, newValue) : null;

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-neutral-900">{label}</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          id={`${id}Old`}
          label="Chỉ số cũ"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          value={state.oldText}
          readOnly={oldLocked}
          onChange={(e) => onChange({ ...state, oldText: e.target.value })}
          required
        />
        <Input
          id={`${id}New`}
          label="Chỉ số mới"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          value={state.newText}
          onChange={(e) => onChange({ ...state, newText: e.target.value })}
          error={error ?? undefined}
          required
        />
      </div>
      {oldLocked && (
        <p className="text-xs text-neutral-500">Chỉ số cũ lấy từ chỉ số mới của kỳ trước.</p>
      )}
      {bothFilled && !error && (
        <p className="text-sm text-neutral-600">
          Tiêu thụ:{" "}
          <span className="font-semibold text-neutral-900">
            {(newValue - oldValue).toLocaleString("vi-VN")} {unit}
          </span>
        </p>
      )}
    </fieldset>
  );
}

// ─── component ───────────────────────────────────────────────────────────────

export function MeterInputForm({
  month,
  hasDualMeter,
  waterCalcType,
  currentMeterReadings,
  currentWaterReading,
  isCurrentMonthComplete,
  lockReason,
  previousIndexes,
  meterHistory,
  waterHistory,
}: {
  month: string;
  hasDualMeter: boolean;
  waterCalcType: WaterCalcType;
  currentMeterReadings: MeterReading[];
  currentWaterReading: WaterReading | null;
  isCurrentMonthComplete: boolean;
  /** "invoiced": kỳ đã có hóa đơn; "admin": quản lý đã nhập — đều không cho tenant sửa. */
  lockReason: "invoiced" | "admin" | null;
  previousIndexes: Record<FieldKey, number | undefined>;
  meterHistory: MeterReading[];
  waterHistory: WaterReading[];
}) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const current: Record<FieldKey, { old_index: number; new_index: number } | null | undefined> = {
    single: currentMeterReadings.find((m) => m.meter_type === "single"),
    indoor: currentMeterReadings.find((m) => m.meter_type === "indoor"),
    outdoor: currentMeterReadings.find((m) => m.meter_type === "outdoor"),
    water: currentWaterReading,
  };

  const fieldKeys: FieldKey[] = [
    ...(hasDualMeter ? (["indoor", "outdoor"] as const) : (["single"] as const)),
    ...(waterCalcType === "per_m3" ? (["water"] as const) : []),
  ];

  const [fields, setFields] = useState<Record<FieldKey, FieldState>>(() => {
    const init = {} as Record<FieldKey, FieldState>;
    for (const key of ["single", "indoor", "outdoor", "water"] as const) {
      init[key] = {
        oldText: toText(previousIndexes[key] ?? current[key]?.old_index),
        newText: toText(current[key]?.new_index),
      };
    }
    return init;
  });

  const hasInvalidField = fieldKeys.some((key) => {
    const f = fields[key];
    return f.oldText !== "" && f.newText !== "" && validateMeterReading(Number(f.oldText), Number(f.newText)) !== null;
  });

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSavedMessage(null);

    const input: TenantReadingsInput = {};
    for (const key of fieldKeys) {
      input[key] = { oldIndex: Number(fields[key].oldText), newIndex: Number(fields[key].newText) };
    }

    setIsPending(true);
    try {
      const result = await submitTenantReadings(input);
      if (!result.success) return setError(result.error ?? "Có lỗi xảy ra.");
      setSavedMessage("Đã lưu chỉ số. Bạn vẫn sửa được cho tới khi quản lý tạo hóa đơn kỳ này.");
      router.refresh();
    } finally {
      setIsPending(false);
    }
  }

  // ── history months (exclude current month — it's shown in the form section) ──
  const historyMonths = collectHistoryMonths(meterHistory, waterHistory).filter(
    (m) => m !== month
  );

  const labels: Record<FieldKey, { label: string; unit: string }> = {
    single: { label: "Chỉ số điện", unit: "kWh" },
    indoor: { label: "Điện — đồng hồ trong", unit: "kWh" },
    outdoor: { label: "Điện — đồng hồ ngoài", unit: "kWh" },
    water: { label: "Chỉ số nước", unit: "m³" },
  };

  return (
    <div className="space-y-8">

      {/* ── Input section ──────────────────────────────────────────────────── */}
      {lockReason ? (
        <div className="flex items-center gap-3 rounded-xl bg-brand-50 px-4 py-3 ring-1 ring-brand-200">
          <span className="text-lg" aria-hidden>✅</span>
          <div>
            <p className="text-sm font-semibold text-brand-700">
              {lockReason === "invoiced"
                ? `Kỳ ${formatMonthLabel(month)} đã có hóa đơn`
                : `Quản lý đã nhập chỉ số kỳ ${formatMonthLabel(month)}`}
            </p>
            <p className="text-xs text-brand-600">
              Chỉ số kỳ này không sửa được nữa. Nếu có sai sót, vui lòng liên hệ quản lý.
            </p>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {isCurrentMonthComplete && !savedMessage && (
            <p className="rounded-lg bg-neutral-100 px-3 py-2 text-sm text-neutral-600">
              Bạn đã nhập chỉ số kỳ {formatMonthLabel(month)}. Có thể sửa cho tới khi quản lý tạo hóa đơn.
            </p>
          )}

          {fieldKeys.map((key) => (
            <ReadingField
              key={key}
              id={key}
              label={labels[key].label}
              unit={labels[key].unit}
              state={fields[key]}
              oldLocked={previousIndexes[key] !== undefined}
              onChange={(next) => {
                setSavedMessage(null);
                setFields((prev) => ({ ...prev, [key]: next }));
              }}
            />
          ))}

          {error && <p className="text-sm text-error-600">{error}</p>}
          {savedMessage && <p className="text-sm text-brand-700">{savedMessage}</p>}

          <Button type="submit" isLoading={isPending} disabled={hasInvalidField} className="w-full sm:w-auto">
            {isCurrentMonthComplete ? "Cập nhật chỉ số" : "Lưu chỉ số"}
          </Button>
        </form>
      )}

      {/* ── History section ─────────────────────────────────────────────────── */}
      {historyMonths.length > 0 && (
        <div>
          <h3 className="mb-3 text-sm font-semibold text-neutral-900">
            Lịch sử nhập chỉ số
          </h3>
          <div className="overflow-x-auto rounded-xl border border-neutral-200">
            <table className="w-full min-w-[320px] text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-left text-xs font-medium text-neutral-600">
                  <th className="whitespace-nowrap px-4 py-2.5">Tháng</th>
                  {hasDualMeter ? (
                    <>
                      <th className="whitespace-nowrap px-4 py-2.5">Điện trong</th>
                      <th className="whitespace-nowrap px-4 py-2.5">Điện ngoài</th>
                    </>
                  ) : (
                    <th className="whitespace-nowrap px-4 py-2.5">Điện (cũ → mới)</th>
                  )}
                  {waterCalcType === "per_m3" && (
                    <th className="whitespace-nowrap px-4 py-2.5">Nước (m³)</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {historyMonths.map((m) => {
                  const sRow = meterHistory.find((r) => r.month === m && r.meter_type === "single");
                  const inRow = meterHistory.find((r) => r.month === m && r.meter_type === "indoor");
                  const outRow = meterHistory.find((r) => r.month === m && r.meter_type === "outdoor");
                  const wRow = waterHistory.find((r) => r.month === m);

                  return (
                    <tr key={m} className="bg-white">
                      <td className="px-4 py-3 font-medium text-neutral-900">
                        {formatMonthLabel(m)}
                      </td>
                      {hasDualMeter ? (
                        <>
                          <td className="px-4 py-3 text-neutral-600">
                            {inRow ? `${inRow.old_index} → ${inRow.new_index}` : "—"}
                          </td>
                          <td className="px-4 py-3 text-neutral-600">
                            {outRow ? `${outRow.old_index} → ${outRow.new_index}` : "—"}
                          </td>
                        </>
                      ) : (
                        <td className="px-4 py-3 text-neutral-600">
                          {sRow ? `${sRow.old_index} → ${sRow.new_index}` : "—"}
                        </td>
                      )}
                      {waterCalcType === "per_m3" && (
                        <td className="px-4 py-3 text-neutral-600">
                          {wRow ? `${wRow.old_index} → ${wRow.new_index}` : "—"}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
