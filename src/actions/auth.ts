"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { signAuthToken } from "@/lib/auth/jwt";
import {
  clearAuthCookie,
  getSessionUser,
  setAuthCookie,
} from "@/lib/auth/session";
import { getRoleDashboardPath } from "@/lib/auth/rbac";
import { BCRYPT_SALT_ROUNDS } from "@/lib/config/constants";
import {
  loginSchema,
  registerPatientSchema,
  type LoginInput,
  type RegisterPatientInput,
} from "@/lib/validations/auth";
import { generateDocumentNumber } from "@/lib/utils";
import { recordAuditLog } from "@/actions/audit";
import type { ActionResult, SessionUser, UserRole } from "@/types";

export async function loginAction(
  input: LoginInput
): Promise<ActionResult<{ role: UserRole; redirectTo: string }>> {
  try {
    const parsed = loginSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid login credentials",
      };
    }

    const { email, password } = parsed.data;

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        passwordHash: true,
        isActive: true,
      },
    });

    if (!user) {
      return { success: false, error: "Invalid email or password" };
    }

    if (!user.isActive) {
      return {
        success: false,
        error: "Your account has been deactivated. Please contact the hospital administrator.",
      };
    }

    const passwordValid = await bcrypt.compare(password, user.passwordHash);
    if (!passwordValid) {
      return { success: false, error: "Invalid email or password" };
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const token = await signAuthToken({
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });

    await setAuthCookie(token);

    await recordAuditLog({
      userId: user.id,
      action: "LOGIN",
      entityType: "User",
      entityId: user.id,
      details: `User ${user.email} (${user.role}) logged in`,
    });

    return {
      success: true,
      data: {
        role: user.role,
        redirectTo: getRoleDashboardPath(user.role),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Authentication failed",
    };
  }
}

export async function registerPatientAction(
  input: RegisterPatientInput
): Promise<ActionResult<{ role: UserRole; redirectTo: string; mrn: string }>> {
  try {
    const parsed = registerPatientSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid registration details",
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
        error: "An account with this email already exists",
      };
    }

    const passwordHash = await bcrypt.hash(data.password, BCRYPT_SALT_ROUNDS);
    const mrn = generateDocumentNumber("HMS-P");

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: data.email,
          name: data.name,
          phone: data.phone,
          passwordHash,
          role: "PATIENT",
          isActive: true,
          lastLoginAt: new Date(),
        },
      });

      const patient = await tx.patient.create({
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
      });

      await tx.notification.create({
        data: {
          userId: user.id,
          title: "Welcome to Hospital Management System",
          message: `Your patient account has been created with Medical Record Number ${patient.mrn}.`,
          type: "SYSTEM",
          link: "/patient",
        },
      });

      return { user, patient };
    }, { timeout: 15000, maxWait: 10000 });

    const token = await signAuthToken({
      sub: created.user.id,
      email: created.user.email,
      name: created.user.name,
      role: created.user.role,
    });

    await setAuthCookie(token);

    await recordAuditLog({
      userId: created.user.id,
      action: "PATIENT_CREATED",
      entityType: "Patient",
      entityId: created.patient.id,
      details: `Patient self-registered (${created.patient.mrn})`,
    });

    revalidatePath("/admin/patients");
    revalidatePath("/receptionist");

    return {
      success: true,
      data: {
        role: "PATIENT",
        redirectTo: "/patient",
        mrn: created.patient.mrn,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Registration failed",
    };
  }
}

export async function logoutAction(): Promise<ActionResult> {
  try {
    const user = await getSessionUser();
    await clearAuthCookie();

    if (user) {
      await recordAuditLog({
        userId: user.id,
        action: "LOGOUT",
        entityType: "User",
        entityId: user.id,
        details: `User ${user.email} logged out`,
      });
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Logout failed",
    };
  }
}

export async function getAuthUserAction(): Promise<ActionResult<SessionUser | null>> {
  try {
    const user = await getSessionUser();
    return { success: true, data: user };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to verify session",
    };
  }
}
