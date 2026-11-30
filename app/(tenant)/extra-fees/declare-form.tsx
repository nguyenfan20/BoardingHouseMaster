"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FOCUS_RING } from "@/components/ui/styles";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { declareExtraFee } from "./actions";

function currentMonthIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
}

// Các khoản tenant hay khai nhất — bấm để điền nhanh tên phụ phí (issue #10).
const QUICK_FEES = ["Thêm người ở", "Gửi thêm xe", "Sửa chữa"];

export function DeclareExtraFeeForm() {
  const [feeName, setFeeName] = useState("");
  const { toast } = useToast();
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);

    setIsPending(true);
    try {
      const result = await declareExtraFee(
        currentMonthIso(),
        feeName,
        String(fd.get("note") ?? "")
      );
      if (!result.success) {
        setError(result.error ?? "Có lỗi xảy ra.");
        return;
      }
      (e.target as HTMLFormElement).reset();
      setFeeName("");
      toast({ message: "Đã gửi phụ phí. Quản lý sẽ báo số tiền khi duyệt." });
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Input
          id="feeName"
          name="feeName"
          label="Tên phụ phí"
          placeholder="VD: Có thêm bạn ghé chơi"
          value={feeName}
          onChange={(e) => setFeeName(e.target.value)}
          required
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-neutral-500">Chọn nhanh:</span>
          {QUICK_FEES.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setFeeName(name)}
              aria-pressed={feeName === name}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs transition-colors duration-150 ease-out",
                FOCUS_RING,
                feeName === name
                  ? "border-brand-600 bg-brand-600 text-white"
                  : "border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100"
              )}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <Input id="note" name="note" label="Ghi chú (không bắt buộc)" placeholder="Mô tả thêm nếu cần" />

      {error && <p className="text-sm text-error-600">{error}</p>}

      <Button type="submit" isLoading={isPending} className="w-full sm:w-auto">
        Thông báo
      </Button>
    </form>
  );
}
