import { notFound } from "next/navigation";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import Link from "next/link";
import { cn, formatDateTimeLabel, formatMonthLabel } from "@/lib/utils";
import { billingMonthFor, vietnamToday } from "@/lib/billing/billing-cycle";
import { StartTenancyDialog } from "./start-tenancy-dialog";
import { SettleTenancyDialog } from "./settle-tenancy-dialog";
import { DepositEditor } from "./deposit-editor";
import { CreditsEditor } from "../../closing/credits-editor";
import { carryOutOf } from "@/lib/billing/credits";

/** "2026-12-20" → "20/12/2026". */
function formatIsoDateVn(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
import { StatusBadge } from "@/components/ui/badge";
import { FOCUS_RING } from "@/components/ui/styles";
import { BillingConfigForm } from "../../billing-config/[roomId]/billing-config-form";
import { MarkPaidButton } from "../../room-invoices/mark-paid-button";
import { RoomInfoForm } from "./room-info-form";
import { RoomActiveToggle } from "./room-active-toggle";
import { RemoveTenantButton } from "./remove-tenant-button";
import { Card, CardHeader } from "@/components/ui/card";
import { DataList } from "@/components/ui/data-list";
import { PageHeader } from "@/components/ui/page-header";
import type { WaterCalcType } from "@/types";
import { InviteManager } from "./invite-manager";
import { GenerateInvoiceSection } from "./generate-invoice-section";
import { MeterReadingSection } from "./meter-reading-section";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "ky-nay", label: "Kỳ này" },
  { key: "hoa-don", label: "Hóa đơn" },
  { key: "nguoi-thue", label: "Người thuê" },
  { key: "cau-hinh", label: "Cấu hình" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const ROOM_TYPE_LABEL_VI: Record<string, string> = {
  normal: "Phòng thường (1 đồng hồ)",
  dual_meter: "Phòng 2 đồng hồ",
  mat_bang: "Mặt bằng (2 đồng hồ, phụ thu)",
};

export default async function RoomDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ roomId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { roomId } = await params;
  const { tab: tabParam } = await searchParams;
  const tab: TabKey = TABS.some((t) => t.key === tabParam) ? (tabParam as TabKey) : "ky-nay";
  const supabase = await createClient();

  const [
    { data: room },
    { data: config },
    { data: invites },
    { data: invoices },
    { data: accounts },
    { data: meterReadings },
    { data: waterReadings },
    { data: tenancies },
    { data: approvedFees },
    { data: roomCredits },
  ] = await Promise.all([
    supabase.from("rooms").select("*").eq("id", roomId).single(),
    supabase
      .from("billing_config")
      .select("*")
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
      .eq("role", "tenant")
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
    // Lượt thuê của phòng, mới nhất trước (docs/SCHEMA.md Quyết định #14).
    supabase.from("tenancies").select("*").eq("room_id", roomId).order("start_month", { ascending: false }),
    supabase
      .from("extra_fees")
      .select("id, fee_name, amount, note, status, month, invoice_id")
      .eq("room_id", roomId)
      .eq("status", "approved"),
    supabase.from("invoice_credits").select("id, month, name, amount").eq("room_id", roomId).order("created_at"),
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

  const billingDay = config?.billing_day ?? 1;
  const currentMonth = billingMonthFor(billingDay);
  const currentInvoice = (invoices ?? []).find((inv) => inv.month === currentMonth);
  const activeTenancy = (tenancies ?? []).find((t) => !t.end_month) ?? null;
  const pastTenancies = (tenancies ?? []).filter((t) => !!t.end_month);
  const lastEndMonth = pastTenancies[0]?.end_month ?? null;
  const todayVn = (() => {
    const d = vietnamToday();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  })();
  const meterKeys = config
    ? ([
        ...(config.has_dual_meter ? (["indoor", "outdoor"] as const) : (["single"] as const)),
        ...(config.water_calc_type === "per_m3" ? (["water"] as const) : []),
      ] as ("single" | "indoor" | "outdoor" | "water")[])
    : [];
  const settleReadings = [
    ...(meterReadings ?? []).map((r) => ({
      key: r.meter_type as "single" | "indoor" | "outdoor",
      month: r.month,
      old_index: r.old_index,
      new_index: r.new_index,
    })),
    ...(waterReadings ?? []).map((r) => ({ key: "water" as const, month: r.month, old_index: r.old_index, new_index: r.new_index })),
  ];
  const settlementInvoiceById = new Map((invoices ?? []).map((inv) => [inv.id, inv]));
  // Khoản trừ cho tenant (docs/BILLING.md § 5b): kỳ hiện tại + phần chuyển từ kỳ trước cùng lượt thuê.
  const tenancyInvoiceCarries = activeTenancy
    ? (invoices ?? [])
        .filter((inv) => inv.tenancy_id === activeTenancy.id)
        .map((inv) => ({ month: inv.month, carryOut: carryOutOf(inv.breakdown) }))
    : [];
  const currentCarryIn =
    [...tenancyInvoiceCarries].sort((a, b) => b.month.localeCompare(a.month)).find((c) => c.month < currentMonth)?.carryOut ?? 0;
  const currentCredits = (roomCredits ?? [])
    .filter((c) => c.month === currentMonth)
    .map((c) => ({ id: c.id, name: c.name, amount: Number(c.amount) }));
  const canEditCurrentCredits = activeTenancy !== null && currentMonth >= activeTenancy.start_month;

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/rooms", label: "Danh sách phòng" }}
        title={room.name}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusBadge status={room.is_active ? "active" : "expired"}>{room.is_active ? "Đang hoạt động" : "Ngưng"}</StatusBadge>
            <StatusBadge status={activeTenancy ? "active" : "used"}>{activeTenancy ? "Đang cho thuê" : "Phòng trống"}</StatusBadge>
            <span>
              {accounts?.length ?? 0} người thuê · {room.base_price.toLocaleString("vi-VN")} đ/tháng · chốt ngày {billingDay}
            </span>
          </span>
        }
        action={
          room.is_active &&
          (!activeTenancy ? (
            config && (
              <StartTenancyDialog
                roomId={roomId}
                roomName={room.name}
                basePrice={room.base_price}
                billingDay={billingDay}
                lastEndMonth={lastEndMonth}
                today={todayVn}
              />
            )
          ) : currentMonth < activeTenancy.start_month ? null : currentInvoice ? (
            currentInvoice.status === "unpaid" && (
              <MarkPaidButton
                invoiceId={currentInvoice.id}
                roomName={room.name}
                month={currentInvoice.month}
                totalAmount={currentInvoice.total_amount}
                variant="primary"
                isSettlement={currentInvoice.kind === "settlement"}
              />
            )
          ) : (
            <Link
              href={`/rooms/${roomId}?tab=ky-nay`}
              className={cn(
                "inline-flex min-h-10 items-center justify-center rounded-xl bg-brand-600 px-4 text-sm font-medium text-white transition-colors duration-150 ease-out hover:bg-brand-700",
                FOCUS_RING
              )}
            >
              Chốt kỳ {formatMonthLabel(currentMonth)}
            </Link>
          ))
        }
      />

      {/* Tab qua query string (?tab=) — link được, không cần JS; chỉ render tab đang mở. */}
      <nav aria-label="Mục của phòng" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <ul className="flex min-w-max gap-1 border-b border-neutral-200">
          {TABS.map((t) => {
            const active = t.key === tab;
            return (
              <li key={t.key}>
                <Link
                  href={`/rooms/${roomId}?tab=${t.key}`}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "-mb-px inline-flex min-h-10 items-center border-b-2 px-3 text-sm font-medium transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500",
                    active
                      ? "border-brand-600 text-brand-700"
                      : "border-transparent text-neutral-600 hover:border-neutral-300 hover:text-neutral-900"
                  )}
                >
                  {t.label}
                  {t.key === "nguoi-thue" && ` (${accounts?.length ?? 0})`}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {tab === "ky-nay" && (
        <>
          <Card as="section">
            <CardHeader
              title={`Chỉ số điện / nước`}
              description={
                <>
                  Phải có chỉ số của tháng trước khi tạo hóa đơn. Nhập nhiều phòng cùng lúc ở{" "}
                  <Link href="/closing" className="font-medium text-brand-700 hover:text-brand-600">
                    Chốt tháng
                  </Link>
                  .
                  {config?.allow_tenant_meter_input
                    ? " Phòng này đang cho tenant tự nhập, nên số ở đây có thể do tenant khai."
                    : " Phòng này đang tắt quyền tự nhập của tenant."}
                </>
              }
            />
            <MeterReadingSection
              roomId={roomId}
              billingDay={billingDay}
              hasDualMeter={config?.has_dual_meter ?? false}
              waterCalcType={(config?.water_calc_type ?? "per_person") as WaterCalcType}
              meterReadings={meterReadings ?? []}
              waterReadings={waterReadings ?? []}
            />
          </Card>

          {canEditCurrentCredits && (
            <Card as="section">
              <CardHeader
                title={`Khoản trừ cho tenant · kỳ ${formatMonthLabel(currentMonth)}`}
                description="Tiền quản lý thiếu người thuê (VD họ ứng tiền sửa chữa) — trừ vào hóa đơn kỳ này; trừ không hết thì tự trừ tiếp kỳ sau."
              />
              <CreditsEditor
                roomId={roomId}
                month={currentMonth}
                credits={currentCredits}
                carryIn={currentCarryIn}
                lockedReason={
                  currentInvoice && currentInvoice.status === "paid" && currentInvoice.total_amount > 0
                    ? `Hóa đơn kỳ ${formatMonthLabel(currentMonth)} đã thu tiền — không đổi khoản trừ được nữa.`
                    : null
                }
              />
            </Card>
          )}

          <Card as="section">
            <CardHeader
              title="Tạo hóa đơn"
              description="Cần có đủ chỉ số điện (và nước nếu tính theo khối) của tháng trước khi tạo. Phụ phí phát sinh nếu được duyệt sau khi hóa đơn đã thanh toán sẽ tự động chuyển sang hóa đơn tháng tiếp theo."
            />
            <GenerateInvoiceSection
              roomId={roomId}
              roomName={room.name}
              billingDay={billingDay}
              invoices={invoices ?? []}
              section="generate"
            />
          </Card>
        </>
      )}

      {tab === "hoa-don" && (
        <Card as="section">
          <CardHeader title="Hóa đơn của phòng" />
          <GenerateInvoiceSection
            roomId={roomId}
            roomName={room.name}
            billingDay={billingDay}
            invoices={invoices ?? []}
            section="list"
          />
        </Card>
      )}

      {tab === "nguoi-thue" && (
        <>
          {/* Lượt thuê hiện tại: ngày vào, kỳ đầu, cọc, Trả phòng */}
          <Card as="section">
            {activeTenancy ? (
              <>
                <CardHeader
                  title="Lượt thuê hiện tại"
                  action={
                    config && (
                      <SettleTenancyDialog
                        tenancyId={activeTenancy.id}
                        roomName={room.name}
                        billingDay={billingDay}
                        today={todayVn}
                        moveInDate={activeTenancy.move_in_date}
                        startMonth={activeTenancy.start_month}
                        room={{ base_price: room.base_price, num_occupants: room.num_occupants }}
                        config={config}
                        meters={meterKeys}
                        readings={settleReadings}
                        approvedFees={approvedFees ?? []}
                        roomInvoices={(invoices ?? []).map((i) => ({ id: i.id, month: i.month, status: i.status }))}
                        tenancyUnpaid={(invoices ?? [])
                          .filter((i) => i.tenancy_id === activeTenancy.id && i.status === "unpaid")
                          .map((i) => ({ id: i.id, month: i.month, amount: i.total_amount }))}
                        credits={(roomCredits ?? []).map((c) => ({ month: c.month, name: c.name, amount: Number(c.amount) }))}
                        tenancyInvoiceCarries={tenancyInvoiceCarries}
                        depositAmount={activeTenancy.deposit_amount}
                        depositMonths={activeTenancy.deposit_months}
                      />
                    )
                  }
                />
                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-neutral-600">Vào ở</dt>
                    <dd className="font-medium text-neutral-900">{formatIsoDateVn(activeTenancy.move_in_date)}</dd>
                  </div>
                  <div>
                    <dt className="text-neutral-600">Kỳ hóa đơn đầu</dt>
                    <dd className="font-medium text-neutral-900">{formatMonthLabel(activeTenancy.start_month)}</dd>
                  </div>
                  <div>
                    <dt className="text-neutral-600">Tiền cọc</dt>
                    <dd className="font-medium text-neutral-900">
                      {activeTenancy.deposit_amount === null
                        ? "Chưa nhập"
                        : `${activeTenancy.deposit_amount.toLocaleString("vi-VN")} đ (${activeTenancy.deposit_months} tháng)`}
                    </dd>
                  </div>
                </dl>
                <div className="mt-4 space-y-2">
                  <p className="text-sm text-neutral-600">
                    {activeTenancy.deposit_amount === null
                      ? "Lượt thuê tạo từ dữ liệu cũ nên chưa có tiền cọc — chọn số tháng cọc (theo giá phòng hiện tại):"
                      : "Đổi số tháng cọc:"}
                  </p>
                  <DepositEditor tenancyId={activeTenancy.id} basePrice={room.base_price} depositMonths={activeTenancy.deposit_months} />
                </div>
              </>
            ) : (
              <CardHeader
                className="mb-0"
                title="Phòng đang trống"
                description="Bấm “Nhận phòng” khi có người thuê mới (ngày vào, cọc 1 hoặc 2 tháng), rồi tạo link để họ đăng ký tài khoản."
                action={
                  room.is_active &&
                  config && (
                    <StartTenancyDialog
                      roomId={roomId}
                      roomName={room.name}
                      basePrice={room.base_price}
                      billingDay={billingDay}
                      lastEndMonth={lastEndMonth}
                      today={todayVn}
                    />
                  )
                }
              />
            )}
          </Card>

          <section className="space-y-3">
            <div>
              <h2 className="text-base font-semibold text-neutral-900">Tài khoản đã đăng ký</h2>
              <p className="mt-1 text-sm text-neutral-600">
                Tài khoản tenant đang ở phòng này (đăng ký qua link mời). Một người rời đi mà phòng vẫn còn người ở thì “Gỡ khỏi phòng”; cả phòng trả thì dùng “Trả phòng” ở trên để quyết toán cọc.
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
                rowAction={(acc) => (
                  <RemoveTenantButton userId={acc.id} roomId={roomId} name={acc.full_name?.trim() || "người này"} />
                )}
              />
            )}
          </section>

          <Card as="section">
            <CardHeader
              title="Link đăng ký tài khoản cho tenant"
              description="Tạo link để tenant tự đăng ký email/mật khẩu — mỗi link dùng được 1 lần và hết hạn sau 7 ngày."
            />
            <InviteManager roomId={roomId} initialInvites={invites ?? []} canInvite={activeTenancy !== null} />
          </Card>

          {pastTenancies.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-base font-semibold text-neutral-900">Lượt thuê trước</h2>
              <ul className="space-y-2">
                {pastTenancies.map((t) => {
                  const settlementInvoice = t.settlement_invoice_id ? settlementInvoiceById.get(t.settlement_invoice_id) : undefined;
                  return (
                    <li
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-medium text-neutral-900">
                          {formatIsoDateVn(t.move_in_date)} → {t.move_out_date ? formatIsoDateVn(t.move_out_date) : "—"}
                        </p>
                        <p className="text-xs text-neutral-500">
                          Kỳ {formatMonthLabel(t.start_month)} – {t.end_month ? formatMonthLabel(t.end_month) : "—"}
                          {t.deposit_amount !== null && ` · cọc ${t.deposit_amount.toLocaleString("vi-VN")} đ`}
                        </p>
                      </div>
                      {settlementInvoice && (
                        <Link
                          href={`/room-invoices/${settlementInvoice.id}`}
                          className={cn("inline-flex min-h-10 items-center rounded-xl font-medium text-brand-700 hover:text-brand-600", FOCUS_RING)}
                        >
                          Xem quyết toán
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}

      {tab === "cau-hinh" && (
        <>
          <Card as="section">
            <CardHeader title="Thông tin phòng" />
            <RoomInfoForm
              roomId={roomId}
              name={room.name}
              basePrice={room.base_price}
              numOccupants={room.num_occupants}
              roomTypeLabel={ROOM_TYPE_LABEL_VI[room.room_type] ?? room.room_type}
            />
          </Card>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-neutral-900">Cấu hình tính tiền</h2>
            {config ? (
              <BillingConfigForm roomId={roomId} config={config} />
            ) : (
              <Card>
                <p className="text-sm text-neutral-600">Phòng chưa có cấu hình tính tiền.</p>
              </Card>
            )}
          </section>

          <Card as="section" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-neutral-900">{room.is_active ? "Ngưng phòng" : "Phòng đang ngưng"}</h2>
              <p className="mt-1 text-sm text-neutral-600">
                {room.is_active
                  ? "Phòng ngưng sẽ ẩn khỏi Tổng quan, Chốt tháng và không được tạo hóa đơn tự động. Cần gỡ hết người thuê trước."
                  : "Mở lại để phòng hiện ở Tổng quan, Chốt tháng và được tạo hóa đơn tự động."}
              </p>
            </div>
            <div className="shrink-0">
              <RoomActiveToggle roomId={roomId} roomName={room.name} isActive={room.is_active} />
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
