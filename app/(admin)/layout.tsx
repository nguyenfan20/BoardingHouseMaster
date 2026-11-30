import { requireRolePage } from "@/lib/auth";
import { AdminShell } from "@/components/admin-shell";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireRolePage("admin");

  return <AdminShell userName={profile.full_name}>{children}</AdminShell>;
}
