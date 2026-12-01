import { notFound } from "next/navigation";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { formatDateTimeLabel } from "@/lib/utils";
import { Card, CardHeader } from "@/components/ui/card";
import { DataList } from "@/components/ui/data-list";
import { PageHeader } from "@/components/ui/page-header";
import type { WaterCalcType } from "@/types";
import { InviteManager } from "./invite-manager";
import { GenerateInvoiceSection } from "./generate-invoice-section";
import { MeterReadingSection } from "./meter-reading-section";

export const dynamic = "force-dynamic";

export default async function RoomDetailPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  const supabase = await createClient();

  const [
    { data: room },
    { data: config },
    { data: invites },
    { data: invoices },
    { data: accounts },
    { data: meterReadings },
    { data: waterReadings },
  ] = await Promise.all([
    supabase.from("rooms").select("*").eq("id", roomId).single(),
    supabase
      .from("billing_config")
      .select("billing_day, has_dual_meter, water_calc_type, allow_tenant_meter_input")
      .eq("room_id", roomId)
      .maybeSingle(),
    supabase
      .from("room_invites")
      .select("*")
      .eq("room_id", roomId)
      .order("created_at", { ascending: false }),
    supabase
      .from("invoices")
      .select("*")
      .eq("room_id", roomId)
      .order("month", { ascending: false }),
    supabase
      .from("users")
      .select("id, full_name, phone, created_at")
      .eq("room_id", roomId)
      .order("created_at", { ascending: true }),
    supabase
      .from("meter_readings")
      .select("*")
      .eq("room_id", roomId)
      .order("month", { ascending: false })
      .limit(36), // 2 dòng/tháng nếu 2 đồng hồ → 36 đủ 12 tháng
    supabase
      .from("water_readings")
      .select("*")
      .eq("room_id", roomId)
      .order("month", { ascending: false })
      .limit(12),
  ]);

  if (!room) notFound();

  // Email nằm ở `auth.users`, không có trong bảng `users` — lấy qua Admin API bằng service-role
  // client. Trang này đã nằm sau `requireRolePage("admin")` của layout (docs/RLS.md § Lưu ý
  // triển khai). Lỗi ở đây không được làm sập trang: thiếu email thì hiển thị "—".
  const emailById = new Map<string, string>();
  if (accounts && accounts.length > 0) {
    try {
      const { data: authUsers } = await createServiceRoleClient().auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });
      for (const u of authUsers?.users ?? []) {
        if (u.email) emailById.set(u.id, u.email);
      }
    } catch {
      // Bỏ qua — vẫn hiển thị tên/điện thoại từ bảng `users`.
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/rooms", label: "Danh sách phòng" }}
        title={room.name}
        description={`${room.num_occupants} người · ${room.base_price.toLocaleString("vi-VN")} đ/tháng`}
      />

      <Card as="section">
        <CardHeader
          title="Chỉ số điện / nước"
          description={
            <>
              Admin luôn nhập/sửa được chỉ số ở đây, kể cả khi phòng KHÔNG bật “Cho phép tenant tự nhập
              chỉ số”. Phải có chỉ số của tháng trước khi tạo hóa đơn.
              {config?.allow_tenant_meter_input
                ? " Phòng này đang cho tenant tự nhập, nên số ở đây có thể do tenant khai."
                : " Phòng này đang tắt quyền tự nhập của tenant."}
            </>
          }
        />
        <MeterReadingSection
          roomId={roomId}
          billingDay={config?.billing_day ?? 1}
          hasDualMeter={config?.has_dual_meter ?? false}
          waterCalcType={(config?.water_calc_type ?? "per_person") as WaterCalcType}
          meterReadings={meterReadings ?? []}
          waterReadings={waterReadings ?? []}
        />
      </Card>

      <Card as="section">
        <CardHeader
          title="Hóa đơn"
          description="Cần có đủ chỉ số điện (và nước nếu tính theo khối) của tháng trước khi tạo. Phụ phí phát sinh nếu được duyệt sau khi hóa đơn đã thanh toán sẽ tự động chuyển sang hóa đơn tháng tiếp theo."
        />
        <GenerateInvoiceSection roomId={roomId} roomName={room.name} billingDay={config?.billing_day ?? 1} invoices={invoices ?? []} />
      </Card>

      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-neutral-900">Tài khoản đã đăng ký</h2>
          <p className="mt-1 text-sm text-neutral-600">
            Các tài khoản tenant đang gắn với phòng này (đăng ký qua link mời). Một phòng có thể có
            nhiều tài khoản.
          </p>
        </div>

        {!accounts || accounts.length === 0 ? (
          <Card>
            <p className="text-sm text-neutral-500">Chưa có tài khoản nào — tạo link đăng ký ở mục bên dưới.</p>
          </Card>
        ) : (
          <DataList
            caption="Tài khoản tenant của phòng"
            rows={accounts}
            getKey={(acc) => acc.id}
            columns={[
              { header: "Họ tên", cell: (acc) => acc.full_name ?? "Chưa đặt tên" },
              { header: "Email", cell: (acc) => <span className="break-all">{emailById.get(acc.id) ?? "—"}</span> },
              { header: "Điện thoại", cell: (acc) => acc.phone ?? "—" },
              { header: "Đăng ký lúc", cell: (acc) => formatDateTimeLabel(acc.created_at) },
            ]}
          />
        )}
      </section>

      <Card as="section">
        <CardHeader
          title="Link đăng ký tài khoản cho tenant"
          description="Tạo link để tenant tự đăng ký email/mật khẩu — mỗi link dùng được 1 lần và hết hạn sau 7 ngày."
        />
        <InviteManager roomId={roomId} initialInvites={invites ?? []} />
      </Card>
    </div>
  );
}
