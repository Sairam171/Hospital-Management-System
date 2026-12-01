"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/auth/rbac";
import { BILLING_DEFAULTS } from "@/lib/config/constants";
import { computeBillBreakdown } from "@/lib/domain/billing";
import {
  sortMedicalHistoryTimeline,
  type MedicalHistoryEntry,
} from "@/lib/domain/medical-history";
import {
  createMedicalReportSchema,
  createPrescriptionSchema,
  type CreateMedicalReportInput,
  type CreatePrescriptionInput,
} from "@/lib/validations/worklet2";
import { generateDocumentNumber } from "@/lib/utils";
import { recordAuditLog } from "@/actions/audit";
import type { ActionResult, MedicationItem } from "@/types";

export interface PrescriptionDTO {
  id: string;
  prescriptionNumber: string;
  appointmentId: string;
  appointmentNumber: string;
  patientId: string;
  patientName: string;
  patientMrn: string;
  doctorId: string;
  doctorName: string;
  diagnosis: string;
  symptoms: string | null;
  clinicalNotes: string | null;
  medications: MedicationItem[];
  followUpDate: string | null;
  createdAt: string;
}

export interface MedicalReportDTO {
  id: string;
  reportNumber: string;
  patientId: string;
  patientName: string;
  patientMrn: string;
  doctorId: string;
  doctorName: string;
  appointmentId: string | null;
  title: string;
  category: string;
  summary: string | null;
  findings: string | null;
  fileUrl: string | null;
  reportDate: string;
}

export async function createPrescriptionAction(
  input: CreatePrescriptionInput
): Promise<
  ActionResult<{
    prescriptionNumber: string;
    id: string;
    invoiceNumber?: string;
  }>
> {
  try {
    const actor = await requireRole(["DOCTOR", "ADMIN"]);
    const parsed = createPrescriptionSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid prescription data",
      };
    }

    const data = parsed.data;

    const created = await prisma.$transaction(async (tx) => {
      const appointment = await tx.appointment.findUnique({
        where: { id: data.appointmentId },
        include: {
          patient: { include: { user: { select: { id: true } } } },
          doctor: {
            include: { user: { select: { name: true } } },
          },
          prescription: { select: { id: true } },
          bill: { select: { id: true, invoiceNumber: true } },
          medicalReports: {
            select: { title: true },
            orderBy: { reportDate: "desc" },
          },
        },
      });

      if (!appointment) {
        throw new Error("Appointment not found");
      }
      if (actor.role === "DOCTOR" && appointment.doctorId !== actor.doctorId) {
        throw new Error("You can only prescribe for your own appointments");
      }
      if (["CANCELLED", "NO_SHOW"].includes(appointment.status)) {
        throw new Error(
          `Cannot issue prescription for ${appointment.status} appointment`
        );
      }
      if (appointment.prescription) {
        throw new Error("A prescription has already been issued for this consultation");
      }

      const prescriptionNumber = generateDocumentNumber("RX");
      const rx = await tx.prescription.create({
        data: {
          prescriptionNumber,
          appointmentId: appointment.id,
          patientId: appointment.patientId,
          doctorId: appointment.doctorId,
          diagnosis: data.diagnosis,
          symptoms: data.symptoms || null,
          clinicalNotes: data.clinicalNotes || null,
          medications: data.medications as unknown as Prisma.InputJsonValue,
          followUpDate: data.followUpDate ? new Date(data.followUpDate) : null,
        },
      });

      await tx.appointment.update({
        where: { id: appointment.id },
        data: {
          status: "COMPLETED",
          startedAt: appointment.startedAt ?? new Date(),
          completedAt: new Date(),
        },
      });

      // Consultation-to-Billing automation inside the same atomic transaction
      let invoiceNumber = appointment.bill?.invoiceNumber;
      if (!appointment.bill) {
        const gstSetting = await tx.systemSetting.findUnique({
          where: { key: "gst_percent" },
          select: { value: true },
        });
        const gstPercent = gstSetting
          ? Number(gstSetting.value)
          : BILLING_DEFAULTS.DEFAULT_GST_PERCENT;

        const breakdown = computeBillBreakdown({
          consultationFee: appointment.doctor.consultationFee,
          medicationCount: data.medications.length,
          medicationNames: data.medications.map((m) => m.name),
          reportCount: appointment.medicalReports.length,
          reportTitles: appointment.medicalReports.map((r) => r.title),
          gstPercent: Number.isFinite(gstPercent)
            ? gstPercent
            : BILLING_DEFAULTS.DEFAULT_GST_PERCENT,
        });

        invoiceNumber = generateDocumentNumber("INV");
        await tx.bill.create({
          data: {
            invoiceNumber,
            patientId: appointment.patientId,
            doctorId: appointment.doctorId,
            appointmentId: appointment.id,
            consultationFee: breakdown.consultationFee,
            medicationCharges: breakdown.medicationCharges,
            labCharges: breakdown.labCharges,
            otherCharges: breakdown.otherCharges,
            items: breakdown.items as unknown as Prisma.InputJsonValue,
            subtotal: breakdown.subtotal,
            discountPercent: breakdown.discountPercent,
            discountAmount: breakdown.discountAmount,
            gstPercent: breakdown.gstPercent,
            gstAmount: breakdown.gstAmount,
            totalAmount: breakdown.totalAmount,
            paidAmount: breakdown.paidAmount,
            balanceAmount: breakdown.balanceAmount,
            paymentStatus: "UNPAID",
            notes: `Auto-generated from consultation ${appointment.appointmentNumber}`,
            dueDate: new Date(Date.now() + 7 * 86400000),
          },
        });
      }

      await tx.notification.create({
        data: {
          userId: appointment.patient.user.id,
          title: "Prescription & Invoice Ready",
          message: `Dr. ${appointment.doctor.user.name} issued prescription ${prescriptionNumber} and invoice ${invoiceNumber ?? ""} for ${appointment.appointmentNumber}.`,
          type: "PAYMENT",
          link: "/billing",
        },
      });

      return { rx, invoiceNumber };
    }, { timeout: 15000, maxWait: 10000 });

    await recordAuditLog({
      userId: actor.id,
      action: "PRESCRIPTION_CREATED",
      entityType: "Prescription",
      entityId: created.rx.id,
      details: `Issued prescription ${created.rx.prescriptionNumber}, completed consultation, and generated invoice ${created.invoiceNumber ?? "N/A"}`,
    });

    revalidatePath("/doctor");
    revalidatePath("/patient");
    revalidatePath("/admin/appointments");
    revalidatePath("/receptionist");
    revalidatePath("/billing");
    revalidatePath("/reports");

    return {
      success: true,
      data: {
        id: created.rx.id,
        prescriptionNumber: created.rx.prescriptionNumber,
        invoiceNumber: created.invoiceNumber,
      },
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to save prescription",
    };
  }
}

