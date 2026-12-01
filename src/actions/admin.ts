"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/rbac";
import {
  systemSettingUpdateSchema,
  type SystemSettingUpdateInput,
} from "@/lib/validations/worklet3";
import { recordAuditLog } from "@/actions/audit";
import type { ActionResult, UserRole } from "@/types";

export interface AdminUserSummary {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AdminOverviewStats {
  totalUsers: number;
  totalPatients: number;
  activePatients: number;
  totalDoctors: number;
  activeDoctors: number;
  totalDepartments: number;
  activeDepartments: number;
  totalAppointments: number;
  pendingAppointments: number;
  completedAppointments: number;
  cancelledAppointments: number;
  totalRevenueINR: number;
}

export async function getAdminOverviewStatsAction(): Promise<
  ActionResult<AdminOverviewStats>
> {
  try {
    await requireRole(["ADMIN"]);

    const [
      totalUsers,
      totalPatients,
      activePatients,
      totalDoctors,
      activeDoctors,
      totalDepartments,
      activeDepartments,
      totalAppointments,
      pendingAppointments,
      completedAppointments,
      cancelledAppointments,
      paidSum,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.patient.count(),
      prisma.patient.count({ where: { user: { isActive: true } } }),
      prisma.doctor.count(),
      prisma.doctor.count({
        where: { isAvailable: true, user: { isActive: true } },
      }),
      prisma.department.count(),
      prisma.department.count({ where: { isActive: true } }),
      prisma.appointment.count(),
      prisma.appointment.count({
        where: {
          status: { in: ["SCHEDULED", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS"] },
        },
      }),
      prisma.appointment.count({ where: { status: "COMPLETED" } }),
      prisma.appointment.count({ where: { status: "CANCELLED" } }),
      prisma.payment.aggregate({ _sum: { amount: true } }),
    ]);

    return {
      success: true,
      data: {
        totalUsers,
        totalPatients,
        activePatients,
        totalDoctors,
        activeDoctors,
        totalDepartments,
        activeDepartments,
        totalAppointments,
        pendingAppointments,
        completedAppointments,
        cancelledAppointments,
        totalRevenueINR: paidSum._sum.amount ? paidSum._sum.amount.toNumber() : 0,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load statistics",
    };
  }
}

export async function getUsersAction(filters?: {
  role?: UserRole | "ALL";
  search?: string;
}): Promise<ActionResult<AdminUserSummary[]>> {
  try {
    await requireRole(["ADMIN"]);

    const users = await prisma.user.findMany({
      where: {
        ...(filters?.role && filters.role !== "ALL"
          ? { role: filters.role }
          : {}),
        ...(filters?.search?.trim()
          ? {
              OR: [
                { name: { contains: filters.search.trim(), mode: "insensitive" } },
                { email: { contains: filters.search.trim(), mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });

    return {
      success: true,
      data: users.map((u) => ({
        ...u,
        lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
        createdAt: u.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load users",
    };
  }
}

export async function toggleUserActiveAction(
  userId: string,
  isActive: boolean
): Promise<ActionResult> {
  try {
    const actor = await requireRole(["ADMIN"]);
    if (actor.id === userId && !isActive) {
      return {
        success: false,
        error: "You cannot deactivate your own administrator account",
      };
    }

    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true },
    });

    if (!target) {
      return { success: false, error: "User not found" };
    }

    await prisma.user.update({
      where: { id: userId },
      data: { isActive },
    });

    await recordAuditLog({
      userId: actor.id,
      action: isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED",
      entityType: "User",
      entityId: target.id,
      details: `${isActive ? "Activated" : "Deactivated"} ${target.role} user ${target.email}`,
    });

    revalidatePath("/admin");
    revalidatePath("/admin/patients");
    revalidatePath("/admin/doctors");

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to toggle user status",
    };
  }
}

export interface SystemSettingDTO {
  id: string;
  key: string;
  value: string;
  description: string | null;
  category: string;
  updatedAt: string;
}

export async function getSystemSettingsAction(): Promise<
  ActionResult<SystemSettingDTO[]>
> {
  try {
    await requireRole(["ADMIN"]);
    const settings = await prisma.systemSetting.findMany({
      orderBy: [{ category: "asc" }, { key: "asc" }],
    });
    return {
      success: true,
      data: settings.map((s) => ({
        id: s.id,
        key: s.key,
        value: s.value,
        description: s.description,
        category: s.category,
        updatedAt: s.updatedAt.toISOString(),
      })),
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to load system settings",
    };
  }
}

export async function upsertSystemSettingAction(
  input: SystemSettingUpdateInput
): Promise<ActionResult<SystemSettingDTO>> {
  try {
    const actor = await requireRole(["ADMIN"]);
    const parsed = systemSettingUpdateSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid setting",
      };
    }

    const data = parsed.data;
    const saved = await prisma.systemSetting.upsert({
      where: { key: data.key },
      create: {
        key: data.key,
        value: data.value,
        description: data.description || null,
        category: data.category,
      },
      update: {
        value: data.value,
        description: data.description || null,
        category: data.category,
      },
    });

    await recordAuditLog({
      userId: actor.id,
      action: "SYSTEM_SETTING_UPDATED",
      entityType: "SystemSetting",
      entityId: saved.id,
      details: `Updated setting ${saved.key} = ${saved.value}`,
    });

    revalidatePath("/admin/settings");
    return {
      success: true,
      data: {
        id: saved.id,
        key: saved.key,
        value: saved.value,
        description: saved.description,
        category: saved.category,
        updatedAt: saved.updatedAt.toISOString(),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update setting",
    };
  }
}
