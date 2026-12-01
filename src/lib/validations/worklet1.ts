import { z } from "zod";

export const departmentSchema = z.object({
  name: z.string().trim().min(2, "Department name is required").max(100),
  code: z
    .string()
    .trim()
    .min(2, "Department code must be 2–10 characters")
    .max(10)
    .toUpperCase(),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  floor: z.string().trim().max(40).optional().or(z.literal("")),
  phoneExtension: z.string().trim().max(20).optional().or(z.literal("")),
  isActive: z.boolean().default(true),
});

export const createDoctorSchema = z.object({
  name: z.string().trim().min(2, "Doctor name is required").max(100),
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s()]{10,15}$/, "Valid phone number is required"),
  password: z.string().min(8, "Initial password must be at least 8 characters"),
  departmentId: z.string().min(1, "Department is required"),
  specialization: z.string().trim().min(2, "Specialization is required").max(120),
  qualification: z.string().trim().min(2, "Qualification is required").max(150),
  experienceYears: z.coerce.number().int().min(0).max(70).default(0),
  consultationFee: z.coerce
    .number()
    .positive("Consultation fee must be greater than 0")
    .max(100000),
  licenseNumber: z.string().trim().max(60).optional().or(z.literal("")),
  bio: z.string().trim().max(1000).optional().or(z.literal("")),
  isAvailable: z.boolean().default(true),
});

export const updateDoctorSchema = z.object({
  doctorId: z.string().min(1),
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().regex(/^[0-9+\-\s()]{10,15}$/, "Valid phone number is required"),
  departmentId: z.string().min(1),
  specialization: z.string().trim().min(2).max(120),
  qualification: z.string().trim().min(2).max(150),
  experienceYears: z.coerce.number().int().min(0).max(70),
  consultationFee: z.coerce.number().positive().max(100000),
  licenseNumber: z.string().trim().max(60).optional().or(z.literal("")),
  bio: z.string().trim().max(1000).optional().or(z.literal("")),
  isAvailable: z.boolean(),
});

export const createPatientSchema = z.object({
  name: z.string().trim().min(2, "Patient name is required").max(100),
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s()]{10,15}$/, "Valid phone number is required"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  dateOfBirth: z.string().optional().or(z.literal("")),
  gender: z.enum(["MALE", "FEMALE", "OTHER"]).optional().or(z.literal("")),
  bloodGroup: z
    .enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])
    .optional()
    .or(z.literal("")),
  address: z.string().trim().max(250).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Pincode must be 6 digits")
    .optional()
    .or(z.literal("")),
  emergencyContactName: z.string().trim().max(100).optional().or(z.literal("")),
  emergencyContactPhone: z.string().trim().max(15).optional().or(z.literal("")),
  allergies: z.string().trim().max(500).optional().or(z.literal("")),
  chronicConditions: z.string().trim().max(500).optional().or(z.literal("")),
});

export const updatePatientProfileSchema = z.object({
  patientId: z.string().min(1).optional(),
  name: z.string().trim().min(2, "Name is required").max(100),
  phone: z.string().trim().regex(/^[0-9+\-\s()]{10,15}$/, "Valid phone number is required"),
  dateOfBirth: z.string().optional().or(z.literal("")),
  gender: z.enum(["MALE", "FEMALE", "OTHER"]).optional().or(z.literal("")),
  bloodGroup: z
    .enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])
    .optional()
    .or(z.literal("")),
  address: z.string().trim().max(250).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Pincode must be 6 digits")
    .optional()
    .or(z.literal("")),
  emergencyContactName: z.string().trim().max(100).optional().or(z.literal("")),
  emergencyContactPhone: z.string().trim().max(15).optional().or(z.literal("")),
  allergies: z.string().trim().max(500).optional().or(z.literal("")),
  chronicConditions: z.string().trim().max(500).optional().or(z.literal("")),
});

export type DepartmentInput = z.infer<typeof departmentSchema>;
export type CreateDoctorInput = z.infer<typeof createDoctorSchema>;
export type UpdateDoctorInput = z.infer<typeof updateDoctorSchema>;
export type CreatePatientInput = z.infer<typeof createPatientSchema>;
export type UpdatePatientProfileInput = z.infer<typeof updatePatientProfileSchema>;
