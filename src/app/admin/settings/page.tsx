import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getRoleDashboardPath } from "@/lib/auth/rbac";
import { getSystemSettingsAction } from "@/actions/admin";
import { DashboardShell } from "@/components/DashboardShell";
import { SettingsClient } from "@/components/admin/SettingsClient";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect(getRoleDashboardPath(user.role));

  const res = await getSystemSettingsAction();

  return (
    <DashboardShell
      user={user}
      title="Hospital System Settings"
      subtitle="Configure hospital-wide tax rates, billing defaults, and operational rules."
    >
      <SettingsClient initialSettings={res.data ?? []} />
    </DashboardShell>
  );
}
