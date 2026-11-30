"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { sendInvoiceToUnseenTenants } from "./actions";

export function SendInvoiceButton({ invoiceId }: { invoiceId: string }) {
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();

  function handleSend() {
    startTransition(async () => {
      const result = await sendInvoiceToUnseenTenants(invoiceId);
      toast(
        result.success
          ? { message: `Đã gửi thông báo hóa đơn cho ${result.sent} người.` }
          : { message: result.error ?? "Có lỗi xảy ra.", tone: "error" }
      );
    });
  }

  return (
    <Button type="button" variant="secondary" isLoading={isPending} onClick={handleSend} className="min-w-0 px-3 py-1.5">
      Gửi
    </Button>
  );
}
