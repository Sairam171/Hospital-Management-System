import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getRoleDashboardPath } from "@/lib/auth/rbac";
import { getPatientsAction } from "@/actions/patient";
import { DashboardShell } from "@/components/DashboardShell";
import { PatientsManager } from "@/components/admin/PatientsManager";

export const dynamic = "force-dynamic";

export default async function AdminPatientsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect(getRoleDashboardPath(user.role));

  const res = await getPatientsAction();

  return (
    <DashboardShell
      user={user}
      title="Patient Directory & Management"
      subtitle="Register patients, update demographic/clinical records, and manage portal access."
    >
      <PatientsManager initialPatients={res.data ?? []} allowToggleActive />
    </DashboardShell>
  );
}
