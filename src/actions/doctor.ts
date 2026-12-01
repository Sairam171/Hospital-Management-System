"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/auth/rbac";
import { BCRYPT_SALT_ROUNDS } from "@/lib/config/constants";
import {
  createDoctorSchema,
  updateDoctorSchema,
  type CreateDoctorInput,
  type UpdateDoctorInput,
} from "@/lib/validations/worklet1";
import { generateDocumentNumber } from "@/lib/utils";
import { recordAuditLog } from "@/actions/audit";
import type { ActionResult } from "@/types";

export interface DoctorDirectoryDTO {
  id: string;
  userId: string;
  employeeCode: string;
  name: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  departmentId: string;
  departmentName: string;
  departmentCode: string;
  specialization: string;
  qualification: string;
  experienceYears: number;
  consultationFee: number;
  licenseNumber: string | null;
  bio: string | null;
  isAvailable: boolean;
  appointmentCount: number;
}

function mapDoctorRecord(d: {
  id: string;
  userId: string;
  employeeCode: string;
  departmentId: string;
  specialization: string;
  qualification: string;
  experienceYears: number;
  consultationFee: { toNumber(): number };
  licenseNumber: string | null;
  bio: string | null;
  isAvailable: boolean;
  user: { name: string; email: string; phone: string | null; isActive: boolean };
  department: { name: string; code: string };
  _count?: { appointments: number };
}): DoctorDirectoryDTO {
  return {
    id: d.id,
    userId: d.userId,
    employeeCode: d.employeeCode,
    name: d.user.name,
    email: d.user.email,
    phone: d.user.phone,
    isActive: d.user.isActive,
    departmentId: d.departmentId,
    departmentName: d.department.name,
    departmentCode: d.department.code,
    specialization: d.specialization,
    qualification: d.qualification,
    experienceYears: d.experienceYears,
    consultationFee: d.consultationFee.toNumber(),
    licenseNumber: d.licenseNumber,
    bio: d.bio,
    isAvailable: d.isAvailable,
    appointmentCount: d._count?.appointments ?? 0,
  };
}

export async function getDoctorsAction(filters?: {
  search?: string;
  departmentId?: string;
  onlyActive?: boolean;
}): Promise<ActionResult<DoctorDirectoryDTO[]>> {
  try {
    await requireAuth();

    const where: Prisma.DoctorWhereInput = {};
    if (filters?.departmentId && filters.departmentId !== "ALL") {
      where.departmentId = filters.departmentId;
    }
    if (filters?.onlyActive) {
      where.isAvailable = true;
      where.user = { isActive: true };
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { employeeCode: { contains: q, mode: "insensitive" } },
        { specialization: { contains: q, mode: "insensitive" } },
        { qualification: { contains: q, mode: "insensitive" } },
        { user: { name: { contains: q, mode: "insensitive" } } },
        { department: { name: { contains: q, mode: "insensitive" } } },
      ];
    }

    const doctors = await prisma.doctor.findMany({
      where,
      orderBy: [{ department: { name: "asc" } }, { user: { name: "asc" } }],
      include: {
        user: {
          select: { name: true, email: true, phone: true, isActive: true },
        },
        department: {
          select: { name: true, code: true },
        },
        _count: { select: { appointments: true } },
      },
    });

    return {
      success: true,
      data: doctors.map(mapDoctorRecord),
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load doctors",
    };
  }
}

export async function getOwnDoctorProfileAction(): Promise<
  ActionResult<DoctorDirectoryDTO>
> {
  try {
    const actor = await requireRole(["DOCTOR"]);
    const doctor = await prisma.doctor.findUnique({
      where: { userId: actor.id },
      include: {
        user: {
          select: { name: true, email: true, phone: true, isActive: true },
        },
        department: { select: { name: true, code: true } },
        _count: { select: { appointments: true } },
      },
    });

    if (!doctor) {
      return { success: false, error: "Doctor profile not found" };
    }

    return { success: true, data: mapDoctorRecord(doctor) };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load doctor profile",
    };
  }
}

