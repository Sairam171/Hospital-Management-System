"use client";

import { useState } from "react";
import { BarChart3, Download, IndianRupee, TrendingUp } from "lucide-react";
import {
  exportAnalyticsCsvAction,
  type AnalyticsDashboardDTO,
} from "@/actions/report";
import { formatINR } from "@/lib/utils";

interface ReportsClientProps {
  analytics: AnalyticsDashboardDTO;
}

export function ReportsClient({ analytics }: ReportsClientProps) {
  const [downloading, setDownloading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const maxRev = Math.max(
    1,
    ...analytics.revenue14Days.map((d) => d.value)
  );
  const maxFoot = Math.max(
    1,
    ...analytics.footfall14Days.map((d) => d.value)
  );

  async function handleExport(
    kind: "REVENUE_14D" | "FOOTFALL_14D" | "DEPARTMENTS" | "BILLS"
  ) {
    setError(null);
    setDownloading(kind);
    const res = await exportAnalyticsCsvAction(kind);
    setDownloading(null);

    if (!res.success || !res.data) {
      setError(res.error ?? "Failed to export CSV");
      return;
    }

    const blob = new Blob([res.data.csvContent], { type: res.data.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = res.data.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Export Operational &amp; Financial Reports (CSV)
          </h2>
          <p className="text-xs text-slate-500">
            Download 14-day revenue, patient footfall, department analytics, or itemized bills
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["REVENUE_14D", "14-Day Revenue CSV"],
              ["FOOTFALL_14D", "14-Day Footfall CSV"],
              ["DEPARTMENTS", "Department Stats CSV"],
              ["BILLS", "All Bills CSV"],
            ] as const
          ).map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              disabled={Boolean(downloading)}
              onClick={() => void handleExport(kind)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-clinical-200 bg-clinical-50 px-3 py-1.5 text-xs font-semibold text-clinical-800 hover:bg-clinical-100 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {downloading === kind ? "Exporting..." : label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">
            Total Revenue Collected
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-700">
            {formatINR(analytics.totals.totalCollectedINR)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Billed: {formatINR(analytics.totals.totalBilledINR)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">
            Outstanding Receivables
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-700">
            {formatINR(analytics.totals.outstandingBalanceINR)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {analytics.totals.unpaidBillsCount} unpaid •{" "}
            {analytics.totals.partialBillsCount} partial
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">
            Appointment Breakdown
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {analytics.totals.totalAppointments}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {analytics.totals.completedAppointments} completed •{" "}
            {analytics.totals.pendingAppointments} pending •{" "}
            {analytics.totals.cancelledAppointments} cancelled
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">
            Clinical Capacity
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {analytics.totals.totalPatients} Patients
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {analytics.totals.totalDoctors} doctors •{" "}
            {analytics.totals.totalDepartments} departments
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <IndianRupee className="h-5 w-5 text-emerald-600" />
            <h3 className="text-base font-semibold text-slate-900">
              14-Day Revenue Report (INR)
            </h3>
          </div>
          <div className="mt-4 space-y-2">
            {analytics.revenue14Days.map((point) => (
              <div key={point.date} className="flex items-center gap-3 text-xs">
                <span className="w-24 shrink-0 font-mono text-slate-500">
                  {point.date}
                </span>
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{
                      width: `${Math.round((point.value / maxRev) * 100)}%`,
                    }}
                  />
                </div>
                <span className="w-28 shrink-0 text-right font-mono font-medium text-slate-800">
                  {formatINR(point.value)}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <TrendingUp className="h-5 w-5 text-clinical-600" />
            <h3 className="text-base font-semibold text-slate-900">
              14-Day Patient Footfall Report
            </h3>
          </div>
          <div className="mt-4 space-y-2">
            {analytics.footfall14Days.map((point) => (
              <div key={point.date} className="flex items-center gap-3 text-xs">
                <span className="w-24 shrink-0 font-mono text-slate-500">
                  {point.date}
                </span>
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-clinical-500"
                    style={{
                      width: `${Math.round((point.value / maxFoot) * 100)}%`,
                    }}
                  />
                </div>
                <span className="w-20 shrink-0 text-right font-mono font-medium text-slate-800">
                  {point.value} visits
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <BarChart3 className="h-5 w-5 text-clinical-600" />
            <h3 className="text-base font-semibold text-slate-900">
              Department-Wise Consultations &amp; Revenue
            </h3>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-semibold uppercase text-slate-500">
                  <th className="pb-3 pr-4">Department</th>
                  <th className="pb-3 pr-4">Doctors</th>
                  <th className="pb-3 pr-4">Total Appts</th>
                  <th className="pb-3 pr-4">Completed</th>
                  <th className="pb-3 text-right">Billed INR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.departmentStats.map((d) => (
                  <tr key={d.departmentId}>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">
                      {d.departmentName}{" "}
                      <span className="font-mono text-xs text-slate-400">
                        ({d.departmentCode})
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-xs">
                      {d.doctorCount}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-xs">
                      {d.totalAppointments}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-emerald-700">
                      {d.completedConsultations}
                    </td>
                    <td className="py-2.5 text-right font-mono text-xs font-semibold">
                      {formatINR(d.billedRevenueINR)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="border-b border-slate-100 pb-3 text-base font-semibold text-slate-900">
            Payment Method Mix
          </h3>
          <div className="mt-4 space-y-3">
            {analytics.paymentMethodBreakdown.map((pm) => (
              <div
                key={pm.method}
                className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-800">{pm.method}</p>
                  <p className="text-slate-500">{pm.count} payment(s)</p>
                </div>
                <span className="font-mono font-bold text-slate-900">
                  {formatINR(pm.totalINR)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
