"use server";

import { revalidatePath } from "next/cache";
import { Prisma, type PaymentMethod, type PaymentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/auth/rbac";
import { BILLING_DEFAULTS } from "@/lib/config/constants";
import {
  computeBillBreakdown,
  computePaymentUpdate,
} from "@/lib/domain/billing";
import { billingRequestQueue } from "@/lib/queue/billing-queue";
import {
  createCustomBillSchema,
  recordPaymentSchema,
  type CreateCustomBillInput,
  type RecordPaymentInput,
} from "@/lib/validations/worklet3";
import { generateDocumentNumber } from "@/lib/utils";
import { recordAuditLog } from "@/actions/audit";
import type { ActionResult, BillingLineItem } from "@/types";

export interface PaymentDTO {
  id: string;
  receiptNumber: string;
  amount: number;
  paymentMethod: PaymentMethod;
  transactionReference: string | null;
  notes: string | null;
  paidAt: string;
}

export interface BillDTO {
  id: string;
  invoiceNumber: string;
  patientId: string;
  patientName: string;
  patientMrn: string;
  patientPhone: string | null;
  doctorId: string | null;
  doctorName: string | null;
  departmentName: string | null;
  appointmentId: string | null;
  appointmentNumber: string | null;
  consultationFee: number;
  medicationCharges: number;
  labCharges: number;
  otherCharges: number;
  items: BillingLineItem[];
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  gstPercent: number;
  gstAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  paymentStatus: PaymentStatus;
  notes: string | null;
  issuedAt: string;
  dueDate: string | null;
  payments: PaymentDTO[];
}

function mapBillRecord(b: {
  id: string;
  invoiceNumber: string;
  patientId: string;
  doctorId: string | null;
  appointmentId: string | null;
  consultationFee: Prisma.Decimal;
  medicationCharges: Prisma.Decimal;
  labCharges: Prisma.Decimal;
  otherCharges: Prisma.Decimal;
  items: Prisma.JsonValue;
  subtotal: Prisma.Decimal;
  discountPercent: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  gstPercent: Prisma.Decimal;
  gstAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  balanceAmount: Prisma.Decimal;
  paymentStatus: PaymentStatus;
  notes: string | null;
  issuedAt: Date;
  dueDate: Date | null;
  patient: { mrn: string; user: { name: string; phone: string | null } };
  doctor: {
    user: { name: string };
    department: { name: string };
  } | null;
  appointment: {
    appointmentNumber: string;
    doctor: {
      user: { name: string };
      department: { name: string };
    };
  } | null;
  payments: Array<{
    id: string;
    receiptNumber: string;
    amount: Prisma.Decimal;
    paymentMethod: PaymentMethod;
    transactionReference: string | null;
    notes: string | null;
    paidAt: Date;
  }>;
}): BillDTO {
  const docInfo = b.doctor ?? b.appointment?.doctor ?? null;
  return {
    id: b.id,
    invoiceNumber: b.invoiceNumber,
    patientId: b.patientId,
    patientName: b.patient.user.name,
    patientMrn: b.patient.mrn,
    patientPhone: b.patient.user.phone,
    doctorId: b.doctorId,
    doctorName: docInfo?.user.name ?? null,
    departmentName: docInfo?.department.name ?? null,
    appointmentId: b.appointmentId,
    appointmentNumber: b.appointment?.appointmentNumber ?? null,
    consultationFee: b.consultationFee.toNumber(),
    medicationCharges: b.medicationCharges.toNumber(),
    labCharges: b.labCharges.toNumber(),
    otherCharges: b.otherCharges.toNumber(),
    items: Array.isArray(b.items)
      ? (b.items as unknown as BillingLineItem[])
      : [],
    subtotal: b.subtotal.toNumber(),
    discountPercent: b.discountPercent.toNumber(),
    discountAmount: b.discountAmount.toNumber(),
    gstPercent: b.gstPercent.toNumber(),
    gstAmount: b.gstAmount.toNumber(),
    totalAmount: b.totalAmount.toNumber(),
    paidAmount: b.paidAmount.toNumber(),
    balanceAmount: b.balanceAmount.toNumber(),
    paymentStatus: b.paymentStatus,
    notes: b.notes,
    issuedAt: b.issuedAt.toISOString(),
    dueDate: b.dueDate ? b.dueDate.toISOString().slice(0, 10) : null,
    payments: b.payments.map((p) => ({
      id: p.id,
      receiptNumber: p.receiptNumber,
      amount: p.amount.toNumber(),
      paymentMethod: p.paymentMethod,
      transactionReference: p.transactionReference,
      notes: p.notes,
      paidAt: p.paidAt.toISOString(),
    })),
  };
}

export async function getBillsAction(filters?: {
  status?: PaymentStatus | "ALL";
  search?: string;
}): Promise<ActionResult<BillDTO[]>> {
  try {
    const actor = await requireAuth();
    const where: Prisma.BillWhereInput = {};

    if (actor.role === "PATIENT") {
      if (!actor.patientId) return { success: true, data: [] };
      where.patientId = actor.patientId;
    } else if (actor.role === "DOCTOR") {
      if (!actor.doctorId) return { success: true, data: [] };
      where.OR = [
        { doctorId: actor.doctorId },
        { appointment: { doctorId: actor.doctorId } },
      ];
    }

    if (filters?.status && filters.status !== "ALL") {
      where.paymentStatus = filters.status;
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      const searchOr: Prisma.BillWhereInput[] = [
        { invoiceNumber: { contains: q, mode: "insensitive" } },
        { patient: { mrn: { contains: q, mode: "insensitive" } } },
        { patient: { user: { name: { contains: q, mode: "insensitive" } } } },
      ];
      if (where.OR) {
        where.AND = [{ OR: where.OR }, { OR: searchOr }];
        delete where.OR;
      } else {
        where.OR = searchOr;
      }
    }

    const bills = await prisma.bill.findMany({
      where,
      orderBy: { issuedAt: "desc" },
      include: {
        patient: {
          select: { mrn: true, user: { select: { name: true, phone: true } } },
        },
        doctor: {
          select: {
            user: { select: { name: true } },
            department: { select: { name: true } },
          },
        },
        appointment: {
          select: {
            appointmentNumber: true,
            doctor: {
              select: {
                user: { select: { name: true } },
                department: { select: { name: true } },
              },
            },
          },
        },
        payments: {
          orderBy: { paidAt: "desc" },
        },
      },
    });

    return {
      success: true,
      data: bills.map(mapBillRecord),
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load bills",
    };
  }
}

export async function getBillByIdAction(
  billId: string
): Promise<ActionResult<BillDTO>> {
  try {
    const actor = await requireAuth();
    const bill = await prisma.bill.findUnique({
      where: { id: billId },
      include: {
        patient: {
          select: { mrn: true, user: { select: { name: true, phone: true } } },
        },
        doctor: {
          select: {
            user: { select: { name: true } },
            department: { select: { name: true } },
          },
        },
        appointment: {
          select: {
            appointmentNumber: true,
            doctorId: true,
            doctor: {
              select: {
                user: { select: { name: true } },
                department: { select: { name: true } },
              },
            },
          },
        },
        payments: { orderBy: { paidAt: "desc" } },
      },
    });

    if (!bill) {
      return { success: false, error: "Invoice not found" };
    }

    if (actor.role === "PATIENT" && bill.patientId !== actor.patientId) {
      return { success: false, error: "Forbidden: cannot view another patient's bill" };
    }
    if (actor.role === "DOCTOR") {
      const ownsBill =
        bill.doctorId === actor.doctorId ||
        bill.appointment?.doctorId === actor.doctorId;
      if (!ownsBill) {
        return {
          success: false,
          error: "Forbidden: doctor does not own this bill",
        };
      }
    }

    return { success: true, data: mapBillRecord(bill) };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load invoice",
    };
  }
}

