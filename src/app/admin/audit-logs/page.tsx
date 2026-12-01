import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getRoleDashboardPath } from "@/lib/auth/rbac";
import { getAuditLogsAction } from "@/actions/audit";
import { DashboardShell } from "@/components/DashboardShell";
import { AuditLogsClient } from "@/components/admin/AuditLogsClient";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect(getRoleDashboardPath(user.role));

  const res = await getAuditLogsAction({ limit: 150 });

  return (
    <DashboardShell
      user={user}
      title="Security & Clinical Audit Logs"
      subtitle="Immutable trail of logins, clinical consultations, billing, payments, and administrative updates."
    >
      <AuditLogsClient initialLogs={res.data ?? []} />
    </DashboardShell>
  );
}
