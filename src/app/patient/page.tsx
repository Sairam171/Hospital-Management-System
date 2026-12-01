import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getRoleDashboardPath } from "@/lib/auth/rbac";
import { getOwnPatientProfileAction } from "@/actions/patient";
import { getDoctorsAction } from "@/actions/doctor";
import { getDepartmentsAction } from "@/actions/department";
import { getAppointmentsAction } from "@/actions/appointment";
import {
  getMedicalReportsAction,
  getPatientMedicalHistoryAction,
  getPrescriptionsAction,
} from "@/actions/medical-record";
import { DashboardShell } from "@/components/DashboardShell";
import { PatientPortalClient } from "@/components/patient/PatientPortalClient";

export const dynamic = "force-dynamic";

export default async function PatientDashboardPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "PATIENT") redirect(getRoleDashboardPath(user.role));

  const [
    profileRes,
    doctorsRes,
    departmentsRes,
    appointmentsRes,
    prescriptionsRes,
    reportsRes,
    historyRes,
  ] = await Promise.all([
    getOwnPatientProfileAction(),
    getDoctorsAction({ onlyActive: true }),
    getDepartmentsAction({ onlyActive: true }),
    getAppointmentsAction(),
    getPrescriptionsAction(),
    getMedicalReportsAction(),
    getPatientMedicalHistoryAction(undefined, "desc"),
  ]);

  if (!profileRes.success || !profileRes.data) {
    return (
      <DashboardShell
        user={user}
        title="Patient Portal"
        subtitle="Personal health record & specialist directory"
      >
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          Patient profile not found for this account. Please contact front desk.
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      user={user}
      title={`Welcome, ${profileRes.data.name}`}
      subtitle={`Medical Record Number: ${profileRes.data.mrn}`}
    >
      <PatientPortalClient
        initialProfile={profileRes.data}
        doctors={doctorsRes.data ?? []}
        departments={departmentsRes.data ?? []}
        initialAppointments={appointmentsRes.data ?? []}
        prescriptions={prescriptionsRes.data ?? []}
        reports={reportsRes.data ?? []}
        medicalHistory={historyRes.data ?? []}
      />
    </DashboardShell>
  );
}