export async function getPrescriptionsAction(
  patientId?: string
): Promise<ActionResult<PrescriptionDTO[]>> {
  try {
    const actor = await requireRole(["ADMIN", "DOCTOR", "PATIENT"]);
    const where: Prisma.PrescriptionWhereInput = {};

    if (actor.role === "PATIENT") {
      if (!actor.patientId) return { success: true, data: [] };
      where.patientId = actor.patientId;
    } else if (actor.role === "DOCTOR") {
      if (!actor.doctorId) return { success: true, data: [] };
      where.doctorId = actor.doctorId;
      if (patientId) where.patientId = patientId;
    } else if (patientId) {
      where.patientId = patientId;
    }

    const rows = await prisma.prescription.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        appointment: { select: { appointmentNumber: true } },
        patient: { include: { user: { select: { name: true } } } },
        doctor: { include: { user: { select: { name: true } } } },
      },
    });

    return {
      success: true,
      data: rows.map((r) => ({
        id: r.id,
        prescriptionNumber: r.prescriptionNumber,
        appointmentId: r.appointmentId,
        appointmentNumber: r.appointment.appointmentNumber,
        patientId: r.patientId,
        patientName: r.patient.user.name,
        patientMrn: r.patient.mrn,
        doctorId: r.doctorId,
        doctorName: r.doctor.user.name,
        diagnosis: r.diagnosis,
        symptoms: r.symptoms,
        clinicalNotes: r.clinicalNotes,
        medications: Array.isArray(r.medications)
          ? (r.medications as unknown as MedicationItem[])
          : [],
        followUpDate: r.followUpDate
          ? r.followUpDate.toISOString().slice(0, 10)
          : null,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to load prescriptions",
    };
  }
}

export async function createMedicalReportAction(
  input: CreateMedicalReportInput
): Promise<ActionResult<MedicalReportDTO>> {
  try {
    const actor = await requireRole(["DOCTOR", "ADMIN"]);
    const parsed = createMedicalReportSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid medical report data",
      };
    }

    const data = parsed.data;
    let doctorId = actor.doctorId;

    if (actor.role === "ADMIN") {
      if (data.appointmentId) {
        const apt = await prisma.appointment.findUnique({
          where: { id: data.appointmentId },
          select: { doctorId: true, patientId: true },
        });
        if (!apt) return { success: false, error: "Appointment not found" };
        if (apt.patientId !== data.patientId) {
          return { success: false, error: "Appointment does not belong to selected patient" };
        }
        doctorId = apt.doctorId;
      } else {
        const firstDoctor = await prisma.doctor.findFirst({ select: { id: true } });
        doctorId = firstDoctor?.id ?? null;
      }
    } else if (data.appointmentId) {
      const apt = await prisma.appointment.findUnique({
        where: { id: data.appointmentId },
        select: { doctorId: true, patientId: true },
      });
      if (!apt) return { success: false, error: "Appointment not found" };
      if (apt.doctorId !== actor.doctorId) {
        return { success: false, error: "Cannot link report to another doctor's appointment" };
      }
      if (apt.patientId !== data.patientId) {
        return { success: false, error: "Appointment does not belong to selected patient" };
      }
    }

    if (!doctorId) {
      return { success: false, error: "Doctor context is required to create a report" };
    }

    const patient = await prisma.patient.findUnique({
      where: { id: data.patientId },
      include: { user: { select: { id: true } } },
    });
    if (!patient) {
      return { success: false, error: "Patient not found" };
    }

    const reportNumber = generateDocumentNumber("REP");
    const created = await prisma.$transaction(async (tx) => {
      const report = await tx.medicalReport.create({
        data: {
          reportNumber,
          patientId: data.patientId,
          doctorId,
          appointmentId: data.appointmentId || null,
          title: data.title,
          category: data.category,
          summary: data.summary || null,
          findings: data.findings || null,
          fileUrl: data.fileUrl || null,
          reportDate: data.reportDate ? new Date(data.reportDate) : new Date(),
        },
        include: {
          patient: { include: { user: { select: { name: true } } } },
          doctor: { include: { user: { select: { name: true } } } },
        },
      });

      await tx.notification.create({
        data: {
          userId: patient.user.id,
          title: "New Medical Report Added",
          message: `Report ${report.reportNumber} (${report.category}: ${report.title}) has been added to your EHR.`,
          type: "SYSTEM",
          link: "/patient",
        },
      });

      return report;
    }, { timeout: 15000, maxWait: 10000 });

    await recordAuditLog({
      userId: actor.id,
      action: "MEDICAL_REPORT_CREATED",
      entityType: "MedicalReport",
      entityId: created.id,
      details: `Added ${created.category} report ${created.reportNumber} for ${created.patient.mrn}`,
    });

    revalidatePath("/doctor");
    revalidatePath("/patient");

    return {
      success: true,
      data: {
        id: created.id,
        reportNumber: created.reportNumber,
        patientId: created.patientId,
        patientName: created.patient.user.name,
        patientMrn: created.patient.mrn,
        doctorId: created.doctorId,
        doctorName: created.doctor.user.name,
        appointmentId: created.appointmentId,
        title: created.title,
        category: created.category,
        summary: created.summary,
        findings: created.findings,
        fileUrl: created.fileUrl,
        reportDate: created.reportDate.toISOString().slice(0, 10),
      },
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to save medical report",
    };
  }
}

