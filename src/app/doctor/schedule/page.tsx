import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getRoleDashboardPath } from "@/lib/auth/rbac";
import {
  getDoctorLeavesAction,
  getDoctorSchedulesAction,
} from "@/actions/appointment";
import { DashboardShell } from "@/components/DashboardShell";
import { DoctorScheduleClient } from "@/components/doctor/DoctorScheduleClient";

export const dynamic = "force-dynamic";

export default async function DoctorSchedulePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "DOCTOR") redirect(getRoleDashboardPath(user.role));

  if (!user.doctorId) {
    redirect("/doctor");
  }

  const [schedulesRes, leavesRes] = await Promise.all([
    getDoctorSchedulesAction(user.doctorId),
    getDoctorLeavesAction(user.doctorId),
  ]);

  return (
    <DashboardShell
      user={user}
      title="Schedule & Leave Management"
      subtitle="Configure your weekly consultation slots, break windows, and leave dates."
    >
      <DoctorScheduleClient
        doctorId={user.doctorId}
        initialSchedules={schedulesRes.data ?? []}
        initialLeaves={leavesRes.data ?? []}
      />
    </DashboardShell>
  );
}
