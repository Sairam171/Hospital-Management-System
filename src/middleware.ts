import { NextResponse, type NextRequest } from "next/server";
import { verifyAuthToken } from "@/lib/auth/jwt";
import {
  AUTH_COOKIE_NAME,
  ROLE_DASHBOARD_ROUTES,
} from "@/lib/config/constants";
import type { UserRole } from "@/types";

const ROLE_ROUTE_PERMISSIONS: Array<{ prefix: string; roles: UserRole[] }> = [
  { prefix: "/admin", roles: ["ADMIN"] },
  { prefix: "/doctor", roles: ["DOCTOR"] },
  { prefix: "/patient", roles: ["PATIENT"] },
  { prefix: "/receptionist", roles: ["RECEPTIONIST"] },
  { prefix: "/reports", roles: ["ADMIN"] },
  { prefix: "/billing", roles: ["ADMIN", "RECEPTIONIST", "DOCTOR", "PATIENT"] },
];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isDashboardShortcut =
    pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  const matchedPolicy = ROLE_ROUTE_PERMISSIONS.find(
    (entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`)
  );

  if (!isDashboardShortcut && !matchedPolicy) {
    return NextResponse.next();
  }

  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const payload = await verifyAuthToken(token);
  if (!payload) {
    const loginUrl = new URL("/login", request.url);
    const response = NextResponse.redirect(loginUrl);
    response.cookies.delete(AUTH_COOKIE_NAME);
    return response;
  }

  const homePath = ROLE_DASHBOARD_ROUTES[payload.role] ?? "/login";

  if (isDashboardShortcut) {
    return NextResponse.redirect(new URL(homePath, request.url));
  }

  if (matchedPolicy && !matchedPolicy.roles.includes(payload.role)) {
    return NextResponse.redirect(new URL(homePath, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/doctor/:path*",
    "/patient/:path*",
    "/receptionist/:path*",
    "/dashboard/:path*",
    "/billing/:path*",
    "/reports/:path*",
  ],
};
