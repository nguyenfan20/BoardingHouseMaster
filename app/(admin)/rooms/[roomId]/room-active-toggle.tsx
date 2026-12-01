"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { setRoomActive } from "../actions";

/** Ngưng / mở lại phòng (`rooms.is_active`) — issue #13. */
export function RoomActiveToggle({ roomId, roomName, isActive }: { roomId: string; roomName: string; isActive: boolean }) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();

  function handleConfirm() {
    startTransition(async () => {
      const result = await setRoomActive(roomId, !isActive);
      setOpen(false);
      toast(
        result.success
          ? { message: isActive ? `Đã ngưng ${roomName}.` : `Đã mở lại ${roomName}.` }
          : { message: result.error ?? "Có lỗi xảy ra.", tone: "error" }
      );
    });
  }

  return (
    <>
      <Button type="button" variant={isActive ? "secondary" : "primary"} onClick={() => setOpen(true)} disabled={isPending}>
        {isActive ? "Ngưng phòng" : "Mở lại phòng"}
      </Button>
      <ConfirmDialog
        open={open}
        title={isActive ? `Ngưng ${roomName}?` : `Mở lại ${roomName}?`}
        description={
          isActive
            ? "Phòng ngưng sẽ ẩn khỏi Tổng quan, Chốt tháng và không được tạo hóa đơn tự động. Hóa đơn cũ vẫn giữ nguyên. Có thể mở lại bất cứ lúc nào."
            : "Phòng sẽ hiện lại ở Tổng quan, Chốt tháng và được tạo hóa đơn tự động theo ngày chốt."
        }
        confirmLabel={isActive ? "Ngưng phòng" : "Mở lại"}
        tone={isActive ? "danger" : "primary"}
        isLoading={isPending}
        onConfirm={handleConfirm}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
