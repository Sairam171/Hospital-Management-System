import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getRoleDashboardPath } from "@/lib/auth/rbac";
import { getPatientsAction } from "@/actions/patient";
import { getDoctorsAction } from "@/actions/doctor";
import { getDepartmentsAction } from "@/actions/department";
import { getAppointmentsAction } from "@/actions/appointment";
import { DashboardShell } from "@/components/DashboardShell";
import { ReceptionistPortalClient } from "@/components/receptionist/ReceptionistPortalClient";

export const dynamic = "force-dynamic";

export default async function ReceptionistDashboardPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "RECEPTIONIST") redirect(getRoleDashboardPath(user.role));

  const [patientsRes, doctorsRes, departmentsRes, appointmentsRes] =
    await Promise.all([
      getPatientsAction(),
      getDoctorsAction({ onlyActive: true }),
      getDepartmentsAction({ onlyActive: true }),
      getAppointmentsAction(),
    ]);

  return (
    <DashboardShell
      user={user}
      title="Front Desk & Reception Dashboard"
      subtitle="Register patients, manage appointments, check patients in, and view specialist availability."
    >
      <ReceptionistPortalClient
        patients={patientsRes.data ?? []}
        doctors={doctorsRes.data ?? []}
        departments={departmentsRes.data ?? []}
        appointments={appointmentsRes.data ?? []}
      />
    </DashboardShell>
  );
}
