"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { MoneyInput } from "@/components/ui/money-input";
import { Select } from "@/components/ui/select";
import { FOCUS_RING } from "@/components/ui/styles";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { Database, WaterCalcType } from "@/types/database";
import { updateBillingConfig } from "./actions";

type BillingConfig = Database["public"]["Tables"]["billing_config"]["Row"];

interface OtherFeeRow {
  id: string;
  name: string;
  amount: number;
}

const WATER_CALC_OPTIONS: { value: WaterCalcType; label: string }[] = [
  { value: "per_person", label: "Theo đầu người" },
  { value: "fixed", label: "Cố định" },
  { value: "per_m3", label: "Theo khối (m³)" },
];

const QUICK_FEE_SUGGESTIONS = [
  { name: "Tiền rác", amount: 30000 },
  { name: "Wifi / Internet", amount: 50000 },
  { name: "Phí dịch vụ chung", amount: 50000 },
  { name: "Phí gửi xe", amount: 100000 },
];

export function BillingConfigForm({ roomId, config }: { roomId: string; config: BillingConfig }) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const [hasDualMeter, setHasDualMeter] = useState(config.has_dual_meter);

  const initialOtherFees: OtherFeeRow[] = Array.isArray(config.other_fees)
    ? (config.other_fees as { name?: string; amount?: number }[]).map((f, i) => ({
        id: `fee-${i}-${Date.now()}`,
        name: f.name ?? "",
        amount: Number(f.amount) || 0,
      }))
    : [];

  const [otherFees, setOtherFees] = useState<OtherFeeRow[]>(initialOtherFees);

  function addFeeRow(name = "", amount = 0) {
    setOtherFees((prev) => [...prev, { id: `fee-${Date.now()}-${Math.random()}`, name, amount }]);
  }

  function removeFeeRow(id: string) {
    setOtherFees((prev) => prev.filter((f) => f.id !== id));
  }

  function updateFeeRow(id: string, patch: Partial<Omit<OtherFeeRow, "id">>) {
    setOtherFees((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }

  const totalOtherFees = otherFees.reduce((sum, f) => sum + (Number(f.amount) || 0), 0);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);

    setIsPending(true);
    try {
      const result = await updateBillingConfig(roomId, {
        electricityRate: Number(fd.get("electricityRate")),
        electricityTaxPercent: Number(fd.get("electricityTaxPercent")),
        hasDualMeter,
        dualMeterSurchargePercent: Number(fd.get("dualMeterSurchargePercent")),
        waterCalcType: fd.get("waterCalcType") as WaterCalcType,
        waterRate: Number(fd.get("waterRate")),
        allowTenantMeterInput: fd.get("allowTenantMeterInput") === "on",
        billingDay: Number(fd.get("billingDay")),
        otherFees: otherFees.map(({ name, amount }) => ({ name, amount })),
      });
      if (!result.success) {
        setError(result.error ?? "Có lỗi xảy ra.");
        return;
      }
      toast({ message: "Đã lưu cấu hình tính tiền." });
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
      {/* ── Tiền điện ────────────────────────────────────── */}
      <Card as="section" className="space-y-4">
        <CardHeader title="Tiền điện" className="mb-0" />
        <MoneyInput
          id="electricityRate"
          name="electricityRate"
          label="Đơn giá điện"
          suffix="đ/kWh"
          defaultValue={config.electricity_rate}
          required
        />
        <Input
          id="electricityTaxPercent"
          name="electricityTaxPercent"
          label="Thuế điện (%)"
          type="number"
          min={0}
          step="0.1"
          defaultValue={config.electricity_tax_percent}
        />

        <Checkbox
          id="hasDualMeter"
          label="Có 2 đồng hồ điện (trong/ngoài)"
          checked={hasDualMeter}
          onChange={(e) => setHasDualMeter(e.target.checked)}
        />

        {hasDualMeter && (
          <Input
            id="dualMeterSurchargePercent"
            name="dualMeterSurchargePercent"
            label="Phụ thu 2 đồng hồ (%)"
            hint="Chỉ dùng cho mặt bằng, để 0 nếu không áp dụng."
            type="number"
            min={0}
            step="0.1"
            defaultValue={config.dual_meter_surcharge_percent}
          />
        )}
      </Card>

      {/* ── Tiền nước ────────────────────────────────────── */}
      <Card as="section" className="space-y-4">
        <CardHeader title="Tiền nước" className="mb-0" />
        <Select
          id="waterCalcType"
          name="waterCalcType"
          label="Cách tính tiền nước"
          options={WATER_CALC_OPTIONS}
          defaultValue={config.water_calc_type}
        />
        <MoneyInput id="waterRate" name="waterRate" label="Đơn giá nước" defaultValue={config.water_rate} required />
      </Card>

      </div>

      {/* ── Chi phí khác (cố định hàng tháng) ─────────────── */}
      <Card as="section" className="space-y-4">
        <CardHeader
          className="mb-0"
          title="Chi phí khác (cố định hàng tháng)"
          description="Các khoản phí cố định sẽ được tự động cộng vào hóa đơn mỗi tháng (rác, wifi, dịch vụ,...)."
          action={
            <span className="text-sm font-semibold text-brand-700">
              Tổng: {totalOtherFees.toLocaleString("vi-VN")} đ/tháng
            </span>
          }
        />

        {/* Gợi ý nhanh */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-neutral-500">Gợi ý thêm nhanh:</span>
          {QUICK_FEE_SUGGESTIONS.map((sug) => {
            const alreadyAdded = otherFees.some((f) => f.name.toLowerCase() === sug.name.toLowerCase());
            return (
              <button
                key={sug.name}
                type="button"
                onClick={() => addFeeRow(sug.name, sug.amount)}
                disabled={alreadyAdded}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs transition-colors duration-150 ease-out",
                  FOCUS_RING,
                  alreadyAdded
                    ? "cursor-not-allowed border-neutral-200 bg-neutral-100 text-neutral-400"
                    : "border-brand-200 bg-brand-50 text-brand-700 hover:border-brand-300 hover:bg-brand-100"
                )}
              >
                + {sug.name} ({sug.amount.toLocaleString("vi-VN")} đ)
              </button>
            );
          })}
        </div>

        {/* Danh sách các chi phí khác */}
        {otherFees.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50 p-4 text-center">
            <p className="text-xs text-neutral-500">Chưa có chi phí khác nào cho phòng này.</p>
            <Button type="button" variant="secondary" onClick={() => addFeeRow()} className="mt-2 text-xs">
              + Thêm chi phí mới
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            {otherFees.map((fee, idx) => (
              <div key={fee.id} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <Input
                    aria-label={`Tên chi phí ${idx + 1}`}
                    placeholder="Tên chi phí (VD: Tiền rác)"
                    value={fee.name}
                    onChange={(e) => updateFeeRow(fee.id, { name: e.target.value })}
                    required
                  />
                </div>
                <div className="w-32 sm:w-44">
                  <MoneyInput
                    aria-label={`Số tiền chi phí ${idx + 1}`}
                    placeholder="0"
                    value={fee.amount}
                    onValueChange={(v) => updateFeeRow(fee.id, { amount: v ?? 0 })}
                    required
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeFeeRow(fee.id)}
                  aria-label={`Xóa chi phí ${fee.name || idx + 1}`}
                  title="Xóa dòng này"
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-neutral-200 text-neutral-500 transition-colors duration-150 ease-out hover:border-error-200 hover:bg-error-50 hover:text-error-600",
                    FOCUS_RING
                  )}
                >
                  <svg aria-hidden className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            ))}
            <div className="pt-1">
              <Button type="button" variant="secondary" onClick={() => addFeeRow()} className="text-xs">
                + Thêm dòng chi phí
              </Button>
            </div>
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
      {/* ── Ngày chốt tiền ────────────────────────────────── */}
      <Card as="section" className="space-y-4">
        <CardHeader
          className="mb-0"
          title="Ngày chốt tiền / lập hóa đơn"
          description="Ngày trong tháng mà phòng này được chốt chỉ số và lập hóa đơn (1–31). Trước ngày này, hóa đơn mặc định vẫn là kỳ của tháng trước; từ ngày này trở đi, Tổng quan sẽ nhắc tạo hóa đơn cho phòng."
        />
        <Input
          id="billingDay"
          name="billingDay"
          label="Ngày chốt hằng tháng"
          type="number"
          min={1}
          max={31}
          step={1}
          defaultValue={config.billing_day}
          required
          className="sm:w-40"
        />
      </Card>

      {/* ── Cấu hình khác ─────────────────────────────────── */}
      <Card as="section">
        <Checkbox
          id="allowTenantMeterInput"
          name="allowTenantMeterInput"
          defaultChecked={config.allow_tenant_meter_input}
          label="Cho phép người thuê tự nhập chỉ số điện/nước"
          description="Tắt thì người thuê không thấy trang nhập chỉ số; bạn vẫn nhập được ở mục “Chỉ số điện / nước” trong trang chi tiết phòng."
        />
      </Card>

      </div>

      {error && <p className="text-sm text-error-600">{error}</p>}

      <Button type="submit" isLoading={isPending} className="w-full sm:w-auto">
        Lưu cấu hình
      </Button>
    </form>
  );
}
