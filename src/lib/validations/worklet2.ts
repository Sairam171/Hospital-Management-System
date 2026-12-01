import { z } from "zod";
import { MEDICAL_REPORT_CATEGORIES } from "@/lib/config/constants";
import { timeToMinutes } from "@/lib/domain/scheduling";

const hhmmRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const doctorScheduleEntrySchema = z
  .object({
    doctorId: z.string().min(1).optional(),
    dayOfWeek: z.coerce.number().int().min(0).max(6),
    startTime: z.string().regex(hhmmRegex, "Start time must be HH:mm"),
    endTime: z.string().regex(hhmmRegex, "End time must be HH:mm"),
    breakStartTime: z
      .string()
      .regex(hhmmRegex, "Break start must be HH:mm")
      .optional()
      .or(z.literal(""))
      .nullable(),
    breakEndTime: z
      .string()
      .regex(hhmmRegex, "Break end must be HH:mm")
      .optional()
      .or(z.literal(""))
      .nullable(),
    slotDurationMinutes: z.coerce
      .number()
      .int()
      .min(15)
      .max(120)
      .default(30),
    isActive: z.boolean().default(true),
  })
  .refine((d) => timeToMinutes(d.startTime) < timeToMinutes(d.endTime), {
    message: "End time must be after start time",
    path: ["endTime"],
  })
  .refine(
    (d) => {
      const hasStart = Boolean(d.breakStartTime);
      const hasEnd = Boolean(d.breakEndTime);
      if (hasStart !== hasEnd) return false;
      if (!hasStart || !hasEnd) return true;
      const bStart = timeToMinutes(d.breakStartTime!);
      const bEnd = timeToMinutes(d.breakEndTime!);
      const wStart = timeToMinutes(d.startTime);
      const wEnd = timeToMinutes(d.endTime);
      return bStart < bEnd && bStart >= wStart && bEnd <= wEnd;
    },
    {
      message:
        "Break start and end times must both be set and lie within working hours",
      path: ["breakEndTime"],
    }
  );

export const createDoctorLeaveSchema = z
  .object({
    doctorId: z.string().min(1).optional(),
    startDate: z.string().regex(dateRegex, "Start date must be YYYY-MM-DD"),
    endDate: z.string().regex(dateRegex, "End date must be YYYY-MM-DD"),
    reason: z
      .string()
      .trim()
      .min(3, "Leave reason must be at least 3 characters")
      .max(300),
  })
  .refine((d) => d.startDate <= d.endDate, {
    message: "Leave end date cannot be before start date",
    path: ["endDate"],
  });

export const bookAppointmentSchema = z.object({
  patientId: z.string().min(1).optional(),
  doctorId: z.string().min(1, "Doctor is required"),
  appointmentDate: z.string().regex(dateRegex, "Date must be YYYY-MM-DD"),
  timeSlot: z.string().regex(hhmmRegex, "Time slot must be HH:mm"),
  type: z.enum(["IN_PERSON", "FOLLOW_UP", "EMERGENCY"]).default("IN_PERSON"),
  reason: z.string().trim().max(500).optional().or(z.literal("")),
});

export const rescheduleAppointmentSchema = z.object({
  appointmentId: z.string().min(1, "Appointment ID is required"),
  appointmentDate: z.string().regex(dateRegex, "Date must be YYYY-MM-DD"),
  timeSlot: z.string().regex(hhmmRegex, "Time slot must be HH:mm"),
  reason: z.string().trim().max(500).optional().or(z.literal("")),
});

export const cancelAppointmentSchema = z.object({
  appointmentId: z.string().min(1, "Appointment ID is required"),
  cancellationReason: z.string().trim().max(500).optional().or(z.literal("")),
});

export const reassignDoctorSchema = z.object({
  appointmentId: z.string().min(1),
  newDoctorId: z.string().min(1, "Target doctor is required"),
});

export const medicationItemSchema = z.object({
  name: z.string().trim().min(1, "Medication name is required").max(150),
  dosage: z.string().trim().min(1, "Dosage is required").max(80),
  frequency: z.string().trim().min(1, "Frequency is required").max(80),
  duration: z.string().trim().min(1, "Duration is required").max(80),
  instructions: z.string().trim().max(250).optional().or(z.literal("")),
});

export const createPrescriptionSchema = z.object({
  appointmentId: z.string().min(1, "Appointment ID is required"),
  diagnosis: z.string().trim().min(2, "Diagnosis is required").max(500),
  symptoms: z.string().trim().max(1000).optional().or(z.literal("")),
  clinicalNotes: z.string().trim().max(2000).optional().or(z.literal("")),
  followUpDate: z
    .string()
    .regex(dateRegex, "Follow-up date must be YYYY-MM-DD")
    .optional()
    .or(z.literal("")),
  medications: z
    .array(medicationItemSchema)
    .min(1, "Add at least one medication to the prescription"),
});

export const createMedicalReportSchema = z.object({
  patientId: z.string().min(1, "Patient is required"),
  appointmentId: z.string().min(1).optional().or(z.literal("")),
  title: z.string().trim().min(2, "Report title is required").max(150),
  category: z.enum(MEDICAL_REPORT_CATEGORIES),
  summary: z.string().trim().max(1000).optional().or(z.literal("")),
  findings: z.string().trim().max(2000).optional().or(z.literal("")),
  fileUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) =>
        !val ||
        val.startsWith("https://") ||
        val.startsWith("http://") ||
        val.startsWith("/"),
      "File URL must be an http(s) URL or relative path"
    )
    .optional()
    .or(z.literal("")),
  reportDate: z
    .string()
    .regex(dateRegex, "Report date must be YYYY-MM-DD")
    .optional()
    .or(z.literal("")),
});

export type DoctorScheduleEntryInput = z.infer<typeof doctorScheduleEntrySchema>;
export type CreateDoctorLeaveInput = z.infer<typeof createDoctorLeaveSchema>;
export type BookAppointmentInput = z.infer<typeof bookAppointmentSchema>;
export type RescheduleAppointmentInput = z.infer<
  typeof rescheduleAppointmentSchema
>;
export type CancelAppointmentInput = z.infer<typeof cancelAppointmentSchema>;
export type ReassignDoctorInput = z.infer<typeof reassignDoctorSchema>;
export type CreatePrescriptionInput = z.infer<typeof createPrescriptionSchema>;
export type CreateMedicalReportInput = z.infer<typeof createMedicalReportSchema>;
