"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/auth/rbac";
import { BCRYPT_SALT_ROUNDS } from "@/lib/config/constants";
import {
  createPatientSchema,
  updatePatientProfileSchema,
  type CreatePatientInput,
  type UpdatePatientProfileInput,
} from "@/lib/validations/worklet1";
import { generateDocumentNumber } from "@/lib/utils";
import { recordAuditLog } from "@/actions/audit";
import type { ActionResult } from "@/types";

export interface PatientDirectoryDTO {
  id: string;
  userId: string;
  mrn: string;
  name: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  dateOfBirth: string | null;
  gender: string | null;
  bloodGroup: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  allergies: string | null;
  chronicConditions: string | null;
  createdAt: string;
  appointmentCount: number;
}

function mapPatientRecord(p: {
  id: string;
  userId: string;
  mrn: string;
  dateOfBirth: Date | null;
  gender: string | null;
  bloodGroup: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  allergies: string | null;
  chronicConditions: string | null;
  createdAt: Date;
  user: {
    name: string;
    email: string;
    phone: string | null;
    isActive: boolean;
  };
  _count?: { appointments: number };
}): PatientDirectoryDTO {
  return {
    id: p.id,
    userId: p.userId,
    mrn: p.mrn,
    name: p.user.name,
    email: p.user.email,
    phone: p.user.phone,
    isActive: p.user.isActive,
    dateOfBirth: p.dateOfBirth ? p.dateOfBirth.toISOString().split("T")[0] ?? null : null,
    gender: p.gender,
    bloodGroup: p.bloodGroup,
    address: p.address,
    city: p.city,
    state: p.state,
    pincode: p.pincode,
    emergencyContactName: p.emergencyContactName,
    emergencyContactPhone: p.emergencyContactPhone,
    allergies: p.allergies,
    chronicConditions: p.chronicConditions,
    createdAt: p.createdAt.toISOString(),
    appointmentCount: p._count?.appointments ?? 0,
  };
}

export async function getPatientsAction(filters?: {
  search?: string;
  bloodGroup?: string;
  status?: "ALL" | "ACTIVE" | "INACTIVE";
}): Promise<ActionResult<PatientDirectoryDTO[]>> {
  try {
    const actor = await requireRole(["ADMIN", "RECEPTIONIST", "DOCTOR"]);

    const where: Prisma.PatientWhereInput = {};
    const userFilter: Prisma.UserWhereInput = {};

    if (filters?.status === "ACTIVE") {
      userFilter.isActive = true;
    } else if (filters?.status === "INACTIVE") {
      userFilter.isActive = false;
    }

    if (filters?.bloodGroup && filters.bloodGroup !== "ALL") {
      where.bloodGroup = filters.bloodGroup;
    }

    if (actor.role === "DOCTOR" && actor.doctorId) {
      where.appointments = {
        some: { doctorId: actor.doctorId },
      };
    }

    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { mrn: { contains: q, mode: "insensitive" } },
        { user: { name: { contains: q, mode: "insensitive" } } },
        { user: { email: { contains: q, mode: "insensitive" } } },
        { user: { phone: { contains: q, mode: "insensitive" } } },
      ];
    }

    if (Object.keys(userFilter).length > 0) {
      where.user = userFilter;
    }

    const patients = await prisma.patient.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: { name: true, email: true, phone: true, isActive: true },
        },
        _count: {
          select: { appointments: true },
        },
      },
    });

    return {
      success: true,
      data: patients.map(mapPatientRecord),
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load patients",
    };
  }
}

export async function getOwnPatientProfileAction(): Promise<
  ActionResult<PatientDirectoryDTO>
> {
  try {
    const user = await requireRole(["PATIENT"]);
    const patient = await prisma.patient.findUnique({
      where: { userId: user.id },
      include: {
        user: {
          select: { name: true, email: true, phone: true, isActive: true },
        },
        _count: { select: { appointments: true } },
      },
    });

    if (!patient) {
      return { success: false, error: "Patient profile not found" };
    }

    return { success: true, data: mapPatientRecord(patient) };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load profile",
    };
  }
}

