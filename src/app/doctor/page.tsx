import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getRoleDashboardPath } from "@/lib/auth/rbac";
import { getOwnDoctorProfileAction } from "@/actions/doctor";
import { getAppointmentsAction } from "@/actions/appointment";
import { getPatientsAction } from "@/actions/patient";
import { getDepartmentsAction } from "@/actions/department";
import { DashboardShell } from "@/components/DashboardShell";
import { DoctorPortalClient } from "@/components/doctor/DoctorPortalClient";

export const dynamic = "force-dynamic";

export default async function DoctorDashboardPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "DOCTOR") redirect(getRoleDashboardPath(user.role));

  const [doctorRes, appointmentsRes, patientsRes, departmentsRes] =
    await Promise.all([
      getOwnDoctorProfileAction(),
      getAppointmentsAction(),
      getPatientsAction(),
      getDepartmentsAction({ onlyActive: true }),
    ]);

  if (!doctorRes.success || !doctorRes.data) {
    return (
      <DashboardShell
        user={user}
        title="Doctor Portal"
        subtitle="Clinical workspace"
      >
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          Doctor profile record not found for your account. Please contact Admin.
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      user={user}
      title={`Dr. ${doctorRes.data.name}`}
      subtitle={`${doctorRes.data.departmentName} • ${doctorRes.data.specialization}`}
    >
      <DoctorPortalClient
        doctor={doctorRes.data}
        initialAppointments={appointmentsRes.data ?? []}
        patients={patientsRes.data ?? []}
        departments={departmentsRes.data ?? []}
      />
    </DashboardShell>
  );
}
