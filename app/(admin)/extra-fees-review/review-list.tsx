"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { MoneyInput } from "@/components/ui/money-input";
import { StatusBadge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { formatMonthLabel } from "@/lib/utils";
import type { Database } from "@/types/database";
import { reviewExtraFee } from "./actions";

type ExtraFee = Database["public"]["Tables"]["extra_fees"]["Row"];

export function ReviewList({ fees, roomNameById }: { fees: ExtraFee[]; roomNameById: Record<string, string> }) {
  const [items, setItems] = useState(fees);
  const [amounts, setAmounts] = useState<Record<string, number | null>>(() => {
    const init: Record<string, number | null> = {};
    fees.forEach((f) => {
      init[f.id] = f.amount ?? null;
    });
    return init;
  });
  const [isPending, startTransition] = useTransition();
  const [processingId, setProcessingId] = useState<string | null>(null);
  // Phụ phí đang chờ xác nhận "Từ chối" trong ConfirmDialog (null = dialog đóng).
  const [rejecting, setRejecting] = useState<ExtraFee | null>(null);
  const { toast } = useToast();

  function handleDecision(fee: ExtraFee, decision: "approved" | "rejected") {
    const amountVal = amounts[fee.id];
    const numericAmount = typeof amountVal === "number" && amountVal >= 0 ? amountVal : undefined;

    setProcessingId(fee.id);
    startTransition(async () => {
      try {
        const result = await reviewExtraFee(fee.id, decision, numericAmount);
        if (!result.success) {
          toast({ message: result.error ?? "Có lỗi xảy ra.", tone: "error" });
          return;
        }
        setItems((prev) => prev.filter((f) => f.id !== fee.id));
        toast({
          message:
            decision === "approved"
              ? `Đã duyệt "${fee.fee_name}"${numericAmount !== undefined ? ` · ${numericAmount.toLocaleString("vi-VN")} đ` : ""}.`
              : `Đã từ chối "${fee.fee_name}".`,
        });
      } catch (err: unknown) {
        toast({ message: err instanceof Error ? err.message : "Có lỗi xảy ra.", tone: "error" });
      } finally {
        setProcessingId(null);
        setRejecting(null);
      }
    });
  }

  if (items.length === 0) {
    return <p className="text-sm text-neutral-600">Đã xử lý hết — làm mới trang để xem phụ phí mới.</p>;
  }

  return (
    <>
      <ul className="space-y-3">
        {items.map((fee) => (
          <Card as="li" key={fee.id} className="sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-neutral-900">{fee.fee_name}</p>
                  <StatusBadge status={fee.status === "declared" ? "declared" : "pending"} />
                </div>
                <p className="text-sm text-neutral-600">
                  <span className="font-medium text-neutral-800">{roomNameById[fee.room_id] ?? "Phòng"}</span> · tháng{" "}
                  {formatMonthLabel(fee.month)}
                </p>
                {fee.note && <p className="text-sm italic text-neutral-600">Ghi chú: {fee.note}</p>}
              </div>

              <div className="w-36 sm:w-44">
                <MoneyInput
                  id={`amount-${fee.id}`}
                  aria-label={`Số tiền ${fee.fee_name}`}
                  placeholder="Nhập số tiền"
                  value={amounts[fee.id] ?? null}
                  onValueChange={(v) => setAmounts((prev) => ({ ...prev, [fee.id]: v }))}
                />
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2 border-t border-neutral-100 pt-3">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setRejecting(fee)}
                disabled={isPending}
                className="text-xs text-error-600 hover:border-error-200 hover:bg-error-50"
              >
                Từ chối
              </Button>
              <Button
                type="button"
                onClick={() => handleDecision(fee, "approved")}
                disabled={isPending || amounts[fee.id] == null}
                isLoading={isPending && processingId === fee.id && rejecting === null}
                className="text-xs"
              >
                {amounts[fee.id] == null ? "Nhập số tiền để duyệt" : "Duyệt"}
              </Button>
            </div>
          </Card>
        ))}
      </ul>

      <ConfirmDialog
        open={rejecting !== null}
        title="Từ chối phụ phí?"
        description={
          rejecting && (
            <>
              “{rejecting.fee_name}” của {roomNameById[rejecting.room_id] ?? "phòng"} (tháng{" "}
              {formatMonthLabel(rejecting.month)}) sẽ không được tính vào hóa đơn. Người thuê sẽ nhận thông báo bị
              từ chối.
            </>
          )
        }
        confirmLabel="Từ chối"
        tone="danger"
        isLoading={isPending && rejecting !== null}
        onConfirm={() => rejecting && handleDecision(rejecting, "rejected")}
        onCancel={() => setRejecting(null)}
      />
    </>
  );
}
