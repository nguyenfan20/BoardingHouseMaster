"use client";

import Link from "next/link";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { formatMonthLabel } from "@/lib/utils";
import { billingMonthFor } from "@/lib/billing/billing-cycle";
import type { Database } from "@/types/database";
import { generateInvoiceForRoom } from "./actions";
import { MarkPaidButton } from "../../room-invoices/mark-paid-button";

type Invoice = Database["public"]["Tables"]["invoices"]["Row"];

// `invoices` lấy thẳng từ props (Server Component) chứ không copy vào useState — mỗi Server
// Action ở đây đều revalidatePath nên Next tự refetch RSC và đẩy danh sách mới xuống; nếu copy
// vào state thì hóa đơn vừa tạo không xuất hiện cho tới khi reload trang.
export function GenerateInvoiceSection({
  roomId,
  roomName,
  billingDay,
  invoices,
  section = "all",
}: {
  roomId: string;
  roomName: string;
  billingDay: number;
  invoices: Invoice[];
  /** Trang phòng chia tab (issue #13): "generate" ở tab Kỳ này, "list" ở tab Hóa đơn. */
  section?: "generate" | "list" | "all";
}) {
  // Mặc định là kỳ đang chốt theo ngày chốt riêng của phòng (billing_config.billing_day):
  // chưa tới ngày chốt thì vẫn là kỳ tháng trước.
  const [monthInput, setMonthInput] = useState(() => billingMonthFor(billingDay).slice(0, 7));
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  async function handleGenerate() {
    setError(null);
    setIsPending(true);
    try {
      const month = `${monthInput}-01`;
      const result = await generateInvoiceForRoom(roomId, month);
      if (!result.success) {
        setError(result.error ?? "Có lỗi xảy ra.");
        return;
      }
      toast({
        message: `Đã lưu hóa đơn tháng ${formatMonthLabel(month)}: ${(result.totalAmount ?? 0).toLocaleString("vi-VN")} đ.`,
      });
    } finally {
      setIsPending(false);
    }
  }

  return (
    <div className="space-y-6">
      {section !== "list" && (
        <>
          {/* Form tạo hóa đơn */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Input
              id="invoiceMonth"
              label="Tháng lập hóa đơn"
              type="month"
              value={monthInput}
              onChange={(e) => setMonthInput(e.target.value)}
              className="sm:w-48"
            />
            <Button
              type="button"
              onClick={handleGenerate}
              isLoading={isPending}
            >
              Tạo / cập nhật hóa đơn
            </Button>
          </div>

          <p className="text-xs text-neutral-500">
            Ngày chốt tiền của phòng:{" "}
            <span className="font-medium text-neutral-700">
              ngày {billingDay} hằng tháng
            </span>{" "}
            · đổi ở{" "}
            <Link
              href={`/rooms/${roomId}?tab=cau-hinh`}
              className="font-medium text-brand-700 hover:text-brand-600"
            >
              tab Cấu hình
            </Link>
            .
          </p>

          {error && <p className="text-sm text-error-600">{error}</p>}
        </>
      )}

      {/* Danh sách hóa đơn của phòng */}
      {section !== "generate" && invoices.length === 0 && (
        <p className="text-sm text-neutral-500">Phòng chưa có hóa đơn nào.</p>
      )}
      {section !== "generate" && invoices.length > 0 && (
        <div className="space-y-3">
          <ul className="space-y-2">
            {invoices.map((inv) => {
              const isPaid = inv.status === "paid";
              return (
                <li
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <div>
                      <p className="font-semibold text-neutral-900">
                        {inv.kind === "settlement" ? "Quyết toán trả phòng" : "Tháng"} {formatMonthLabel(inv.month)}
                      </p>
                      <p className="text-xs text-neutral-500">
                        Tổng tiền: {inv.total_amount.toLocaleString("vi-VN")} đ
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <StatusBadge status={isPaid ? "paid" : "unpaid"}>
                      {inv.kind === "settlement" ? (isPaid ? "Đã quyết toán" : "Chờ quyết toán") : isPaid ? (inv.total_amount === 0 ? "Không cần thu" : "Đã thanh toán") : "Chưa thanh toán"}
                    </StatusBadge>
                    {!isPaid && (
                      <MarkPaidButton invoiceId={inv.id} roomName={roomName} month={inv.month} totalAmount={inv.total_amount} isSettlement={inv.kind === "settlement"} />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
