import { z } from "zod";

export const customBillItemSchema = z.object({
  description: z.string().trim().min(2, "Item description is required").max(150),
  quantity: z.coerce.number().int().min(1).max(100),
  unitPrice: z.coerce.number().positive("Unit price must be > 0").max(1000000),
});

export const createCustomBillSchema = z.object({
  patientId: z.string().min(1, "Patient is required"),
  doctorId: z.string().min(1).optional().or(z.literal("")),
  appointmentId: z.string().min(1).optional().or(z.literal("")),
  consultationFee: z.coerce.number().min(0).max(500000).default(0),
  customItems: z.array(customBillItemSchema).default([]),
  discountPercent: z.coerce.number().min(0).max(100).default(0),
  gstPercent: z.coerce.number().min(0).max(28).optional(),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});

export const recordPaymentSchema = z.object({
  billId: z.string().min(1, "Bill ID is required"),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  paymentMethod: z.enum([
    "CASH",
    "CARD",
    "UPI",
    "INSURANCE",
    "NET_BANKING",
  ]),
  transactionReference: z
    .string()
    .trim()
    .max(120)
    .optional()
    .or(z.literal("")),
  notes: z.string().trim().max(400).optional().or(z.literal("")),
});

export const systemSettingUpdateSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9_]+$/, "Setting key must be lowercase snake_case"),
  value: z.string().trim().min(1, "Value is required").max(500),
  description: z.string().trim().max(300).optional().or(z.literal("")),
  category: z.string().trim().max(50).default("GENERAL"),
});

export type CreateCustomBillInput = z.infer<typeof createCustomBillSchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
export type SystemSettingUpdateInput = z.infer<typeof systemSettingUpdateSchema>;
