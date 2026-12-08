"use client";

// Chọn cọc 1 / 2 tháng cho lượt thuê đang ở (lượt thuê tạo từ dữ liệu cũ chưa có cọc, hoặc sửa nhầm).
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { depositFor } from "@/lib/billing/settlement";
import { updateTenancyDeposit } from "./tenancy-actions";

export function DepositEditor({
  tenancyId,
  basePrice,
  depositMonths,
}: {
  tenancyId: string;
  basePrice: number;
  depositMonths: number | null;
}) {
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();

  function choose(months: 1 | 2) {
    startTransition(async () => {
      const result = await updateTenancyDeposit(tenancyId, months);
      toast(
        result.success
          ? { message: `Đã lưu cọc ${months} tháng: ${depositFor(basePrice, months).toLocaleString("vi-VN")} đ.` }
          : { message: result.error ?? "Có lỗi xảy ra.", tone: "error" }
      );
    });
  }

  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Số tháng cọc">
      {([1, 2] as const).map((m) => (
        <Button
          key={m}
          type="button"
          compact
          variant={depositMonths === m ? "primary" : "secondary"}
          aria-pressed={depositMonths === m}
          disabled={isPending}
          onClick={() => choose(m)}
        >
          Cọc {m} tháng · {depositFor(basePrice, m).toLocaleString("vi-VN")} đ
        </Button>
      ))}
    </div>
  );
}
