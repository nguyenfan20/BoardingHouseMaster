import { createClient } from "@/lib/supabase/server";
import { DataList } from "@/components/ui/data-list";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { NoInvitesIllustration } from "@/components/illustrations";
import { formatDateTimeLabel } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Đăng ký gửi xe cũ hơn mốc này bị xoá tự động (xem docs/SCHEMA.md § parking_requests). */
const RETENTION_DAYS = 30;

export default async function AdminParkingRequestsPage() {
  const supabase = await createClient();
  const now = Date.now();
  const cutoffIso = new Date(now - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();

  // ponytail: dọn theo kiểu lazy mỗi lần admin mở trang này — đủ cho nhà trọ 1 admin, không cần
  // pg_cron/job chạy nền. Nếu sau này cần xoá đúng hạn kể cả khi không ai mở trang thì chuyển
  // sang pg_cron trong migration. RLS cho phép admin xoá mọi dòng (docs/RLS.md).
  await supabase.from("parking_requests").delete().lt("scheduled_at", cutoffIso);

  const nowIso = new Date(now).toISOString();
  const columns = "id, plate_number, scheduled_at, note, room_id";
  const [{ data: upcoming }, { data: past }, { data: rooms }] = await Promise.all([
    supabase.from("parking_requests").select(columns).gte("scheduled_at", nowIso).order("scheduled_at", { ascending: true }),
    supabase.from("parking_requests").select(columns).lt("scheduled_at", nowIso).order("scheduled_at", { ascending: false }).limit(100),
    supabase.from("rooms").select("id, name"),
  ]);
  const roomNameById = new Map((rooms ?? []).map((r) => [r.id, r.name]));

  return (
    <div className="space-y-6">
      <PageHeader title="Gửi xe" description={`Người thuê đăng ký trước biển số và giờ xe đi. Đăng ký quá ${RETENTION_DAYS} ngày được xoá tự động.`} />

      {!upcoming?.length && !past?.length ? (
        <EmptyState
          illustration={<NoInvitesIllustration />}
          title="Chưa có đăng ký nào"
          description="Đăng ký gửi xe của người thuê sẽ hiện ở đây."
        />
      ) : (
        <>
          <ParkingSection title="Sắp tới" empty="Không có đăng ký nào sắp tới." rows={upcoming ?? []} roomNameById={roomNameById} />
          <ParkingSection title="Đã qua" empty="Chưa có đăng ký nào đã qua." rows={past ?? []} roomNameById={roomNameById} />
        </>
      )}
    </div>
  );
}

interface ParkingRow {
  id: string;
  plate_number: string;
  scheduled_at: string;
  note: string | null;
  room_id: string;
}

function ParkingSection({
  title,
  empty,
  rows,
  roomNameById,
}: {
  title: string;
  empty: string;
  rows: ParkingRow[];
  roomNameById: Map<string, string>;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold text-neutral-900">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-neutral-600">{empty}</p>
      ) : (
        <DataList
          caption={`Đăng ký gửi xe: ${title}`}
          rows={rows}
          getKey={(r) => r.id}
          columns={[
            { header: "Biển số", cell: (r) => r.plate_number },
            { header: "Phòng", cell: (r) => roomNameById.get(r.room_id) ?? "Phòng đã xoá" },
            { header: "Giờ xe đi", cell: (r) => formatDateTimeLabel(r.scheduled_at) },
            { header: "Ghi chú", cell: (r) => r.note ?? "—" },
          ]}
        />
      )}
    </section>
  );
}
