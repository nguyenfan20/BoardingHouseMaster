// Shell: .claude/skills/ui-design/references/components.md § Tenant shell skeleton
// Khung chung cho mọi trang tenant: route group (tenant) và /notifications (khi role = tenant).
// Không tự kiểm tra role — nơi dùng phải gọi requireRolePage/getCurrentProfile trước.
import { NotificationBell } from "@/components/notification-bell";
import { TenantNav, TenantTopTabs } from "@/components/tenant-nav";
import { SignOutButton } from "@/components/sign-out-button";
import { getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/** Phòng có cho tenant tự nhập chỉ số không — quyết định có hiện mục "Chỉ số" trên menu. */
async function canInputMeter(): Promise<boolean> {
  try {
    const result = await getCurrentProfile();
    const roomId = result?.profile.room_id;
    if (!roomId) return false;
    const supabase = await createClient();
    const { data } = await supabase
      .from("billing_config")
      .select("allow_tenant_meter_input")
      .eq("room_id", roomId)
      .maybeSingle();
    return data?.allow_tenant_meter_input ?? false;
  } catch {
    // Lỗi đọc cấu hình: vẫn hiện mục — trang /meter-input tự báo nếu không được phép.
    return true;
  }
}

export async function TenantShell({ children }: { children: React.ReactNode }) {
  const showMeterInput = await canInputMeter();
  // Đã trả phòng (room_id = null) nhưng còn thuộc lượt thuê cũ → chỉ xem lại (docs/SCHEMA.md #14).
  const profile = await getCurrentProfile().catch(() => null);
  const movedOut = profile !== null && !profile.profile.room_id;

  return (
    <div className="min-h-screen bg-neutral-50 pb-20 md:pb-8 print:bg-white print:pb-0">
      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white/95 backdrop-blur-sm print:hidden">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
            </div>
            <span className="truncate text-base font-bold tracking-tight text-neutral-900">86A Nguyễn Duy</span>
          </div>
          {/* Mobile chỉ giữ chuông; "Đăng xuất" nằm ở trang Hồ sơ (issue #1). */}
          <div className="flex shrink-0 items-center gap-2">
            <NotificationBell />
            <div className="hidden md:block">
              <SignOutButton variant="inline" />
            </div>
          </div>
        </div>
        <div className="mx-auto max-w-2xl px-4 sm:px-6">
          <TenantTopTabs showMeterInput={showMeterInput} />
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-6 sm:px-6 print:max-w-none print:p-0">
        {movedOut && (
          <p role="status" className="mb-4 rounded-xl bg-neutral-100 px-4 py-3 text-sm text-neutral-700 print:hidden">
            Bạn đã trả phòng. Tài khoản chỉ còn dùng để xem lại hóa đơn và quyết toán của thời gian bạn ở.
          </p>
        )}
        {children}
      </main>

      <TenantNav showMeterInput={showMeterInput} />
    </div>
  );
}