export async function createCustomBillAction(
  input: CreateCustomBillInput
): Promise<ActionResult<{ id: string; invoiceNumber: string }>> {
  try {
    const actor = await requireRole(["ADMIN", "RECEPTIONIST"]);
    const parsed = createCustomBillSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid bill details",
      };
    }

    const data = parsed.data;
    if (data.consultationFee <= 0 && data.customItems.length === 0) {
      return {
        success: false,
        error: "Include either a consultation fee or at least one custom item",
      };
    }

    const result = await billingRequestQueue.enqueueAndRun(async () => {
      return prisma.$transaction(async (tx) => {
        const patient = await tx.patient.findUnique({
          where: { id: data.patientId },
          include: { user: { select: { id: true, name: true } } },
        });
        if (!patient) throw new Error("Patient not found");

        let effectiveFee = data.consultationFee;
        let resolvedDoctorId = data.doctorId || null;

        if (data.appointmentId) {
          const apt = await tx.appointment.findUnique({
            where: { id: data.appointmentId },
            include: {
              doctor: { select: { id: true, consultationFee: true } },
              bill: { select: { id: true } },
            },
          });
          if (!apt) throw new Error("Appointment not found");
          if (apt.bill) throw new Error("Appointment already has a generated bill");
          resolvedDoctorId = apt.doctorId;
          if (effectiveFee === 0) {
            effectiveFee = apt.doctor.consultationFee.toNumber();
          }
        }

        const gstSetting = await tx.systemSetting.findUnique({
          where: { key: "gst_percent" },
          select: { value: true },
        });
        const defaultGst = gstSetting
          ? Number(gstSetting.value)
          : BILLING_DEFAULTS.DEFAULT_GST_PERCENT;

        const breakdown = computeBillBreakdown({
          consultationFee: effectiveFee,
          customItems: data.customItems,
          discountPercent: data.discountPercent,
          gstPercent: data.gstPercent ?? defaultGst,
        });

        const invoiceNumber = generateDocumentNumber("INV");
        const created = await tx.bill.create({
          data: {
            invoiceNumber,
            patientId: patient.id,
            doctorId: resolvedDoctorId,
            appointmentId: data.appointmentId || null,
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
            notes: data.notes || null,
            dueDate: new Date(Date.now() + 7 * 86400000),
          },
        });

        await tx.notification.create({
          data: {
            userId: patient.user.id,
            title: "New Hospital Invoice Generated",
            message: `Invoice ${created.invoiceNumber} for ₹${breakdown.totalAmount.toFixed(2)} has been issued.`,
            type: "PAYMENT",
            link: "/billing",
          },
        });

        return created;
      }, { timeout: 15000, maxWait: 10000 });
    });

    await recordAuditLog({
      userId: actor.id,
      action: "BILL_GENERATED",
      entityType: "Bill",
      entityId: result.id,
      details: `Generated invoice ${result.invoiceNumber} (₹${result.totalAmount.toFixed(2)})`,
    });

    revalidatePath("/billing");
    revalidatePath("/reports");
    revalidatePath("/admin");

    return {
      success: true,
      data: { id: result.id, invoiceNumber: result.invoiceNumber },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to generate bill",
    };
  }
}

