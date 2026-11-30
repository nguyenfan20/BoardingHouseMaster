import { getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getLandlordContacts, getRoommateNames } from "@/lib/people";
import { phoneLinks } from "@/lib/contact";
import { cn } from "@/lib/utils";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { FOCUS_RING } from "@/components/ui/styles";
import { SignOutButton } from "@/components/sign-out-button";
import { ProfileForm } from "./profile-form";
import { ChangePasswordForm } from "./change-password-form";

export const dynamic = "force-dynamic";

const LINK_BUTTON = cn(
  "inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors duration-150 ease-out sm:flex-none",
  FOCUS_RING
);

export default async function TenantProfilePage() {
  const result = await getCurrentProfile();
  const fullName = result?.profile.full_name ?? "";
  const phone = result?.profile.phone ?? "";
  const roomId = result?.profile.room_id ?? null;

  // Layout (tenant) đã requireRolePage("tenant") → được phép gọi lib/people (service role).
  const supabase = await createClient();
  const [{ data: room }, roommates, landlords] = await Promise.all([
    roomId ? supabase.from("rooms").select("name").eq("id", roomId).maybeSingle() : Promise.resolve({ data: null }),
    roomId && result ? getRoommateNames(roomId, result.user.id).catch(() => [] as string[]) : Promise.resolve([] as string[]),
    getLandlordContacts().catch(() => []),
  ]);
  const landlordsWithPhone = landlords
    .map((l) => ({ ...l, links: phoneLinks(l.phone) }))
    .filter((l) => l.links !== null);

  return (
    <div className="space-y-6">
      <PageHeader title="Hồ sơ của tôi" description="Phòng đang ở, liên hệ chủ nhà, thông tin cá nhân và mật khẩu." />

      <Card as="section">
        <CardHeader title="Phòng của tôi" className="mb-3" />
        {room ? (
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-neutral-600">Phòng</dt>
              <dd className="font-semibold text-neutral-900">{room.name}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="shrink-0 text-neutral-600">Ở cùng</dt>
              <dd className="text-right text-neutral-900">{roommates.length > 0 ? roommates.join(", ") : "Chỉ mình bạn"}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-neutral-600">Tài khoản chưa được gán phòng. Vui lòng liên hệ quản lý.</p>
        )}
      </Card>

      <Card as="section">
        <CardHeader title="Liên hệ chủ nhà" className="mb-3" />
        {landlordsWithPhone.length === 0 ? (
          <p className="text-sm text-neutral-600">Chủ nhà chưa cập nhật số điện thoại liên hệ.</p>
        ) : (
          <ul className="space-y-4">
            {landlordsWithPhone.map((l) => (
              <li key={l.links!.tel} className="space-y-3">
                <div className="text-sm">
                  <p className="font-semibold text-neutral-900">{l.fullName?.trim() || "Chủ nhà"}</p>
                  <p className="text-neutral-600">{l.links!.display}</p>
                </div>
                <div className="flex gap-2">
                  <a href={l.links!.tel} className={cn(LINK_BUTTON, "bg-brand-600 text-white hover:bg-brand-700")}>
                    <svg aria-hidden className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
                    </svg>
                    Gọi
                  </a>
                  <a
                    href={l.links!.zalo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(LINK_BUTTON, "border border-neutral-200 bg-white text-neutral-900 hover:bg-neutral-50")}
                  >
                    Nhắn Zalo
                  </a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card as="section">
        <CardHeader title="Thông tin cá nhân" className="mb-4" />
        <ProfileForm fullName={fullName} phone={phone} />
      </Card>

      <Card as="section">
        <CardHeader title="Đổi mật khẩu" className="mb-4" />
        <ChangePasswordForm />
      </Card>

      <Card as="section" className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-neutral-900">Đăng xuất</h2>
          <p className="mt-1 text-sm text-neutral-600">Thoát tài khoản trên thiết bị này.</p>
        </div>
        <div className="shrink-0">
          <SignOutButton variant="outline" />
        </div>
      </Card>
    </div>
  );
}
