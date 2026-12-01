"use server";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/rbac";
import type { ActionResult } from "@/types";

export interface DailyMetricPoint {
  date: string;
  value: number;
}

export interface DepartmentAnalyticsRow {
  departmentId: string;
  departmentName: string;
  departmentCode: string;
  doctorCount: number;
  totalAppointments: number;
  completedConsultations: number;
  billedRevenueINR: number;
}

export interface AnalyticsDashboardDTO {
  totals: {
    totalPatients: number;
    totalDoctors: number;
    totalDepartments: number;
    totalAppointments: number;
    completedAppointments: number;
    cancelledAppointments: number;
    pendingAppointments: number;
    totalBilledINR: number;
    totalCollectedINR: number;
    outstandingBalanceINR: number;
    paidBillsCount: number;
    partialBillsCount: number;
    unpaidBillsCount: number;
  };
  revenue14Days: DailyMetricPoint[];
  footfall14Days: DailyMetricPoint[];
  departmentStats: DepartmentAnalyticsRow[];
  paymentMethodBreakdown: Array<{
    method: string;
    count: number;
    totalINR: number;
  }>;
}

function buildLast14DayKeys(): string[] {
  const keys: string[] = [];
  const today = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(
      Date.UTC(
        today.getUTCFullYear(),
        today.getUTCMonth(),
        today.getUTCDate() - i
      )
    );
    keys.push(d.toISOString().slice(0, 10));
  }
  return keys;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function getAnalyticsDashboardAction(): Promise<
  ActionResult<AnalyticsDashboardDTO>
