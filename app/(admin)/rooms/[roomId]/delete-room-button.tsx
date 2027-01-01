"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { deleteRoom, restoreRoom } from "../actions";

/** Xoá / khôi phục phòng — `rooms.deleted_at`, docs/SCHEMA.md Quyết định #17. */
export function DeleteRoomButton({
  roomId,
  roomName,
  isDeleted,
  disabled,
  invoiceCount,
  unpaidCount,
}: {
  roomId: string;
  roomName: string;
  isDeleted: boolean;
  /** Còn người thuê → chưa xoá được. */
  disabled: boolean;
  /** 0 = xoá hẳn; > 0 = chuyển vào Lịch sử. */
  invoiceCount: number;
  unpaidCount: number;
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  function handleConfirm() {
    startTransition(async () => {
      if (isDeleted) {
        const result = await restoreRoom(roomId);
        setOpen(false);
        return toast(
          result.success
            ? { message: `Đã khôi phục ${roomName}.` }
            : { message: result.error ?? "Có lỗi xảy ra.", tone: "error" }
        );
      }
      const result = await deleteRoom(roomId);
      setOpen(false);
      if (!result.success) return toast({ message: result.error ?? "Có lỗi xảy ra.", tone: "error" });
      toast({ message: result.kept ? `Đã xoá ${roomName}. Hóa đơn cũ nằm ở trang Lịch sử.` : `Đã xoá hẳn ${roomName}.` });
      router.push("/rooms");
    });
  }

  return (
    <>
      <Button
        type="button"
        variant={isDeleted ? "primary" : "danger"}
        onClick={() => setOpen(true)}
        disabled={isPending || (!isDeleted && disabled)}
      >
        {isDeleted ? "Khôi phục phòng" : "Xoá phòng"}
      </Button>
      <ConfirmDialog
        open={open}
        title={isDeleted ? `Khôi phục ${roomName}?` : `Xoá ${roomName}?`}
        description={
          isDeleted
            ? "Phòng hiện lại trong danh sách ở trạng thái Ngưng. Bấm “Mở lại phòng” khi muốn cho thuê."
            : invoiceCount === 0
              ? "Phòng chưa có hóa đơn nên sẽ bị xoá hẳn cùng cấu hình, chỉ số và phụ phí đã nhập. Không khôi phục được."
              : `Phòng chuyển vào trang Lịch sử. Hóa đơn, tiền cọc và chỉ số cũ vẫn được giữ.${
                unpaidCount > 0 ? ` Phòng còn ${unpaidCount} hóa đơn chưa thu — vẫn tính vào tiền còn phải thu.` : ""
              } Có thể khôi phục lại từ trang Lịch sử.`
        }
        confirmLabel={isDeleted ? "Khôi phục" : "Xoá phòng"}
        tone={isDeleted ? "primary" : "danger"}
        isLoading={isPending}
        onConfirm={handleConfirm}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
