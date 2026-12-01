"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { FOCUS_RING } from "@/components/ui/styles";
import { useToast } from "@/components/ui/toast";

/** Nút "Copy" nhỏ cạnh một giá trị (STK, số tiền, nội dung chuyển khoản). */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast({ message: `Đã copy ${label.toLowerCase()}.` });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ message: "Trình duyệt không cho copy — hãy giữ ngón tay lên chữ để chọn và copy.", tone: "error" });
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Copy ${label.toLowerCase()}`}
      className={cn(
        "min-h-10 shrink-0 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-900 transition-colors duration-150 ease-out hover:bg-neutral-50 active:bg-neutral-100",
        FOCUS_RING
      )}
    >
      {copied ? "Đã copy" : "Copy"}
    </button>
  );
}
