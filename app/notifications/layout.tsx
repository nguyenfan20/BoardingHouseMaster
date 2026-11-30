// /notifications dùng chung cho cả 2 role nên nằm ngoài route group (admin)/(tenant);
// layout này chọn đúng shell theo role để không mất điều hướng (issue #3).
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { AdminShell } from "@/components/admin-shell";
import { TenantShell } from "@/components/tenant-shell";

export default async function NotificationsLayout({ children }: { children: React.ReactNode }) {
  const result = await getCurrentProfile();
  if (!result) redirect("/login");

  if (result.profile.role === "admin") {
    return <AdminShell userName={result.profile.full_name}>{children}</AdminShell>;
  }
  return <TenantShell>{children}</TenantShell>;
}
