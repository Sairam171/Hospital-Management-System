"use server";

import { headers } from "next/headers";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/rbac";
import type { ActionResult } from "@/types";

export async function getRequestIpAddress(): Promise<string | null> {
  try {
    const hdrs = await headers();
    const forwarded = hdrs.get("x-forwarded-for");
    if (forwarded) {
      return forwarded.split(",")[0]?.trim() || null;
    }
    return hdrs.get("x-real-ip") || null;
  } catch {
    return null;
  }
}

export async function recordAuditLog(params: {
  userId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  details?: string;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}) {
  try {
    const ip =
      params.ipAddress !== undefined
        ? params.ipAddress
        : await getRequestIpAddress();

    await prisma.auditLog.create({
      data: {
        userId: params.userId ?? null,
        action: params.action,
        entityType: params.entityType ?? null,
        entityId: params.entityId ?? null,
        details: params.details ?? null,
        metadata: params.metadata ?? undefined,
        ipAddress: ip,
      },
    });
  } catch (err) {
    console.error("Failed to record audit log:", err);
  }
}

export async function getAuditLogsAction(filters?: {
  action?: string;
  search?: string;
  limit?: number;
}): Promise<
  ActionResult<
    Array<{
      id: string;
      action: string;
      entityType: string | null;
      entityId: string | null;
      details: string | null;
      ipAddress: string | null;
      createdAt: string;
      user: { name: string; email: string; role: string } | null;
    }>
  >
> {
  try {
    await requireRole(["ADMIN"]);

    const where: Prisma.AuditLogWhereInput = {};
    if (filters?.action && filters.action !== "ALL") {
      where.action = filters.action;
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { action: { contains: q, mode: "insensitive" } },
        { details: { contains: q, mode: "insensitive" } },
        { user: { name: { contains: q, mode: "insensitive" } } },
        { user: { email: { contains: q, mode: "insensitive" } } },
      ];
    }

    const logs = await prisma.auditLog.findMany({
      where,
      take: Math.min(filters?.limit ?? 100, 250),
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: { name: true, email: true, role: true },
        },
      },
    });

    return {
      success: true,
      data: logs.map((log) => ({
        id: log.id,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        details: log.details,
        ipAddress: log.ipAddress,
        createdAt: log.createdAt.toISOString(),
        user: log.user
          ? {
              name: log.user.name,
              email: log.user.email,
              role: log.user.role,
            }
          : null,
      })),
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load audit logs",
    };
  }
}
