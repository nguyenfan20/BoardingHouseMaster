import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/ui/empty-state";
import { DataList } from "@/components/ui/data-list";
import { PageHeader } from "@/components/ui/page-header";
import { NoRoomsIllustration } from "@/components/illustrations";

export const dynamic = "force-dynamic";

const WATER_CALC_LABEL_VI: Record<string, string> = {
  per_person: "/người",
  fixed: " cố định",
  per_m3: "/m³",
};

const vnd = (n: number) => `${n.toLocaleString("vi-VN")} đ`;

/** Bảng so sánh cấu hình các phòng (chỉ xem); sửa ở tab Cấu hình của từng phòng. */
export default async function AdminBillingConfigPage() {
  const supabase = await createClient();
  const [{ data: rooms }, { data: configs }] = await Promise.all([
    supabase.from("rooms").select("id, name").is("deleted_at", null).order("created_at", { ascending: true }),
    supabase.from("billing_config").select("*"),
  ]);
  const configByRoomId = new Map((configs ?? []).map((c) => [c.room_id, c]));
  const rows = (rooms ?? []).flatMap((room) => {
    const cfg = configByRoomId.get(room.id);
    if (!cfg) return [];
    const fees = Array.isArray(cfg.other_fees) ? (cfg.other_fees as { amount: number }[]) : [];
    return [{ ...room, cfg, feeCount: fees.length, feeTotal: fees.reduce((sum, f) => sum + (Number(f.amount) || 0), 0) }];
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Cấu hình tính tiền" description="So sánh đơn giá và ngày chốt của các phòng. Bấm vào tên phòng để sửa." />

      {rows.length === 0 ? (
        <EmptyState
          illustration={<NoRoomsIllustration />}
          title="Chưa có phòng nào"
          description="Thêm phòng ở trang Phòng trọ trước, cấu hình tính tiền sẽ tự tạo mặc định theo loại phòng."
        />
      ) : (
        <DataList
          caption="Cấu hình tính tiền các phòng"
          rows={rows}
          getKey={(r) => r.id}
          rowHref={(r) => `/rooms/${r.id}?tab=cau-hinh`}
          columns={[
            { header: "Phòng", cell: (r) => r.name },
            { header: "Giá điện", align: "right", cell: (r) => `${vnd(r.cfg.electricity_rate)}/kWh` },
            {
              header: "Thuế/Phụ thu",
              align: "right",
              cell: (r) =>
                r.cfg.electricity_tax_percent > 0
                  ? `Thuế ${r.cfg.electricity_tax_percent}%`
                  : r.cfg.dual_meter_surcharge_percent > 0
                    ? `Phụ thu ${r.cfg.dual_meter_surcharge_percent}%`
                    : "—",
            },
            { header: "Nước", align: "right", cell: (r) => `${vnd(r.cfg.water_rate)}${WATER_CALC_LABEL_VI[r.cfg.water_calc_type]}` },
            { header: "Chi phí khác", align: "right", cell: (r) => (r.feeCount > 0 ? `${vnd(r.feeTotal)} (${r.feeCount})` : "—") },
            { header: "Ngày chốt", align: "right", cell: (r) => `Ngày ${r.cfg.billing_day}` },
            { header: "Tự nhập chỉ số", cell: (r) => (r.cfg.allow_tenant_meter_input ? "Có" : "Không") },
          ]}
        />
      )}
    </div>
  );
}
