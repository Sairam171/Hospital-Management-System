import type { UserRole, AppointmentStatus, PaymentStatus, PaymentMethod } from "@prisma/client";

export type { UserRole, AppointmentStatus, PaymentStatus, PaymentMethod };

export interface AuthTokenPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  iat?: number;
  exp?: number;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  doctorId?: string | null;
  patientId?: string | null;
}

export interface ActionResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface MedicationItem {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions?: string;
}

export interface BillingLineItem {
  description: string;
  category: "CONSULTATION" | "MEDICATION" | "LAB_REPORT" | "OTHER";
  quantity: number;
  unitPrice: number;
  total: number;
}
