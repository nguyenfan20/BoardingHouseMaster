"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { removeTenantFromRoom } from "../actions";

/** "Gỡ khỏi phòng" cho người thuê đã trả phòng — issue #13. */
export function RemoveTenantButton({ userId, roomId, name }: { userId: string; roomId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();

  function handleConfirm() {
    startTransition(async () => {
      const result = await removeTenantFromRoom(userId, roomId);
      setOpen(false);
      toast(result.success ? { message: `Đã gỡ ${name} khỏi phòng.` } : { message: result.error ?? "Có lỗi xảy ra.", tone: "error" });
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        compact
        onClick={() => setOpen(true)}
        disabled={isPending}
        className="text-error-600 hover:bg-error-50 hover:text-error-600"
      >
        Gỡ khỏi phòng
      </Button>
      <ConfirmDialog
        open={open}
        title={`Gỡ ${name} khỏi phòng?`}
        description="Tài khoản vẫn còn nhưng không xem được hóa đơn, chỉ số của phòng này nữa. Hóa đơn cũ của phòng giữ nguyên."
        confirmLabel="Gỡ khỏi phòng"
        tone="danger"
        isLoading={isPending}
        onConfirm={handleConfirm}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