export async function createPatientAction(
  input: CreatePatientInput
): Promise<ActionResult<PatientDirectoryDTO>> {
  try {
    const actor = await requireRole(["ADMIN", "RECEPTIONIST"]);
    const parsed = createPatientSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid patient data",
      };
    }

    const data = parsed.data;
    const existing = await prisma.user.findUnique({
      where: { email: data.email },
      select: { id: true },
    });

    if (existing) {
      return {
        success: false,
        error: "A user with this email address already exists",
      };
    }

    const passwordHash = await bcrypt.hash(data.password, BCRYPT_SALT_ROUNDS);
    const mrn = generateDocumentNumber("HMS-P");

    const patient = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: data.email,
          name: data.name,
          phone: data.phone,
          passwordHash,
          role: "PATIENT",
          isActive: true,
        },
      });

      const createdPatient = await tx.patient.create({
        data: {
          userId: user.id,
          mrn,
          dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
          gender: data.gender || null,
          bloodGroup: data.bloodGroup || null,
          address: data.address || null,
          city: data.city || null,
          state: data.state || null,
          pincode: data.pincode || null,
          emergencyContactName: data.emergencyContactName || null,
          emergencyContactPhone: data.emergencyContactPhone || null,
          allergies: data.allergies || null,
          chronicConditions: data.chronicConditions || null,
        },
        include: {
          user: {
            select: { name: true, email: true, phone: true, isActive: true },
          },
          _count: { select: { appointments: true } },
        },
      });

      await tx.notification.create({
        data: {
          userId: user.id,
          title: "Patient Profile Registered",
          message: `Your hospital profile (${createdPatient.mrn}) was registered by ${actor.name}.`,
          type: "SYSTEM",
          link: "/patient",
        },
      });

      return createdPatient;
    }, { timeout: 15000, maxWait: 10000 });

    await recordAuditLog({
      userId: actor.id,
      action: "PATIENT_CREATED",
      entityType: "Patient",
      entityId: patient.id,
      details: `Registered patient ${patient.user.name} (${patient.mrn})`,
    });

    revalidatePath("/admin/patients");
    revalidatePath("/receptionist");
    revalidatePath("/admin");

    return { success: true, data: mapPatientRecord(patient) };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to create patient",
    };
  }
}

export async function updatePatientProfileAction(
  input: UpdatePatientProfileInput
): Promise<ActionResult<PatientDirectoryDTO>> {
  try {
    const actor = await requireAuth();
    if (!["ADMIN", "RECEPTIONIST", "PATIENT"].includes(actor.role)) {
      return {
        success: false,
        error: "You do not have permission to update patient profiles",
      };
    }

    const parsed = updatePatientProfileSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid profile data",
      };
    }

    const data = parsed.data;
    const targetPatient =
      actor.role === "PATIENT"
        ? await prisma.patient.findUnique({ where: { userId: actor.id } })
        : data.patientId
          ? await prisma.patient.findUnique({ where: { id: data.patientId } })
          : null;

    if (!targetPatient) {
      return { success: false, error: "Patient record not found" };
    }

    if (actor.role === "PATIENT" && targetPatient.userId !== actor.id) {
      return { success: false, error: "Cannot modify another patient's profile" };
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: targetPatient.userId },
        data: {
          name: data.name,
          phone: data.phone,
        },
      });

      return tx.patient.update({
        where: { id: targetPatient.id },
        data: {
          dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
          gender: data.gender || null,
          bloodGroup: data.bloodGroup || null,
          address: data.address || null,
          city: data.city || null,
          state: data.state || null,
          pincode: data.pincode || null,
          emergencyContactName: data.emergencyContactName || null,
          emergencyContactPhone: data.emergencyContactPhone || null,
          allergies: data.allergies || null,
          chronicConditions: data.chronicConditions || null,
        },
        include: {
          user: {
            select: { name: true, email: true, phone: true, isActive: true },
          },
          _count: { select: { appointments: true } },
        },
      });
    }, { timeout: 15000, maxWait: 10000 });

    await recordAuditLog({
      userId: actor.id,
      action: "PATIENT_UPDATED",
      entityType: "Patient",
      entityId: updated.id,
      details: `Updated patient profile ${updated.mrn}`,
    });

    revalidatePath("/patient");
    revalidatePath("/admin/patients");
    revalidatePath("/receptionist");

    return { success: true, data: mapPatientRecord(updated) };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update patient",
    };
  }
}

export async function togglePatientActiveAction(
  patientId: string,
  isActive: boolean
): Promise<ActionResult> {
  try {
    const actor = await requireRole(["ADMIN"]);

    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      include: { user: { select: { id: true, name: true, email: true } } },
    });

    if (!patient) {
      return { success: false, error: "Patient not found" };
    }

    await prisma.user.update({
      where: { id: patient.userId },
      data: { isActive },
    });

    await recordAuditLog({
      userId: actor.id,
      action: isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED",
      entityType: "Patient",
      entityId: patient.id,
      details: `${isActive ? "Activated" : "Deactivated"} patient ${patient.user.email}`,
    });

    revalidatePath("/admin/patients");
    revalidatePath("/admin");

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update status",
    };
  }
}
