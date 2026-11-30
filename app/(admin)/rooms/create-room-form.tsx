"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { MoneyInput } from "@/components/ui/money-input";
import { useToast } from "@/components/ui/toast";
import type { RoomType, WaterCalcType } from "@/types";
import { createRoom } from "./actions";

const ROOM_TYPE_OPTIONS: { value: RoomType; label: string }[] = [
  { value: "normal", label: "Phòng thường (1 đồng hồ)" },
  { value: "dual_meter", label: "Phòng 2 đồng hồ (thuế điện)" },
  { value: "mat_bang", label: "Mặt bằng (2 đồng hồ, phụ thu)" },
];

const WATER_CALC_OPTIONS: { value: WaterCalcType; label: string }[] = [
  { value: "per_person", label: "Theo đầu người" },
  { value: "fixed", label: "Cố định" },
  { value: "per_m3", label: "Theo khối (m³)" },
];

export function CreateRoomForm({ onDone }: { onDone: () => void }) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);

    setIsPending(true);
    try {
      await createRoom({
        name: String(fd.get("name") ?? ""),
        roomType: fd.get("roomType") as RoomType,
        basePrice: Number(fd.get("basePrice")),
        numOccupants: Number(fd.get("numOccupants") || 1),
        waterCalcType: fd.get("waterCalcType") as WaterCalcType,
        waterRate: Number(fd.get("waterRate")),
      });
      toast({ message: `Đã tạo ${String(fd.get("name") ?? "phòng")}.` });
      onDone();
    } catch {
      setError("Không thể tạo phòng. Vui lòng thử lại.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 rounded-xl border border-neutral-200 bg-white p-4 sm:grid-cols-2 sm:p-6">
      <Input id="name" name="name" label="Tên phòng" placeholder="VD: Phòng 101" required />
      <Select id="roomType" name="roomType" label="Loại phòng" options={ROOM_TYPE_OPTIONS} required />
      <MoneyInput id="basePrice" name="basePrice" label="Giá thuê/tháng" required />
      <Input id="numOccupants" name="numOccupants" label="Số người" type="number" min={1} defaultValue={1} required />
      <Select id="waterCalcType" name="waterCalcType" label="Cách tính tiền nước" options={WATER_CALC_OPTIONS} required />
      <MoneyInput
        id="waterRate"
        name="waterRate"
        label="Đơn giá nước"
        hint="đ/người, đ cố định hoặc đ/m³ tuỳ cách tính"
        defaultValue={150000}
        required
      />

      {error && <p className="text-sm text-error-600 sm:col-span-2">{error}</p>}

      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" isLoading={isPending}>
          Tạo phòng
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Huỷ
        </Button>
      </div>
    </form>
  );
}
