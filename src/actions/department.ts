"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/auth/rbac";
import {
  departmentSchema,
  type DepartmentInput,
} from "@/lib/validations/worklet1";
import { recordAuditLog } from "@/actions/audit";
import type { ActionResult } from "@/types";

export interface DepartmentDTO {
  id: string;
  name: string;
  code: string;
  description: string | null;
  floor: string | null;
  phoneExtension: string | null;
  isActive: boolean;
  doctorCount: number;
  activeDoctorCount: number;
}

export async function getDepartmentsAction(filters?: {
  onlyActive?: boolean;
  search?: string;
}): Promise<ActionResult<DepartmentDTO[]>> {
  try {
    await requireAuth();

    const departments = await prisma.department.findMany({
      where: {
        ...(filters?.onlyActive ? { isActive: true } : {}),
        ...(filters?.search?.trim()
          ? {
              OR: [
                { name: { contains: filters.search.trim(), mode: "insensitive" } },
                { code: { contains: filters.search.trim(), mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { name: "asc" },
      include: {
        doctors: {
          select: {
            id: true,
            isAvailable: true,
            user: { select: { isActive: true } },
          },
        },
      },
    });

    return {
      success: true,
      data: departments.map((dept) => ({
        id: dept.id,
        name: dept.name,
        code: dept.code,
        description: dept.description,
        floor: dept.floor,
        phoneExtension: dept.phoneExtension,
        isActive: dept.isActive,
        doctorCount: dept.doctors.length,
        activeDoctorCount: dept.doctors.filter(
          (doc) => doc.isAvailable && doc.user.isActive
        ).length,
      })),
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load departments",
    };
  }
}

export async function createDepartmentAction(
  input: DepartmentInput
): Promise<ActionResult<DepartmentDTO>> {
  try {
    const actor = await requireRole(["ADMIN"]);
    const parsed = departmentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid department details",
      };
    }

    const data = parsed.data;
    const duplicate = await prisma.department.findFirst({
      where: {
        OR: [{ name: data.name }, { code: data.code }],
      },
      select: { id: true },
    });

    if (duplicate) {
      return {
        success: false,
        error: "A department with this name or code already exists",
      };
    }

    const created = await prisma.department.create({
      data: {
        name: data.name,
        code: data.code,
        description: data.description || null,
        floor: data.floor || null,
        phoneExtension: data.phoneExtension || null,
        isActive: data.isActive,
      },
    });

    await recordAuditLog({
      userId: actor.id,
      action: "DEPARTMENT_CREATED",
      entityType: "Department",
      entityId: created.id,
      details: `Created department ${created.name} (${created.code})`,
    });

    revalidatePath("/admin/departments");
    revalidatePath("/admin/doctors");
    revalidatePath("/admin");

    return {
      success: true,
      data: {
        ...created,
        doctorCount: 0,
        activeDoctorCount: 0,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to create department",
    };
  }
}

export async function updateDepartmentAction(
  departmentId: string,
  input: DepartmentInput
): Promise<ActionResult<DepartmentDTO>> {
  try {
    const actor = await requireRole(["ADMIN"]);
    const parsed = departmentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid department details",
      };
    }

    const data = parsed.data;
    const updated = await prisma.department.update({
      where: { id: departmentId },
      data: {
        name: data.name,
        code: data.code,
        description: data.description || null,
        floor: data.floor || null,
        phoneExtension: data.phoneExtension || null,
        isActive: data.isActive,
      },
      include: {
        doctors: {
          select: {
            id: true,
            isAvailable: true,
            user: { select: { isActive: true } },
          },
        },
      },
    });

    await recordAuditLog({
      userId: actor.id,
      action: "DEPARTMENT_UPDATED",
      entityType: "Department",
      entityId: updated.id,
      details: `Updated department ${updated.name} (${updated.code})`,
    });

    revalidatePath("/admin/departments");
    revalidatePath("/admin/doctors");
    revalidatePath("/admin");

    return {
      success: true,
      data: {
        id: updated.id,
        name: updated.name,
        code: updated.code,
        description: updated.description,
        floor: updated.floor,
        phoneExtension: updated.phoneExtension,
        isActive: updated.isActive,
        doctorCount: updated.doctors.length,
        activeDoctorCount: updated.doctors.filter(
          (doc) => doc.isAvailable && doc.user.isActive
        ).length,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update department",
    };
  }
}

export async function deleteDepartmentAction(
  departmentId: string
): Promise<ActionResult> {
  try {
    const actor = await requireRole(["ADMIN"]);

    const department = await prisma.department.findUnique({
      where: { id: departmentId },
      include: {
        doctors: {
          select: {
            id: true,
            user: { select: { isActive: true } },
          },
        },
      },
    });

    if (!department) {
      return { success: false, error: "Department not found" };
    }

    const activeDoctorsCount = department.doctors.filter(
      (doc) => doc.user.isActive
    ).length;

    if (activeDoctorsCount > 0) {
      return {
        success: false,
        error: `Cannot delete ${department.name}: ${activeDoctorsCount} active doctor(s) are currently assigned to it.`,
      };
    }

    if (department.doctors.length > 0) {
      return {
        success: false,
        error: `Cannot delete ${department.name}: ${department.doctors.length} doctor record(s) still reference this department. Reassign them first.`,
      };
    }

    await prisma.department.delete({
      where: { id: departmentId },
    });

    await recordAuditLog({
      userId: actor.id,
      action: "DEPARTMENT_DELETED",
      entityType: "Department",
      entityId: department.id,
      details: `Deleted department ${department.name} (${department.code})`,
    });

    revalidatePath("/admin/departments");
    revalidatePath("/admin");

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to delete department",
    };
  }
}
