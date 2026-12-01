import type { UserRole } from "@prisma/client";
import { getSessionUser } from "@/lib/auth/session";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import type { SessionUser } from "@/types";

export class UnauthorizedError extends Error {
  constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "Insufficient permissions for this action") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/**
 * Require a verified, active authenticated user from PostgreSQL.
 */
export async function requireAuth(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new UnauthorizedError();
  }
  return user;
}

/**
 * Require an authenticated user whose database role is in the allowedRoles list.
 */
export async function requireRole(
  allowedRoles: UserRole[]
): Promise<SessionUser> {
  const user = await requireAuth();
  if (!allowedRoles.includes(user.role)) {
    throw new ForbiddenError(
      `Role ${user.role} is not authorized to perform this operation.`
    );
  }
  return user;
}

export function getRoleDashboardPath(role: UserRole): string {
  return ROLE_DASHBOARD_ROUTES[role] ?? "/login";
}
