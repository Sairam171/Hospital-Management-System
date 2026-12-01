import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getRoleDashboardPath } from "@/lib/auth/rbac";
import { getAppointmentsAction } from "@/actions/appointment";
import { getDoctorsAction } from "@/actions/doctor";
import { getPatientsAction } from "@/actions/patient";
import { DashboardShell } from "@/components/DashboardShell";
import { AppointmentsManager } from "@/components/appointments/AppointmentsManager";

export const dynamic = "force-dynamic";

export default async function AdminAppointmentsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect(getRoleDashboardPath(user.role));

  const [appointmentsRes, doctorsRes, patientsRes] = await Promise.all([
    getAppointmentsAction(),
    getDoctorsAction({ onlyActive: true }),
    getPatientsAction({ status: "ACTIVE" }),
  ]);

  return (
    <DashboardShell
      user={user}
      title="Appointment Scheduling & Operations"
      subtitle="Conflict-free appointment management across all doctors, schedules, and departments."
    >
      <AppointmentsManager
        initialAppointments={appointmentsRes.data ?? []}
        doctors={doctorsRes.data ?? []}
        patients={patientsRes.data ?? []}
      />
    </DashboardShell>
  );
}
