import type { UserRole } from "@prisma/client";

export const AUTH_COOKIE_NAME = "hms_auth_token";
export const AUTH_TOKEN_EXPIRY = "7d";
export const AUTH_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const BCRYPT_SALT_ROUNDS = 10;

export const ROLE_DASHBOARD_ROUTES: Record<UserRole, string> = {
  ADMIN: "/admin",
  DOCTOR: "/doctor",
  RECEPTIONIST: "/receptionist",
  PATIENT: "/patient",
};

export const PROTECTED_ROUTE_PREFIXES = [
  "/admin",
  "/doctor",
  "/patient",
  "/receptionist",
  "/dashboard",
] as const;

export const BILLING_DEFAULTS = {
  MEDICATION_CHARGE_PER_ITEM: 250,
  LAB_REPORT_CHARGE: 750,
  MAX_LINKED_LAB_REPORTS: 2,
  DEFAULT_GST_PERCENT: 5,
} as const;

export const NOTIFICATION_POLL_INTERVAL_MS = 20_000;

export const MEDICAL_REPORT_CATEGORIES = [
  "Blood Test",
  "MRI",
  "X-Ray",
  "CT Scan",
  "ECG",
  "Ultrasound",
  "Urine Analysis",
  "Pathology",
  "Other",
] as const;