export async function createDoctorAction(
  input: CreateDoctorInput
): Promise<ActionResult<DoctorDirectoryDTO>> {
  try {
    const actor = await requireRole(["ADMIN"]);
    const parsed = createDoctorSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid doctor details",
      };
    }

    const data = parsed.data;

    const [existingEmail, department] = await Promise.all([
      prisma.user.findUnique({
        where: { email: data.email },
        select: { id: true },
      }),
      prisma.department.findUnique({
        where: { id: data.departmentId },
        select: { id: true, isActive: true, name: true },
      }),
    ]);

    if (existingEmail) {
      return { success: false, error: "A user with this email already exists" };
    }
    if (!department) {
      return { success: false, error: "Selected department does not exist" };
    }

    const passwordHash = await bcrypt.hash(data.password, BCRYPT_SALT_ROUNDS);
    const employeeCode = generateDocumentNumber("DOC");

    const doctor = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: data.email,
          name: data.name,
          phone: data.phone,
          passwordHash,
          role: "DOCTOR",
          isActive: data.isAvailable,
        },
      });

      return tx.doctor.create({
        data: {
          userId: user.id,
          departmentId: data.departmentId,
          employeeCode,
          specialization: data.specialization,
          qualification: data.qualification,
          experienceYears: data.experienceYears,
          consultationFee: data.consultationFee,
          licenseNumber: data.licenseNumber || null,
          bio: data.bio || null,
          isAvailable: data.isAvailable,
        },
        include: {
          user: {
            select: { name: true, email: true, phone: true, isActive: true },
          },
          department: { select: { name: true, code: true } },
          _count: { select: { appointments: true } },
        },
      });
    }, { timeout: 15000, maxWait: 10000 });

    await recordAuditLog({
      userId: actor.id,
      action: "DOCTOR_CREATED",
      entityType: "Doctor",
      entityId: doctor.id,
      details: `Onboarded Dr. ${doctor.user.name} (${doctor.employeeCode}) in ${department.name}`,
    });

    revalidatePath("/admin/doctors");
    revalidatePath("/admin");
    revalidatePath("/patient");

    return { success: true, data: mapDoctorRecord(doctor) };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to create doctor",
    };
  }
}

export async function updateDoctorAction(
  input: UpdateDoctorInput
): Promise<ActionResult<DoctorDirectoryDTO>> {
  try {
    const actor = await requireRole(["ADMIN"]);
    const parsed = updateDoctorSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid doctor update payload",
      };
    }

    const data = parsed.data;
    const existing = await prisma.doctor.findUnique({
      where: { id: data.doctorId },
      select: { id: true, userId: true },
    });

    if (!existing) {
      return { success: false, error: "Doctor not found" };
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.userId },
        data: {
          name: data.name,
          phone: data.phone,
        },
      });

      return tx.doctor.update({
        where: { id: existing.id },
        data: {
          departmentId: data.departmentId,
          specialization: data.specialization,
          qualification: data.qualification,
          experienceYears: data.experienceYears,
          consultationFee: data.consultationFee,
          licenseNumber: data.licenseNumber || null,
          bio: data.bio || null,
          isAvailable: data.isAvailable,
        },
        include: {
          user: {
            select: { name: true, email: true, phone: true, isActive: true },
          },
          department: { select: { name: true, code: true } },
          _count: { select: { appointments: true } },
        },
      });
    }, { timeout: 15000, maxWait: 10000 });

    await recordAuditLog({
      userId: actor.id,
      action: "DOCTOR_UPDATED",
      entityType: "Doctor",
      entityId: updated.id,
      details: `Updated doctor profile ${updated.employeeCode}`,
    });

    revalidatePath("/admin/doctors");
    revalidatePath("/doctor");
    revalidatePath("/patient");

    return { success: true, data: mapDoctorRecord(updated) };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update doctor",
    };
  }
}

export async function toggleDoctorActiveAction(
  doctorId: string,
  isActive: boolean
): Promise<ActionResult> {
  try {
    const actor = await requireRole(["ADMIN"]);
    const doctor = await prisma.doctor.findUnique({
      where: { id: doctorId },
      include: { user: { select: { id: true, email: true } } },
    });

    if (!doctor) {
      return { success: false, error: "Doctor not found" };
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: doctor.userId },
        data: { isActive },
      }),
      prisma.doctor.update({
        where: { id: doctor.id },
        data: { isAvailable: isActive },
      }),
    ]);

    await recordAuditLog({
      userId: actor.id,
      action: isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED",
      entityType: "Doctor",
      entityId: doctor.id,
      details: `${isActive ? "Activated" : "Deactivated"} doctor ${doctor.user.email}`,
    });

    revalidatePath("/admin/doctors");
    revalidatePath("/admin");

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update doctor status",
    };
  }
}
