import { requireRolePage } from "@/lib/auth";
import { TenantShell } from "@/components/tenant-shell";

export default async function TenantLayout({ children }: { children: React.ReactNode }) {
  await requireRolePage("tenant");

  return <TenantShell>{children}</TenantShell>;
}
