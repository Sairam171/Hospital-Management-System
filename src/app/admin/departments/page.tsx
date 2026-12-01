import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getRoleDashboardPath } from "@/lib/auth/rbac";
import { getDepartmentsAction } from "@/actions/department";
import { DashboardShell } from "@/components/DashboardShell";
import { DepartmentsManager } from "@/components/admin/DepartmentsManager";

export const dynamic = "force-dynamic";

export default async function AdminDepartmentsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect(getRoleDashboardPath(user.role));

  const res = await getDepartmentsAction();

  return (
    <DashboardShell
      user={user}
      title="Department Management"
      subtitle="Create, update, and govern clinical departments with active-doctor deletion protection."
    >
      <DepartmentsManager initialDepartments={res.data ?? []} />
    </DashboardShell>
  );
}
