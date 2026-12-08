"use client";

// Hộp thoại có nội dung dài (form) — cùng cơ chế <dialog> + showModal() như ConfirmDialog
// (focus trap, Esc sẵn của trình duyệt). Nội dung cuộn được, chân hộp thoại cố định.
import { useEffect, useRef } from "react";

export function Dialog({
  open,
  title,
  description,
  onClose,
  busy,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  description?: React.ReactNode;
  onClose: () => void;
  /** Đang gửi — chặn đóng bằng Esc / bấm nền. */
  busy?: boolean;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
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
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      className="fixed inset-0 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl rounded-xl border border-neutral-200 bg-white p-0 text-neutral-900 shadow-sm backdrop:bg-neutral-900/30"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <div className="border-b border-neutral-100 px-5 py-4">
          <h2 id="dialog-title" className="text-base font-semibold text-neutral-900">
            {title}
          </h2>
          {description && <div className="mt-1 text-sm text-neutral-600">{description}</div>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        <div className="flex flex-col-reverse gap-2 border-t border-neutral-100 px-5 py-3 sm:flex-row sm:justify-end">{footer}</div>
      </div>
    </dialog>
  );
}
