"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { updateMyContact } from "./actions";

export function ContactForm({ fullName, phone }: { fullName: string; phone: string }) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    setIsPending(true);
    try {
      const result = await updateMyContact(String(fd.get("fullName") ?? ""), String(fd.get("phone") ?? ""));
      if (!result.success) return setError(result.error ?? "Có lỗi xảy ra.");
      toast({ message: "Đã lưu thông tin liên hệ." });
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Input id="fullName" name="fullName" label="Tên hiển thị" defaultValue={fullName} placeholder="VD: Cô Lan" />
      <Input
        id="phone"
        name="phone"
        label="Số điện thoại"
        type="tel"
        inputMode="tel"
        defaultValue={phone}
        placeholder="VD: 0912 345 678"
        hint="Để trống nếu không muốn người thuê thấy số của bạn."
        error={error ?? undefined}
      />
      <Button type="submit" isLoading={isPending}>
        Lưu liên hệ
      </Button>
    </form>
  );
}
