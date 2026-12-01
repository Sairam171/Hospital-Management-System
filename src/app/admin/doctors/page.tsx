import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getRoleDashboardPath } from "@/lib/auth/rbac";
import { getDoctorsAction } from "@/actions/doctor";
import { getDepartmentsAction } from "@/actions/department";
import { DashboardShell } from "@/components/DashboardShell";
import { DoctorsManager } from "@/components/admin/DoctorsManager";

export const dynamic = "force-dynamic";

export default async function AdminDoctorsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect(getRoleDashboardPath(user.role));

  const [doctorsRes, departmentsRes] = await Promise.all([
    getDoctorsAction(),
    getDepartmentsAction(),
  ]);

  return (
    <DashboardShell
      user={user}
      title="Doctor Directory & Onboarding"
      subtitle="Onboard specialists, assign departments, configure consultation fees (₹), and manage active status."
    >
      <DoctorsManager
        initialDoctors={doctorsRes.data ?? []}
        departments={departmentsRes.data ?? []}
      />
    </DashboardShell>
  );
}