export async function recordPaymentAction(
  input: RecordPaymentInput
): Promise<
  ActionResult<{ receiptNumber: string; paymentStatus: PaymentStatus }>
> {
  try {
    const actor = await requireRole(["ADMIN", "RECEPTIONIST", "PATIENT"]);
    const parsed = recordPaymentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid payment details",
      };
    }

    const data = parsed.data;

    const outcome = await billingRequestQueue.enqueueAndRun(async () => {
      return prisma.$transaction(async (tx) => {
        const bill = await tx.bill.findUnique({
          where: { id: data.billId },
          include: {
            patient: { include: { user: { select: { id: true, name: true } } } },
            appointment: { select: { doctorId: true } },
          },
        });

        if (!bill) throw new Error("Invoice not found");
        if (actor.role === "PATIENT" && bill.patientId !== actor.patientId) {
          throw new Error("Forbidden: cannot pay another patient's invoice");
        }

        const update = computePaymentUpdate({
          totalAmount: bill.totalAmount,
          currentPaidAmount: bill.paidAmount,
          paymentAmount: data.amount,
        });

        const receiptNumber = generateDocumentNumber("PAY");
        await tx.payment.create({
          data: {
            receiptNumber,
            billId: bill.id,
            amount: new Prisma.Decimal(data.amount).toDecimalPlaces(2),
            paymentMethod: data.paymentMethod,
            transactionReference: data.transactionReference || null,
            notes: data.notes || null,
            recordedByUserId: actor.id,
          },
        });

        await tx.bill.update({
          where: { id: bill.id },
          data: {
            paidAmount: update.newPaidAmount,
            balanceAmount: update.newBalanceAmount,
            paymentStatus: update.paymentStatus,
          },
        });

        await tx.notification.create({
          data: {
            userId: bill.patient.user.id,
            title: "Payment Received",
            message: `Payment ${receiptNumber} of ₹${Number(data.amount).toFixed(2)} via ${data.paymentMethod} applied to ${bill.invoiceNumber}. Remaining balance: ₹${update.newBalanceAmount.toFixed(2)}.`,
            type: "PAYMENT",
            link: "/billing",
          },
        });

        return {
          billId: bill.id,
          invoiceNumber: bill.invoiceNumber,
          receiptNumber,
          paymentStatus: update.paymentStatus,
        };
      }, { timeout: 15000, maxWait: 10000 });
    });

    await recordAuditLog({
      userId: actor.id,
      action: "PAYMENT_RECORDED",
      entityType: "Payment",
      entityId: outcome.billId,
      details: `Recorded ${outcome.receiptNumber} (₹${Number(data.amount).toFixed(2)} via ${data.paymentMethod}) on ${outcome.invoiceNumber}`,
    });

    revalidatePath("/billing");
    revalidatePath("/reports");
    revalidatePath("/admin");

    return {
      success: true,
      data: {
        receiptNumber: outcome.receiptNumber,
        paymentStatus: outcome.paymentStatus,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Payment failed",
    };
  }
}