> {
  try {
    await requireRole(["ADMIN"]);

    const dayKeys = buildLast14DayKeys();
    const start14d = new Date(`${dayKeys[0]}T00:00:00.000Z`);

    const [
      totalPatients,
      totalDoctors,
      totalDepartments,
      totalAppointments,
      completedAppointments,
      cancelledAppointments,
      pendingAppointments,
      billAgg,
      paidBillsCount,
      partialBillsCount,
      unpaidBillsCount,
      recentPayments,
      recentAppointments,
      allPayments,
      departments,
      appointmentsWithDept,
      billsWithDept,
    ] = await Promise.all([
      prisma.patient.count(),
      prisma.doctor.count(),
      prisma.department.count(),
      prisma.appointment.count(),
      prisma.appointment.count({ where: { status: "COMPLETED" } }),
      prisma.appointment.count({ where: { status: "CANCELLED" } }),
      prisma.appointment.count({
        where: {
          status: { in: ["SCHEDULED", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS"] },
        },
      }),
      prisma.bill.aggregate({
        _sum: { totalAmount: true, paidAmount: true, balanceAmount: true },
      }),
      prisma.bill.count({ where: { paymentStatus: "PAID" } }),
      prisma.bill.count({ where: { paymentStatus: "PARTIALLY_PAID" } }),
      prisma.bill.count({ where: { paymentStatus: "UNPAID" } }),
      prisma.payment.findMany({
        where: { paidAt: { gte: start14d } },
        select: { paidAt: true, amount: true },
      }),
      prisma.appointment.findMany({
        where: {
          appointmentDate: { gte: start14d },
          status: { not: "CANCELLED" },
        },
        select: { appointmentDate: true },
      }),
      prisma.payment.findMany({
        select: { paymentMethod: true, amount: true },
      }),
      prisma.department.findMany({
        orderBy: { name: "asc" },
        include: {
          _count: { select: { doctors: true } },
        },
      }),
      prisma.appointment.findMany({
        select: {
          status: true,
          doctor: { select: { departmentId: true } },
        },
      }),
      prisma.bill.findMany({
        select: {
          totalAmount: true,
          doctor: { select: { departmentId: true } },
          appointment: {
            select: { doctor: { select: { departmentId: true } } },
          },
        },
      }),
    ]);

    const revenueMap = new Map<string, number>(dayKeys.map((k) => [k, 0]));
    for (const p of recentPayments) {
      const k = p.paidAt.toISOString().slice(0, 10);
      if (revenueMap.has(k)) {
        revenueMap.set(k, (revenueMap.get(k) ?? 0) + p.amount.toNumber());
      }
    }

    const footfallMap = new Map<string, number>(dayKeys.map((k) => [k, 0]));
    for (const a of recentAppointments) {
      const k = a.appointmentDate.toISOString().slice(0, 10);
      if (footfallMap.has(k)) {
        footfallMap.set(k, (footfallMap.get(k) ?? 0) + 1);
      }
    }

    // Accurate department-wise consultation aggregation (fixing report's noted gap)
    const deptAggMap = new Map<string, DepartmentAnalyticsRow>();
    for (const d of departments) {
      deptAggMap.set(d.id, {
        departmentId: d.id,
        departmentName: d.name,
        departmentCode: d.code,
        doctorCount: d._count.doctors,
        totalAppointments: 0,
        completedConsultations: 0,
        billedRevenueINR: 0,
      });
    }

    for (const apt of appointmentsWithDept) {
      const row = deptAggMap.get(apt.doctor.departmentId);
      if (!row) continue;
      row.totalAppointments += 1;
      if (apt.status === "COMPLETED") {
        row.completedConsultations += 1;
      }
    }

    for (const b of billsWithDept) {
      const deptId =
        b.doctor?.departmentId ?? b.appointment?.doctor.departmentId;
      if (!deptId) continue;
      const row = deptAggMap.get(deptId);
      if (!row) continue;
      row.billedRevenueINR += b.totalAmount.toNumber();
    }

    const methodMap = new Map<
      string,
      { method: string; count: number; totalINR: number }
    >();
    for (const m of ["CASH", "CARD", "UPI", "INSURANCE", "NET_BANKING"]) {
      methodMap.set(m, { method: m, count: 0, totalINR: 0 });
    }
    for (const p of allPayments) {
      const entry = methodMap.get(p.paymentMethod);
      if (entry) {
        entry.count += 1;
        entry.totalINR += p.amount.toNumber();
      }
    }

    return {
      success: true,
      data: {
        totals: {
          totalPatients,
          totalDoctors,
          totalDepartments,
          totalAppointments,
          completedAppointments,
          cancelledAppointments,
          pendingAppointments,
          totalBilledINR: billAgg._sum.totalAmount?.toNumber() ?? 0,
          totalCollectedINR: billAgg._sum.paidAmount?.toNumber() ?? 0,
          outstandingBalanceINR: billAgg._sum.balanceAmount?.toNumber() ?? 0,
          paidBillsCount,
          partialBillsCount,
          unpaidBillsCount,
        },
        revenue14Days: dayKeys.map((date) => ({
          date,
          value: Math.round((revenueMap.get(date) ?? 0) * 100) / 100,
        })),
        footfall14Days: dayKeys.map((date) => ({
          date,
          value: footfallMap.get(date) ?? 0,
        })),
        departmentStats: Array.from(deptAggMap.values()),
        paymentMethodBreakdown: Array.from(methodMap.values()),
      },
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to load analytics",
    };
  }
}

export async function exportAnalyticsCsvAction(
  reportType: "REVENUE_14D" | "FOOTFALL_14D" | "DEPARTMENTS" | "BILLS"
): Promise<
  ActionResult<{ filename: string; csvContent: string; mimeType: string }>
> {
  try {
    await requireRole(["ADMIN"]);
    const stamp = new Date().toISOString().slice(0, 10);

    if (reportType === "BILLS") {
      const bills = await prisma.bill.findMany({
        orderBy: { issuedAt: "desc" },
        include: {
          patient: { select: { mrn: true, user: { select: { name: true } } } },
        },
      });
      const header = [
        "Invoice Number",
        "Patient Name",
        "MRN",
        "Subtotal (INR)",
        "Discount (INR)",
        "GST (INR)",
        "Total (INR)",
        "Paid (INR)",
        "Balance (INR)",
        "Status",
        "Issued Date",
      ].join(",");
      const rows = bills.map((b) =>
        [
          escapeCsvCell(b.invoiceNumber),
          escapeCsvCell(b.patient.user.name),
          escapeCsvCell(b.patient.mrn),
          b.subtotal.toFixed(2),
          b.discountAmount.toFixed(2),
          b.gstAmount.toFixed(2),
          b.totalAmount.toFixed(2),
          b.paidAmount.toFixed(2),
          b.balanceAmount.toFixed(2),
          escapeCsvCell(b.paymentStatus),
          b.issuedAt.toISOString().slice(0, 10),
        ].join(",")
      );
      return {
        success: true,
        data: {
          filename: `hms-bills-${stamp}.csv`,
          csvContent: [header, ...rows].join("\n"),
          mimeType: "text/csv;charset=utf-8",
        },
      };
    }

    const analyticsRes = await getAnalyticsDashboardAction();
    if (!analyticsRes.success || !analyticsRes.data) {
      return {
        success: false,
        error: analyticsRes.error ?? "Failed to generate CSV",
      };
    }

    if (reportType === "REVENUE_14D") {
      const header = "Date,Collected Revenue (INR)";
      const rows = analyticsRes.data.revenue14Days.map(
        (r) => `${r.date},${r.value.toFixed(2)}`
      );
      return {
        success: true,
        data: {
          filename: `hms-revenue-14d-${stamp}.csv`,
          csvContent: [header, ...rows].join("\n"),
          mimeType: "text/csv;charset=utf-8",
        },
      };
    }

    if (reportType === "FOOTFALL_14D") {
      const header = "Date,Patient Appointments";
      const rows = analyticsRes.data.footfall14Days.map(
        (r) => `${r.date},${r.value}`
      );
      return {
        success: true,
        data: {
          filename: `hms-footfall-14d-${stamp}.csv`,
          csvContent: [header, ...rows].join("\n"),
          mimeType: "text/csv;charset=utf-8",
        },
      };
    }

    const header =
      "Department,Code,Doctors,Total Appointments,Completed Consultations,Billed Revenue (INR)";
    const rows = analyticsRes.data.departmentStats.map((d) =>
      [
        escapeCsvCell(d.departmentName),
        escapeCsvCell(d.departmentCode),
        d.doctorCount,
        d.totalAppointments,
        d.completedConsultations,
        d.billedRevenueINR.toFixed(2),
      ].join(",")
    );

    return {
      success: true,
      data: {
        filename: `hms-department-analytics-${stamp}.csv`,
        csvContent: [header, ...rows].join("\n"),
        mimeType: "text/csv;charset=utf-8",
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "CSV export failed",
    };
  }
}
