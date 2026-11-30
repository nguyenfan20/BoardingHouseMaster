"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { cancelMyExtraFee } from "./actions";

export function CancelFeeButton({ feeId, feeName }: { feeId: string; feeName: string }) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();

  function handleCancel() {
    startTransition(async () => {
      const result = await cancelMyExtraFee(feeId);
      setOpen(false);
      toast(
        result.success
          ? { message: `Đã hủy "${feeName}".` }
          : { message: result.error ?? "Có lỗi xảy ra.", tone: "error" }
      );
    });
  }

  return (
    <>
      <Button type="button" variant="ghost" compact onClick={() => setOpen(true)} className="text-error-600 hover:bg-error-50 hover:text-error-600">
        Hủy
      </Button>
      <ConfirmDialog
        open={open}
        title="Hủy phụ phí này?"
        description={`“${feeName}” sẽ bị xoá khỏi danh sách chờ duyệt. Muốn khai lại thì gửi mới.`}
        confirmLabel="Hủy phụ phí"
        cancelLabel="Giữ lại"
        tone="danger"
        isLoading={isPending}
        onConfirm={handleCancel}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
