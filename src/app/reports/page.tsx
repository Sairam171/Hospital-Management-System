import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getRoleDashboardPath } from "@/lib/auth/rbac";
import { getAnalyticsDashboardAction } from "@/actions/report";
import { DashboardShell } from "@/components/DashboardShell";
import { ReportsClient } from "@/components/reports/ReportsClient";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect(getRoleDashboardPath(user.role));

  const res = await getAnalyticsDashboardAction();
  const analytics = res.data ?? {
    totals: {
      totalPatients: 0,
      totalDoctors: 0,
      totalDepartments: 0,
      totalAppointments: 0,
      completedAppointments: 0,
      cancelledAppointments: 0,
      pendingAppointments: 0,
      totalBilledINR: 0,
      totalCollectedINR: 0,
      outstandingBalanceINR: 0,
      paidBillsCount: 0,
      partialBillsCount: 0,
      unpaidBillsCount: 0,
    },
    revenue14Days: [],
    footfall14Days: [],
    departmentStats: [],
    paymentMethodBreakdown: [],
  };

  return (
    <DashboardShell
      user={user}
      title="Revenue, Footfall & Department Analytics"
      subtitle="14-day financial and clinical operations intelligence with CSV export."
    >
      <ReportsClient analytics={analytics} />
    </DashboardShell>
  );
}
