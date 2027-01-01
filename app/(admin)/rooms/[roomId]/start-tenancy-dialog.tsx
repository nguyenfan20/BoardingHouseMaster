"use client";

// "Nhận phòng": mở lượt thuê mới — ngày vào, cọc 1/2 tháng tiền phòng, kỳ hóa đơn đầu (docs/SCHEMA.md #14).
import { useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { depositFor, firstMonthForMoveIn } from "@/lib/billing/settlement";
import { cn, formatMonthLabel } from "@/lib/utils";

import { startTenancy } from "./tenancy-actions";

const localDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export function StartTenancyDialog({
  roomId,
  roomName,
  basePrice,
  billingDay,
  lastEndMonth,
  today,
}: {
  roomId: string;
  roomName: string;
  basePrice: number;
  billingDay: number;
  lastEndMonth: string | null;
  /** "YYYY-MM-DD" theo giờ VN (server tính). */
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const [moveInDate, setMoveInDate] = useState(today);
  const [depositMonths, setDepositMonths] = useState<1 | 2>(1);
  const [startMonthOverride, setStartMonthOverride] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();

  const suggestedStart = useMemo(
    () => (/^\d{4}-\d{2}-\d{2}$/.test(moveInDate) ? firstMonthForMoveIn(billingDay, localDate(moveInDate), lastEndMonth) : null),
    [moveInDate, billingDay, lastEndMonth]
  );
  const startMonth = startMonthOverride ?? suggestedStart?.slice(0, 7) ?? "";

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await startTenancy(roomId, {
        moveInDate,
        depositMonths,
        startMonth: startMonthOverride ?? undefined,
      });
      if (!result.success) return setError(result.error ?? "Có lỗi xảy ra.");
      setOpen(false);
      toast({ message: `Đã nhận phòng ${roomName}. Tạo link đăng ký cho người thuê ở tab Người thuê.` });
    });
  }

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        Nhận phòng
      </Button>
      <Dialog
        open={open}
        title={`Nhận phòng ${roomName}`}
        description="Mở lượt thuê mới. Người thuê đăng ký bằng link mời sẽ thuộc lượt thuê này và chỉ xem được hóa đơn từ kỳ đầu trở đi."
        onClose={() => setOpen(false)}
        busy={isPending}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={isPending}>
              Huỷ
            </Button>
            <Button type="button" onClick={submit} isLoading={isPending}>
              Nhận phòng
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            id="moveInDate"
            label="Ngày vào ở"
            type="date"
            value={moveInDate}
            onChange={(e) => {
              setMoveInDate(e.target.value);
              setStartMonthOverride(null);
            }}
          />

          <fieldset>
            <legend className="text-sm font-medium text-neutral-900">Tiền cọc</legend>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {([1, 2] as const).map((m) => (
                <label
                  key={m}
                  className={cn(
                    "flex min-h-10 cursor-pointer flex-col rounded-xl border px-3 py-2 text-sm transition-colors duration-150 ease-out has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500",
                    depositMonths === m ? "border-brand-600 bg-brand-50" : "border-neutral-200 hover:bg-neutral-50"
                  )}
                >
                  <input
                    type="radio"
                    name="depositMonths"
                    value={m}
                    checked={depositMonths === m}
                    onChange={() => setDepositMonths(m)}
                    className="sr-only"
                  />
                  <span className="font-medium text-neutral-900">{m} tháng</span>
                  <span className="tabular-nums text-neutral-600">{depositFor(basePrice, m).toLocaleString("vi-VN")} đ</span>
                </label>
              ))}
            </div>
          </fieldset>

          <Input
            id="startMonth"
            label="Kỳ hóa đơn đầu tiên"
            type="month"
            value={startMonth}
            onChange={(e) => setStartMonthOverride(e.target.value || null)}
            hint={
              lastEndMonth
                ? `Gợi ý theo ngày vào và ngày chốt ${billingDay}; phải sau kỳ hóa đơn cuối của người trước (${formatMonthLabel(lastEndMonth)}).`
                : `Gợi ý theo ngày vào ở và ngày chốt ${billingDay} hằng tháng.`
            }
          />
          {error && <p className="text-sm text-error-600">{error}</p>}
        </div>
      </Dialog>
    </>
  );
}