export async function getMedicalReportsAction(
  patientId?: string
): Promise<ActionResult<MedicalReportDTO[]>> {
  try {
    const actor = await requireRole(["ADMIN", "DOCTOR", "PATIENT"]);
    const where: Prisma.MedicalReportWhereInput = {};

    if (actor.role === "PATIENT") {
      if (!actor.patientId) return { success: true, data: [] };
      where.patientId = actor.patientId;
    } else if (actor.role === "DOCTOR") {
      if (!actor.doctorId) return { success: true, data: [] };
      if (patientId) {
        where.patientId = patientId;
        where.OR = [
          { doctorId: actor.doctorId },
          { patient: { appointments: { some: { doctorId: actor.doctorId } } } },
        ];
      } else {
        where.doctorId = actor.doctorId;
      }
    } else if (patientId) {
      where.patientId = patientId;
    }

    const rows = await prisma.medicalReport.findMany({
      where,
      orderBy: { reportDate: "desc" },
      include: {
        patient: { include: { user: { select: { name: true } } } },
        doctor: { include: { user: { select: { name: true } } } },
      },
    });

    return {
      success: true,
      data: rows.map((r) => ({
        id: r.id,
        reportNumber: r.reportNumber,
        patientId: r.patientId,
        patientName: r.patient.user.name,
        patientMrn: r.patient.mrn,
        doctorId: r.doctorId,
        doctorName: r.doctor.user.name,
        appointmentId: r.appointmentId,
        title: r.title,
        category: r.category,
        summary: r.summary,
        findings: r.findings,
        fileUrl: r.fileUrl,
        reportDate: r.reportDate.toISOString().slice(0, 10),
      })),
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to load medical reports",
    };
  }
}

