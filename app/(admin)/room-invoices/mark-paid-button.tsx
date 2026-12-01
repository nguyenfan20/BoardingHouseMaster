"use client";

// Nút "Đã thu" dùng chung: danh sách hóa đơn, chi tiết hóa đơn, trang phòng (issue #12).
// ConfirmDialog trước khi ghi; toast có "Hoàn tác" để sửa khi bấm nhầm.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { formatMonthLabel } from "@/lib/utils";
import { markInvoicePaid, undoInvoicePaid } from "./actions";

export function MarkPaidButton({
  invoiceId,
  roomName,
  month,
  totalAmount,
  variant = "secondary",
}: {
  invoiceId: string;
  roomName: string;
  month: string;
  totalAmount: number;
  variant?: "primary" | "secondary";
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();
  const label = `${roomName} · tháng ${formatMonthLabel(month)}`;

  function undo() {
    startTransition(async () => {
      const result = await undoInvoicePaid(invoiceId);
      toast(
        result.success
          ? { message: `Đã hoàn tác — ${label} trở lại chưa thanh toán.` }
          : { message: result.error ?? "Có lỗi xảy ra.", tone: "error" }
      );
      router.refresh();
    });
  }

  function confirm() {
    startTransition(async () => {
      const result = await markInvoicePaid(invoiceId);
      setOpen(false);
      if (!result.success) {
        toast({ message: result.error ?? "Có lỗi xảy ra.", tone: "error" });
      } else {
        toast({ message: `Đã ghi nhận thu tiền ${label}.`, action: { label: "Hoàn tác", onClick: undo }, duration: 8000 });
      }
      router.refresh();
    });
  }

  return (
    <>
      <Button type="button" variant={variant} compact onClick={() => setOpen(true)} disabled={isPending}>
        Đã thu
      </Button>
      <ConfirmDialog
        open={open}
        title="Xác nhận đã thu tiền?"
        description={
          <>
            {label} ·{" "}
            <span className="font-semibold text-neutral-900">{totalAmount.toLocaleString("vi-VN")} đ</span>. Người thuê
            sẽ nhận thông báo đã thanh toán.
          </>
        }
        confirmLabel="Đã thu tiền"
        isLoading={isPending}
        onConfirm={confirm}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
