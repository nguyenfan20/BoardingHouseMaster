"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { updateRoom } from "../actions";

/** Sửa tên / giá thuê / số người của phòng (issue #13). Loại phòng không đổi ở đây — xem updateRoom. */
export function RoomInfoForm({
  roomId,
  name,
  basePrice,
  numOccupants,
  roomTypeLabel,
}: {
  roomId: string;
  name: string;
  basePrice: number;
  numOccupants: number;
  roomTypeLabel: string;
}) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    setIsPending(true);
    try {
      const result = await updateRoom(roomId, {
        name: String(fd.get("name") ?? ""),
        basePrice: Number(fd.get("basePrice")),
        numOccupants: Number(fd.get("numOccupants")),
      });
      if (!result.success) return setError(result.error ?? "Có lỗi xảy ra.");
      toast({ message: "Đã lưu thông tin phòng." });
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
      <Input id="roomName" name="name" label="Tên phòng" defaultValue={name} required />
      <Input id="roomType" label="Loại phòng" value={roomTypeLabel} readOnly hint="Không đổi được sau khi tạo (quyết định số đồng hồ điện)." />
      <MoneyInput id="basePrice" name="basePrice" label="Giá thuê/tháng" defaultValue={basePrice} required />
      <Input
        id="numOccupants"
        name="numOccupants"
        label="Số người ở"
        type="number"
        min={1}
        step={1}
        defaultValue={numOccupants}
        hint="Dùng để tính tiền nước theo người — áp cho hóa đơn tạo sau khi lưu."
        required
      />
      {error && <p className="text-sm text-error-600 sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2">
        <Button type="submit" isLoading={isPending}>
          Lưu thông tin phòng
        </Button>
      </div>
    </form>
  );
}
