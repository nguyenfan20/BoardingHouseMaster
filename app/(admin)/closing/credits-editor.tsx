"use client";

// Nhập "khoản trừ cho tenant" (admin thiếu tenant) cho một phòng + kỳ — docs/BILLING.md § 5b.
// Dùng ở màn Chốt tháng (mỗi dòng phòng) và tab Kỳ này của trang phòng.
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { useToast } from "@/components/ui/toast";
import { FOCUS_RING } from "@/components/ui/styles";
import { cn, formatMonthLabel } from "@/lib/utils";
import { addInvoiceCredit, deleteInvoiceCredit } from "./actions";

export interface CreditRow {
  id: string;
  name: string;
  amount: number;
}

const QUICK = ["Tenant ứng tiền sửa chữa", "Tenant mua đồ cho phòng", "Hoàn tiền"];
const vnd = (n: number) => `${n.toLocaleString("vi-VN")} đ`;

export function CreditsEditor({
  roomId,
  month,
  credits,
  carryIn,
  lockedReason,
}: {
  roomId: string;
  month: string;
  credits: CreditRow[];
  /** Phần trừ chuyển từ kỳ trước (chỉ hiển thị). */
  carryIn: number;
  /** Có giá trị = không cho thêm/xoá (hóa đơn kỳ này đã thu tiền). */
  lockedReason?: string | null;
}) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();

  function done(result: { success: boolean; error?: string; needsRegenerate?: boolean }, ok: string) {
    if (!result.success) return toast({ message: result.error ?? "Có lỗi xảy ra.", tone: "error" });
    toast({
      message: result.needsRegenerate ? `${ok} Kỳ này đã có hóa đơn — bấm “Tạo / cập nhật hóa đơn” ở trang phòng để áp dụng.` : ok,
    });
  }

  function add() {
    if (!name.trim() || !amount) return toast({ message: "Nhập tên và số tiền khoản trừ.", tone: "error" });
    startTransition(async () => {
      const result = await addInvoiceCredit(roomId, month, name, amount);
      if (result.success) {
        setName("");
        setAmount(null);
      }
      done(result, `Đã thêm khoản trừ ${vnd(amount)}.`);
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
      {credits.length > 0 && (
        <ul className="space-y-1.5">
          {credits.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-sm">
              <span className="min-w-0 truncate text-neutral-900">{c.name}</span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="tabular-nums font-medium text-brand-700">− {vnd(c.amount)}</span>
                {!lockedReason && (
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
      {lockedReason ? (
        <p className="text-xs text-neutral-500">{lockedReason}</p>
      ) : (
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
      )}
    </div>
  );
}
