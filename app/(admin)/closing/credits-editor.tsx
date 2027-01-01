"use client";

// Nhập "khoản trừ cho tenant" (admin thiếu tenant) cho một phòng + kỳ — docs/BILLING.md § 5b.
// Admin chọn tháng được trừ (mặc định kỳ đang chốt, hoặc kỳ kế tiếp nếu kỳ đó đã thu tiền).
// Dùng ở màn Chốt tháng (mỗi dòng phòng) và tab Kỳ này của trang phòng.
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { useToast } from "@/components/ui/toast";
import { FOCUS_RING } from "@/components/ui/styles";
import { cn, formatMonthLabel } from "@/lib/utils";
import { addMonths } from "@/lib/billing/settlement";
import { addInvoiceCredit, deleteInvoiceCredit } from "./actions";

export interface CreditRow {
  id: string;
  /** Kỳ được trừ, "YYYY-MM-01". */
  month: string;
  name: string;
  amount: number;
}

const QUICK = ["Tenant ứng tiền sửa chữa", "Tenant mua đồ cho phòng", "Hoàn tiền"];
const vnd = (n: number) => `${n.toLocaleString("vi-VN")} đ`;

export function CreditsEditor({
  roomId,
  month,
  startMonth,
  credits,
  carryIn,
  lockedMonths,
}: {
  roomId: string;
  /** Kỳ đang chốt — tháng chọn sẵn. */
  month: string;
  /** Kỳ đầu lượt thuê: không chọn được tháng trước đó. */
  startMonth: string;
  /** Khoản trừ mọi kỳ của lượt thuê. */
  credits: CreditRow[];
  /** Phần trừ chuyển từ kỳ trước (chỉ hiển thị). */
  carryIn: number;
  /** Các kỳ không cho thêm/xoá (đã thu tiền hoặc đã quyết toán). */
  lockedMonths: string[];
}) {
  const [monthText, setMonthText] = useState(() => {
    let m = month;
    while (lockedMonths.includes(m)) m = addMonths(m, 1);
    return m.slice(0, 7);
  });
  const target = /^\d{4}-(0[1-9]|1[0-2])$/.test(monthText) ? `${monthText}-01` : null;
  const monthError = !target
    ? "Chọn tháng."
    : target < startMonth
      ? `Người thuê bắt đầu từ kỳ ${formatMonthLabel(startMonth)}.`
      : lockedMonths.includes(target)
        ? `Kỳ ${formatMonthLabel(target)} đã thu tiền — chọn tháng khác.`
        : undefined;
  // Kỳ đang chốt trở đi + tháng đang chọn; khoản của các kỳ cũ đã vào hóa đơn thì không cần hiện.
  const shown = credits
    .filter((c) => c.month >= month || c.month === target)
    .sort((a, b) => a.month.localeCompare(b.month));
  const [name, setName] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();

  function done(result: { success: boolean; error?: string; needsRegenerate?: boolean }, ok: string) {
    if (!result.success) return toast({ message: result.error ?? "Có lỗi xảy ra.", tone: "error" });
    toast({
      message: result.needsRegenerate ? `${ok} Kỳ đó đã có hóa đơn — bấm “Tạo / cập nhật hóa đơn” ở trang phòng để áp dụng.` : ok,
    });
  }

  function add() {
    if (!name.trim() || !amount) return toast({ message: "Nhập tên và số tiền khoản trừ.", tone: "error" });
    if (!target || monthError) return toast({ message: monthError ?? "Chọn tháng.", tone: "error" });
    startTransition(async () => {
      const result = await addInvoiceCredit(roomId, target, name, amount);
      if (result.success) {
        setName("");
        setAmount(null);
      }
      done(result, `Đã thêm khoản trừ ${vnd(amount)} vào kỳ ${formatMonthLabel(target)}.`);
    });
  }

  function remove(credit: CreditRow) {
    startTransition(async () => done(await deleteInvoiceCredit(credit.id), `Đã xoá “${credit.name}”.`));
  }

  return (
    <div className="space-y-3">
      {carryIn > 0 && (
        <p className="rounded-xl bg-brand-50 px-3 py-2 text-sm text-brand-700">
          Kỳ trước còn {vnd(carryIn)} chưa trừ hết — tự trừ tiếp vào hóa đơn kỳ {formatMonthLabel(month)}.
        </p>
      )}
      {shown.length > 0 && (
        <ul className="space-y-1.5">
          {shown.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-sm">
              <span className="min-w-0">
                <span className="block truncate text-neutral-900">{c.name}</span>
                <span className="block text-xs text-neutral-500">Trừ vào kỳ {formatMonthLabel(c.month)}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="tabular-nums font-medium text-brand-700">− {vnd(c.amount)}</span>
                {!lockedMonths.includes(c.month) && (
                  <button
                    type="button"
                    onClick={() => remove(c)}
                    disabled={isPending}
                    aria-label={`Xoá khoản trừ ${c.name}`}
                    className={cn("flex h-10 w-10 items-center justify-center rounded-xl text-neutral-500 hover:bg-error-50 hover:text-error-600", FOCUS_RING)}
                  >
                    ×
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {QUICK.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setName(q)}
              className={cn("min-h-10 rounded-full border border-brand-200 bg-brand-50 px-3 text-xs text-brand-700 hover:bg-brand-100", FOCUS_RING)}
            >
              {q}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <div className="sm:w-44">
            <Input
              type="month"
              aria-label="Tháng được trừ"
              min={startMonth.slice(0, 7)}
              value={monthText}
              onChange={(e) => setMonthText(e.target.value)}
              error={monthError}
            />
          </div>
          <div className="min-w-0 flex-1">
            <Input
              aria-label="Tên khoản trừ"
              placeholder="Khoản quản lý thiếu tenant"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="sm:w-40">
            <MoneyInput aria-label="Số tiền trừ" placeholder="0" value={amount} onValueChange={setAmount} />
          </div>
          <Button type="button" variant="secondary" onClick={add} isLoading={isPending}>
            Thêm khoản trừ
          </Button>
        </div>
      </div>
    </div>
  );
}
