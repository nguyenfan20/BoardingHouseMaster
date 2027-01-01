// Shell: .claude/skills/ui-design/references/components.md § Admin shell skeleton
// Khung chung cho mọi trang admin: route group (admin) và /notifications (khi role = admin).
// Không tự kiểm tra role — nơi dùng phải gọi requireRolePage/getCurrentProfile trước.
import { AdminNav } from "@/components/admin-nav";
import { AdminMobileMenu } from "@/components/admin-mobile-menu";
import { NotificationBell } from "@/components/notification-bell";
import { SignOutButton } from "@/components/sign-out-button";
import { LiveDateTime } from "@/components/live-date-time";
import { createClient } from "@/lib/supabase/server";
import type { AdminNavBadges } from "@/components/admin-nav";

/** Số đếm cho badge menu. Lỗi/thiếu quyền → 0, không làm sập shell. */
async function loadNavBadges(): Promise<AdminNavBadges> {
  try {
    const supabase = await createClient();
    const [{ count: unpaidInvoices }, { count: pendingFees }] = await Promise.all([
      supabase.from("invoices").select("id", { count: "exact", head: true }).eq("status", "unpaid"),
      supabase.from("extra_fees").select("id", { count: "exact", head: true }).in("status", ["pending", "declared"]),
    ]);
    return { unpaidInvoices: unpaidInvoices ?? 0, pendingFees: pendingFees ?? 0 };
  } catch {
    return { unpaidInvoices: 0, pendingFees: 0 };
  }
}

export async function AdminShell({
  userName,
  children,
}: {
  userName: string | null;
  children: React.ReactNode;
}) {
  const badges = await loadNavBadges();

  return (
    <div className="min-h-screen bg-neutral-50 md:flex">
      {/* sticky + h-screen: trang dài bao nhiêu thì sidebar vẫn cao đúng một màn hình; menu dài hơn thì tự cuộn. */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 overflow-y-auto border-r border-neutral-200 bg-white p-4 md:flex md:flex-col">
        <div className="mb-6 px-3 text-base font-semibold text-neutral-900">86A Nguyễn Duy</div>
        <AdminNav badges={badges} />
        <div className="mt-auto space-y-1 border-t border-neutral-200 pt-4">
          <p className="truncate px-3 text-sm text-neutral-600">{userName ?? "Admin"}</p>
          <SignOutButton />
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* z-20: trên các lớp z-10 trong trang; drawer mobile (fixed) nằm trong header này. */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-neutral-200 bg-white px-4 py-3 md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <AdminMobileMenu userName={userName ?? undefined} badges={badges} />
            <span className="truncate font-semibold text-neutral-900 md:hidden">86A Nguyễn Duy</span>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {/* Đồng hồ chỉ hiện ở md+, không chạy giây (issue #1). */}
            <div className="hidden md:block">
              <LiveDateTime showSeconds={false} />
            </div>
            <NotificationBell />
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