export async function getPatientMedicalHistoryAction(
  patientId?: string,
  order: "asc" | "desc" = "desc"
): Promise<ActionResult<MedicalHistoryEntry[]>> {
  try {
    const actor = await requireAuth();
    if (!["ADMIN", "DOCTOR", "PATIENT"].includes(actor.role)) {
      return { success: false, error: "Not authorized to access medical history" };
    }

    const targetPatientId =
      actor.role === "PATIENT" ? actor.patientId : patientId;

    if (!targetPatientId) {
      return { success: false, error: "Patient ID is required" };
    }
    if (
      actor.role === "PATIENT" &&
      patientId &&
      patientId !== actor.patientId
    ) {
      return { success: false, error: "Cannot view another patient's history" };
    }

    if (actor.role === "DOCTOR") {
      const hasRelation = await prisma.appointment.findFirst({
        where: {
          patientId: targetPatientId,
          doctorId: actor.doctorId ?? "",
        },
        select: { id: true },
      });
      if (!hasRelation) {
        return {
          success: false,
          error: "Doctor can only view medical history for assigned patients",
        };
      }
    }

    const [appointments, prescriptions, reports] = await Promise.all([
      prisma.appointment.findMany({
        where: { patientId: targetPatientId },
        include: {
          doctor: {
            include: {
              user: { select: { name: true } },
              department: { select: { name: true } },
            },
          },
        },
      }),
      prisma.prescription.findMany({
        where: { patientId: targetPatientId },
        include: {
          doctor: { include: { user: { select: { name: true } } } },
        },
      }),
      prisma.medicalReport.findMany({
        where: { patientId: targetPatientId },
        include: {
          doctor: { include: { user: { select: { name: true } } } },
        },
      }),
    ]);

    const entries: MedicalHistoryEntry[] = [
      ...appointments.map((a) => ({
        id: `apt-${a.id}`,
        kind: "APPOINTMENT" as const,
        timestamp: new Date(
          `${a.appointmentDate.toISOString().slice(0, 10)}T${a.timeSlot}:00Z`
        ).toISOString(),
        title: `Appointment ${a.appointmentNumber}`,
        subtitle: `${a.doctor.department.name} • ${a.type}`,
        doctorName: `Dr. ${a.doctor.user.name}`,
        departmentName: a.doctor.department.name,
        status: a.status,
        details: a.reason ?? a.notes,
      })),
      ...prescriptions.map((rx) => ({
        id: `rx-${rx.id}`,
        kind: "PRESCRIPTION" as const,
        timestamp: rx.createdAt.toISOString(),
        title: `Prescription ${rx.prescriptionNumber}: ${rx.diagnosis}`,
        subtitle: rx.symptoms ? `Symptoms: ${rx.symptoms}` : "Digital Prescription",
        doctorName: `Dr. ${rx.doctor.user.name}`,
        details: rx.clinicalNotes,
        medications: Array.isArray(rx.medications)
          ? (rx.medications as unknown as MedicationItem[])
          : [],
        followUpDate: rx.followUpDate
          ? rx.followUpDate.toISOString().slice(0, 10)
          : null,
      })),
      ...reports.map((rep) => ({
        id: `rep-${rep.id}`,
        kind: "MEDICAL_REPORT" as const,
        timestamp: rep.reportDate.toISOString(),
        title: `${rep.category}: ${rep.title}`,
        subtitle: rep.reportNumber,
        doctorName: `Dr. ${rep.doctor.user.name}`,
        category: rep.category,
        details: rep.findings || rep.summary,
        fileUrl: rep.fileUrl,
      })),
    ];

    return {
      success: true,
      data: sortMedicalHistoryTimeline(entries, order),
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to load patient medical history",
    };
  }
}
