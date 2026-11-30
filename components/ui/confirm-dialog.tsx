"use client";

// Hộp thoại xác nhận cho hành động khó hoàn tác (thu hồi link, từ chối phụ phí, xác nhận đã thu).
// Dùng <dialog> native + showModal(): trình duyệt tự khoá focus trong dialog, Esc để huỷ,
// trả focus về nút đã mở khi đóng — không cần tự viết focus trap.
import { useEffect, useRef } from "react";
import { Button } from "./button";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** "danger": nút đỏ cho hành động phá huỷ; "primary": nút xanh cho xác nhận bình thường. */
  tone?: "danger" | "primary";
  isLoading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Huỷ",
  tone = "primary",
  isLoading,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-dialog-title"
      // Esc → sự kiện "cancel": chặn đóng mặc định để state `open` của cha vẫn là nguồn sự thật.
      onCancel={(e) => {
        e.preventDefault();
        if (!isLoading) onCancel();
      }}
      // Bấm ra vùng nền (chính phần tử <dialog>, không phải nội dung bên trong) → huỷ.
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLoading) onCancel();
      }}
      className="fixed inset-0 m-auto h-fit w-[calc(100%-2rem)] max-w-sm rounded-xl border border-neutral-200 bg-white p-0 text-neutral-900 shadow-sm backdrop:bg-neutral-900/30"
    >
      <div className="p-5">
        <h2 id="confirm-dialog-title" className="text-base font-semibold text-neutral-900">
          {title}
        </h2>
        {description && <div className="mt-2 text-sm text-neutral-600">{description}</div>}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={isLoading} autoFocus>
            {cancelLabel}
          </Button>
          <Button type="button" variant={tone === "danger" ? "danger" : "primary"} onClick={onConfirm} isLoading={isLoading}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
