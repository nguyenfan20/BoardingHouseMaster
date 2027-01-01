import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { FOCUS_RING } from "@/components/ui/styles";
import { cn } from "@/lib/utils";
import { NoRoomsIllustration } from "@/components/illustrations";

export const dynamic = "force-dynamic";

const WATER_CALC_LABEL_VI: Record<string, string> = {
  per_person: "Theo đầu người",
  fixed: "Cố định",
  per_m3: "Theo khối",
};

export default async function AdminBillingConfigPage() {
  const supabase = await createClient();
  const { data: rooms } = await supabase.from("rooms").select("id, name").is("deleted_at", null).order("created_at", { ascending: true });
  const { data: configs } = await supabase.from("billing_config").select("*");
  const configByRoomId = new Map((configs ?? []).map((c) => [c.room_id, c]));

  return (
    <div className="space-y-6">
      <PageHeader title="Cấu hình tính tiền" description="Đơn giá điện/nước áp dụng riêng cho từng phòng." />

      {!rooms || rooms.length === 0 ? (
        <EmptyState
          illustration={<NoRoomsIllustration />}
          title="Chưa có phòng nào"
          description="Thêm phòng ở trang Phòng trọ trước, cấu hình tính tiền sẽ tự tạo mặc định theo loại phòng."
        />
      ) : (
        <ul className="space-y-3">
          {rooms.map((room) => {
            const cfg = configByRoomId.get(room.id);
            return (
              <Card as="li" key={room.id} className="sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-neutral-900">{room.name}</span>
                  <Link
                    href={`/rooms/${room.id}?tab=cau-hinh`}
                    aria-label={`Sửa cấu hình ${room.name}`}
                    className={cn("rounded-xl px-1 text-sm font-medium text-brand-700 hover:text-brand-600", FOCUS_RING)}
                  >
                    Sửa
                  </Link>
                </div>
                {cfg && (
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-neutral-600 sm:grid-cols-4">
                    <dt>Giá điện</dt>
                    <dd className="text-neutral-900">{cfg.electricity_rate.toLocaleString("vi-VN")} đ/kWh</dd>
                    <dt>Thuế/Phụ thu điện</dt>
                    <dd className="text-neutral-900">
                      {cfg.electricity_tax_percent > 0
                        ? `Thuế ${cfg.electricity_tax_percent}%`
                        : cfg.dual_meter_surcharge_percent > 0
                          ? `Phụ thu ${cfg.dual_meter_surcharge_percent}%`
                          : "Không"}
                    </dd>
                    <dt>Tính nước</dt>
                    <dd className="text-neutral-900">{WATER_CALC_LABEL_VI[cfg.water_calc_type]}</dd>
                    <dt>Chi phí khác</dt>
                    <dd className="text-neutral-900">
                      {Array.isArray(cfg.other_fees) && cfg.other_fees.length > 0
                        ? `${(cfg.other_fees as { name: string; amount: number }[])
                            .reduce((sum, f) => sum + (Number(f.amount) || 0), 0)
                            .toLocaleString("vi-VN")} đ (${cfg.other_fees.length} mục)`
                        : "Không"}
                    </dd>
                    <dt>Ngày chốt tiền</dt>
                    <dd className="text-neutral-900">Ngày {cfg.billing_day} hằng tháng</dd>
                    <dt>Tenant tự nhập chỉ số</dt>
                    <dd className="text-neutral-900">{cfg.allow_tenant_meter_input ? "Có" : "Không"}</dd>
                  </dl>
                )}
              </Card>
            );
          })}
        </ul>
      )}
    </div>
  );
}
