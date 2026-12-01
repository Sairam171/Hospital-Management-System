import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getBillsAction } from "@/actions/billing";
import { getPatientsAction } from "@/actions/patient";
import { getDoctorsAction } from "@/actions/doctor";
import { DashboardShell } from "@/components/DashboardShell";
import { BillingClient } from "@/components/billing/BillingClient";

export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const [billsRes, patientsRes, doctorsRes] = await Promise.all([
    getBillsAction(),
    user.role === "ADMIN" || user.role === "RECEPTIONIST"
      ? getPatientsAction({ status: "ACTIVE" })
      : Promise.resolve({ success: true, data: [] }),
    user.role === "ADMIN" || user.role === "RECEPTIONIST"
      ? getDoctorsAction({ onlyActive: true })
      : Promise.resolve({ success: true, data: [] }),
  ]);

  return (
    <DashboardShell
      user={user}
      title="Billing, Payments & Printable Invoices"
      subtitle="Automated INR consultation billing with 5% GST, partial/full payments, and tax invoices."
    >
      <BillingClient
        role={user.role}
        initialBills={billsRes.data ?? []}
        patients={patientsRes.data ?? []}
        doctors={doctorsRes.data ?? []}
      />
    </DashboardShell>
  );
}
