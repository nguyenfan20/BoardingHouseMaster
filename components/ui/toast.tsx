"use client";

// Thông báo nổi ngắn (thành công / lỗi / kèm nút như "Hoàn tác"), thay cho dòng chữ "Đã lưu."
// cố định cạnh nút. ToastProvider đặt ở app/layout.tsx; gọi `useToast().toast({...})` ở client.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { FOCUS_RING } from "./styles";

type ToastTone = "success" | "error";

export interface ToastOptions {
  message: string;
  tone?: ToastTone;
  /** Nút phụ trong toast, VD { label: "Hoàn tác", onClick: undo }. */
  action?: { label: string; onClick: () => void };
  /** ms, mặc định 4000 (6000 nếu có action để kịp bấm). */
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
}

const ToastContext = createContext<{ toast: (options: ToastOptions) => void } | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast phải dùng bên trong <ToastProvider>.");
  return ctx;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback((options: ToastOptions) => {
    const id = nextId.current++;
    // Tối đa 3 toast cùng lúc — cái cũ nhất bị đẩy ra.
    setItems((prev) => [...prev.slice(-2), { ...options, id }]);
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      {/* Trên mobile đặt cao hơn bottom nav của tenant (h ~ 4.5rem). */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6 md:items-end md:px-6 print:hidden"
      >
        {items.map((item) => (
          <ToastView key={item.id} item={item} onDismiss={() => dismiss(item.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastView({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  const tone = item.tone ?? "success";
  const duration = item.duration ?? (item.action ? 6000 : 4000);

  useEffect(() => {
    const timer = setTimeout(onDismiss, duration);
    return () => clearTimeout(timer);
  }, [duration, onDismiss]);

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-xl border bg-white px-4 py-3 text-sm shadow-sm",
        tone === "error" ? "border-error-200" : "border-brand-200"
      )}
    >
      <span
        aria-hidden
        className={cn("h-2 w-2 shrink-0 rounded-full", tone === "error" ? "bg-error-600" : "bg-brand-600")}
      />
      <p className="min-w-0 flex-1 text-neutral-900">{item.message}</p>
      {item.action && (
        <button
          type="button"
          onClick={() => {
            item.action?.onClick();
            onDismiss();
          }}
          className={cn("shrink-0 rounded-xl px-2 py-1 font-medium text-brand-700 hover:bg-brand-50", FOCUS_RING)}
        >
          {item.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Đóng thông báo"
        className={cn("shrink-0 rounded-xl p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900", FOCUS_RING)}
      >
        <svg aria-hidden className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </div>
  );
}
