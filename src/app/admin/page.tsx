import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getRoleDashboardPath } from "@/lib/auth/rbac";
import {
  getAdminOverviewStatsAction,
  getUsersAction,
} from "@/actions/admin";
import { DashboardShell } from "@/components/DashboardShell";
import { AdminOverviewClient } from "@/components/admin/AdminOverviewClient";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect(getRoleDashboardPath(user.role));

  const [statsRes, usersRes] = await Promise.all([
    getAdminOverviewStatsAction(),
    getUsersAction(),
  ]);

  const stats = statsRes.data ?? {
    totalUsers: 0,
    totalPatients: 0,
    activePatients: 0,
    totalDoctors: 0,
    activeDoctors: 0,
    totalDepartments: 0,
    activeDepartments: 0,
    totalAppointments: 0,
    pendingAppointments: 0,
    completedAppointments: 0,
    cancelledAppointments: 0,
    totalRevenueINR: 0,
  };

  return (
    <DashboardShell
      user={user}
      title="Administrator Dashboard"
      subtitle="Hospital operations, directory oversight, and role-based user access control."
    >
      <AdminOverviewClient
        currentUserId={user.id}
        stats={stats}
        initialUsers={usersRes.data ?? []}
      />
    </DashboardShell>
  );
}
