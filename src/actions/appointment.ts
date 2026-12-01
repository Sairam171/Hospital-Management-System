"use server";

import { revalidatePath } from "next/cache";
import type { AppointmentStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/auth/rbac";
import { appointmentRequestQueue } from "@/lib/queue/appointment-queue";
import {
  bookAppointmentWithConcurrencyProtection,
  isPrismaUniqueConstraintError,
} from "@/lib/domain/booking-engine";
import {
  computeAvailableSlots,
  formatDateYYYYMMDD,
  generateTimeSlots,
  getDayOfWeekUTC,
  isSlotInPast,
  normalizeDateToUtcMidnight,
  type SlotAvailability,
} from "@/lib/domain/scheduling";
import {
  bookAppointmentSchema,
  cancelAppointmentSchema,
  createDoctorLeaveSchema,
  doctorScheduleEntrySchema,
  reassignDoctorSchema,
  rescheduleAppointmentSchema,
  type BookAppointmentInput,
  type CancelAppointmentInput,
  type CreateDoctorLeaveInput,
  type DoctorScheduleEntryInput,
  type ReassignDoctorInput,
  type RescheduleAppointmentInput,
} from "@/lib/validations/worklet2";
import { recordAuditLog } from "@/actions/audit";
import type { ActionResult } from "@/types";

export interface DoctorScheduleDTO {
  id: string;
  doctorId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  breakStartTime: string | null;
  breakEndTime: string | null;
  slotDurationMinutes: number;
  isActive: boolean;
}

export interface DoctorLeaveDTO {
  id: string;
  doctorId: string;
  doctorName: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: string;
}

export interface AppointmentDTO {
  id: string;
  appointmentNumber: string;
  patientId: string;
  patientName: string;
  patientMrn: string;
  doctorId: string;
  doctorName: string;
  departmentName: string;
  consultationFee: number;
  appointmentDate: string;
  timeSlot: string;
  endTime: string;
  status: AppointmentStatus;
  type: string;
  reason: string | null;
  notes: string | null;
  cancellationReason: string | null;
  hasPrescription: boolean;
  hasBill: boolean;
  createdAt: string;
}

export async function getDoctorSchedulesAction(
  doctorId?: string
): Promise<ActionResult<DoctorScheduleDTO[]>> {
  try {
    const actor = await requireAuth();
    const targetDoctorId =
      actor.role === "DOCTOR" && !doctorId ? actor.doctorId : doctorId;

    if (!targetDoctorId) {
      return { success: false, error: "Doctor ID is required" };
    }

    const schedules = await prisma.doctorSchedule.findMany({
      where: { doctorId: targetDoctorId },
      orderBy: { dayOfWeek: "asc" },
    });

    return {
      success: true,
      data: schedules.map((s) => ({
        id: s.id,
        doctorId: s.doctorId,
        dayOfWeek: s.dayOfWeek,
        startTime: s.startTime,
        endTime: s.endTime,
        breakStartTime: s.breakStartTime,
        breakEndTime: s.breakEndTime,
        slotDurationMinutes: s.slotDurationMinutes,
        isActive: s.isActive,
      })),
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load schedules",
    };
  }
}

export async function upsertDoctorScheduleAction(
  input: DoctorScheduleEntryInput
): Promise<ActionResult<DoctorScheduleDTO>> {
  try {
    const actor = await requireRole(["ADMIN", "DOCTOR"]);
    const parsed = doctorScheduleEntrySchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid schedule entry",
      };
    }

    const data = parsed.data;
    const targetDoctorId =
      actor.role === "DOCTOR" ? actor.doctorId : data.doctorId;

    if (!targetDoctorId) {
      return { success: false, error: "Doctor ID is required" };
    }
    if (actor.role === "DOCTOR" && data.doctorId && data.doctorId !== actor.doctorId) {
      return { success: false, error: "Cannot edit another doctor's schedule" };
    }

    const schedule = await prisma.doctorSchedule.upsert({
      where: {
        doctorId_dayOfWeek: {
          doctorId: targetDoctorId,
          dayOfWeek: data.dayOfWeek,
        },
      },
      create: {
        doctorId: targetDoctorId,
        dayOfWeek: data.dayOfWeek,
        startTime: data.startTime,
        endTime: data.endTime,
        breakStartTime: data.breakStartTime || null,
        breakEndTime: data.breakEndTime || null,
        slotDurationMinutes: data.slotDurationMinutes,
        isActive: data.isActive,
      },
      update: {
        startTime: data.startTime,
        endTime: data.endTime,
        breakStartTime: data.breakStartTime || null,
        breakEndTime: data.breakEndTime || null,
        slotDurationMinutes: data.slotDurationMinutes,
        isActive: data.isActive,
      },
    });

    await recordAuditLog({
      userId: actor.id,
      action: "DOCTOR_SCHEDULE_UPDATED",
      entityType: "DoctorSchedule",
      entityId: schedule.id,
      details: `Updated schedule for day ${schedule.dayOfWeek} (${schedule.startTime}-${schedule.endTime})`,
    });

    revalidatePath("/doctor/schedule");
    revalidatePath("/admin/appointments");
    revalidatePath("/patient");

    return {
      success: true,
      data: {
        id: schedule.id,
        doctorId: schedule.doctorId,
        dayOfWeek: schedule.dayOfWeek,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        breakStartTime: schedule.breakStartTime,
        breakEndTime: schedule.breakEndTime,
        slotDurationMinutes: schedule.slotDurationMinutes,
        isActive: schedule.isActive,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to save schedule",
    };
  }
}

export async function getDoctorLeavesAction(
  doctorId?: string
): Promise<ActionResult<DoctorLeaveDTO[]>> {
  try {
    const actor = await requireRole(["ADMIN", "DOCTOR", "RECEPTIONIST"]);
    const where: Prisma.DoctorLeaveWhereInput = {};
    if (actor.role === "DOCTOR") {
      if (!actor.doctorId) return { success: true, data: [] };
      where.doctorId = actor.doctorId;
    } else if (doctorId) {
      where.doctorId = doctorId;
    }

    const leaves = await prisma.doctorLeave.findMany({
      where,
      orderBy: { startDate: "desc" },
      include: {
        doctor: {
          include: { user: { select: { name: true } } },
        },
      },
    });

    return {
      success: true,
      data: leaves.map((l) => ({
        id: l.id,
        doctorId: l.doctorId,
        doctorName: l.doctor.user.name,
        startDate: formatDateYYYYMMDD(l.startDate),
        endDate: formatDateYYYYMMDD(l.endDate),
        reason: l.reason,
        status: l.status,
      })),
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load leaves",
    };
  }
}

export async function createDoctorLeaveAction(
  input: CreateDoctorLeaveInput
): Promise<
  ActionResult<{ leave: DoctorLeaveDTO; affectedAppointmentsCount: number }>
> {
  try {
    const actor = await requireRole(["ADMIN", "DOCTOR"]);
    const parsed = createDoctorLeaveSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid leave request",
      };
    }

    const data = parsed.data;
    const targetDoctorId =
      actor.role === "DOCTOR" ? actor.doctorId : data.doctorId;

    if (!targetDoctorId) {
      return { success: false, error: "Doctor ID is required" };
    }
    if (actor.role === "DOCTOR" && data.doctorId && data.doctorId !== actor.doctorId) {
      return { success: false, error: "Cannot submit leave for another doctor" };
    }

    const startDate = normalizeDateToUtcMidnight(data.startDate);
    const endDate = normalizeDateToUtcMidnight(data.endDate);

    const result = await prisma.$transaction(async (tx) => {
      const doctor = await tx.doctor.findUnique({
        where: { id: targetDoctorId },
        include: { user: { select: { name: true } } },
      });

      if (!doctor) {
        throw new Error("Doctor record not found");
      }

      const leave = await tx.doctorLeave.create({
        data: {
          doctorId: doctor.id,
          startDate,
          endDate,
          reason: data.reason,
          status: "APPROVED",
        },
      });

      const affectedAppointments = await tx.appointment.findMany({
        where: {
          doctorId: doctor.id,
          appointmentDate: { gte: startDate, lte: endDate },
          status: { in: ["SCHEDULED", "CONFIRMED"] },
        },
        include: {
          patient: { include: { user: { select: { id: true } } } },
        },
      });

      if (affectedAppointments.length > 0) {
        await tx.notification.createMany({
          data: affectedAppointments.map((apt) => ({
            userId: apt.patient.user.id,
            title: "Doctor Leave Notice",
            message: `Dr. ${doctor.user.name} is on leave (${data.startDate} to ${data.endDate}: ${data.reason}). Your appointment ${apt.appointmentNumber} on ${formatDateYYYYMMDD(apt.appointmentDate)} at ${apt.timeSlot} may require rescheduling.`,
            type: "DOCTOR_LEAVE",
            link: "/patient",
          })),
        });
      }

      return {
        leave: {
          id: leave.id,
          doctorId: leave.doctorId,
          doctorName: doctor.user.name,
          startDate: data.startDate,
          endDate: data.endDate,
          reason: leave.reason,
          status: leave.status,
        },
        affectedAppointmentsCount: affectedAppointments.length,
      };
    }, { timeout: 15000, maxWait: 10000 });

    await recordAuditLog({
      userId: actor.id,
      action: "DOCTOR_LEAVE_CREATED",
      entityType: "DoctorLeave",
      entityId: result.leave.id,
      details: `Leave scheduled ${data.startDate}..${data.endDate} (${result.affectedAppointmentsCount} affected appointments notified)`,
    });

    revalidatePath("/doctor/schedule");
    revalidatePath("/admin/appointments");
    revalidatePath("/patient");

    return { success: true, data: result };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to create leave",
    };
  }
}

export async function cancelDoctorLeaveAction(
  leaveId: string
): Promise<ActionResult> {
  try {
    const actor = await requireRole(["ADMIN", "DOCTOR"]);
    const existing = await prisma.doctorLeave.findUnique({
      where: { id: leaveId },
    });

    if (!existing) {
      return { success: false, error: "Leave record not found" };
    }
    if (actor.role === "DOCTOR" && existing.doctorId !== actor.doctorId) {
      return { success: false, error: "Cannot cancel another doctor's leave" };
    }

    await prisma.doctorLeave.update({
      where: { id: leaveId },
      data: { status: "CANCELLED" },
    });

    await recordAuditLog({
      userId: actor.id,
      action: "DOCTOR_LEAVE_CANCELLED",
      entityType: "DoctorLeave",
      entityId: leaveId,
      details: "Cancelled doctor leave entry",
    });

    revalidatePath("/doctor/schedule");
    revalidatePath("/admin/appointments");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to cancel leave",
    };
  }
}

export async function getAvailableSlotsAction(
  doctorId: string,
  dateStr: string,
  patientId?: string
): Promise<ActionResult<SlotAvailability[]>> {
  try {
    const actor = await requireAuth();
    const normalizedDate = normalizeDateToUtcMidnight(dateStr);
    const dayOfWeek = getDayOfWeekUTC(normalizedDate);

    const targetPatientId =
      actor.role === "PATIENT" ? actor.patientId ?? undefined : patientId;

    const [doctor, schedule, leave, doctorAppointments, patientAppointments] =
      await Promise.all([
        prisma.doctor.findUnique({
          where: { id: doctorId },
          include: { user: { select: { isActive: true } } },
        }),
        prisma.doctorSchedule.findUnique({
          where: {
            doctorId_dayOfWeek: { doctorId, dayOfWeek },
          },
        }),
        prisma.doctorLeave.findFirst({
          where: {
            doctorId,
            status: "APPROVED",
            startDate: { lte: normalizedDate },
            endDate: { gte: normalizedDate },
          },
        }),
        prisma.appointment.findMany({
          where: {
            doctorId,
            appointmentDate: normalizedDate,
            status: { not: "CANCELLED" },
          },
          select: { timeSlot: true },
        }),
        targetPatientId
          ? prisma.appointment.findMany({
              where: {
                patientId: targetPatientId,
                appointmentDate: normalizedDate,
                status: { not: "CANCELLED" },
              },
              select: { timeSlot: true },
            })
          : Promise.resolve([]),
      ]);

    if (!doctor) {
      return { success: false, error: "Doctor not found" };
    }

    const slots = computeAvailableSlots({
      dateStr,
      schedule,
      onLeave: Boolean(leave),
      leaveReason: leave?.reason,
      doctorActive: doctor.isAvailable && doctor.user.isActive,
      bookedDoctorSlots: new Set(doctorAppointments.map((a) => a.timeSlot)),
      bookedPatientSlots: new Set(patientAppointments.map((a) => a.timeSlot)),
    });

    return { success: true, data: slots };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to check availability",
    };
  }
}

export async function bookAppointmentAction(
  input: BookAppointmentInput
): Promise<ActionResult<{ appointmentNumber: string; id: string }>> {
  try {
    const actor = await requireRole(["ADMIN", "RECEPTIONIST", "PATIENT"]);
    const parsed = bookAppointmentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid booking input",
      };
    }

    const data = parsed.data;
    const targetPatientId =
      actor.role === "PATIENT" ? actor.patientId : data.patientId;

    if (!targetPatientId) {
      return { success: false, error: "Patient selection is required" };
    }
    if (
      actor.role === "PATIENT" &&
      data.patientId &&
      data.patientId !== actor.patientId
    ) {
      return {
        success: false,
        error: "Patients can only book appointments for themselves",
      };
    }

    const result = await bookAppointmentWithConcurrencyProtection(
      prisma,
      { userId: actor.id, role: actor.role, patientId: actor.patientId },
      {
        patientId: targetPatientId,
        doctorId: data.doctorId,
        appointmentDate: data.appointmentDate,
        timeSlot: data.timeSlot,
        type: data.type,
        reason: data.reason,
      }
    );

    if (!result.success || !result.data) {
      return { success: false, error: result.error };
    }

    await recordAuditLog({
      userId: actor.id,
      action: "APPOINTMENT_BOOKED",
      entityType: "Appointment",
      entityId: result.data.id,
      details: `Booked ${result.data.appointmentNumber} for ${data.appointmentDate} at ${result.data.timeSlot}`,
    });

    revalidatePath("/patient");
    revalidatePath("/doctor");
    revalidatePath("/receptionist");
    revalidatePath("/admin/appointments");
    revalidatePath("/admin");

    return {
      success: true,
      data: {
        id: result.data.id,
        appointmentNumber: result.data.appointmentNumber,
      },
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to book appointment",
    };
  }
}

export async function rescheduleAppointmentAction(
  input: RescheduleAppointmentInput
): Promise<ActionResult> {
  try {
    const actor = await requireRole(["ADMIN", "RECEPTIONIST", "PATIENT"]);
    const parsed = rescheduleAppointmentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid reschedule input",
      };
    }

    const data = parsed.data;
    const normalizedDate = normalizeDateToUtcMidnight(data.appointmentDate);

    if (isSlotInPast(data.appointmentDate, data.timeSlot)) {
      return {
        success: false,
        error: "Cannot reschedule an appointment to the past.",
      };
    }

    const dayOfWeek = getDayOfWeekUTC(normalizedDate);

    const outcome = await appointmentRequestQueue.enqueueAndRun(async () => {
      try {
        await prisma.$transaction(async (tx) => {
          const existing = await tx.appointment.findUnique({
            where: { id: data.appointmentId },
            include: {
              patient: { include: { user: { select: { id: true, name: true } } } },
              doctor: { include: { user: { select: { id: true, name: true, isActive: true } } } },
            },
          });

          if (!existing) {
            throw new Error("Appointment not found");
          }

          if (actor.role === "PATIENT" && existing.patientId !== actor.patientId) {
            throw new Error("You can only reschedule your own appointments");
          }

          if (!["SCHEDULED", "CONFIRMED"].includes(existing.status)) {
            throw new Error(
              `Cannot reschedule an appointment in ${existing.status} status`
            );
          }

          if (!existing.doctor.isAvailable || !existing.doctor.user.isActive) {
            throw new Error("Assigned doctor is currently unavailable");
          }

          const schedule = await tx.doctorSchedule.findUnique({
            where: {
              doctorId_dayOfWeek: {
                doctorId: existing.doctorId,
                dayOfWeek,
              },
            },
          });

          if (!schedule || !schedule.isActive) {
            throw new Error("Doctor has no working hours on the selected date");
          }

          const matchedSlot = generateTimeSlots(schedule).find(
            (s) => s.timeSlot === data.timeSlot
          );
          if (!matchedSlot) {
            throw new Error("Selected time slot is outside working hours or on break");
          }

          const leave = await tx.doctorLeave.findFirst({
            where: {
              doctorId: existing.doctorId,
              status: "APPROVED",
              startDate: { lte: normalizedDate },
              endDate: { gte: normalizedDate },
            },
          });
          if (leave) {
            throw new Error(`Doctor is on leave (${leave.reason})`);
          }

          const doctorConflict = await tx.appointment.findFirst({
            where: {
              id: { not: existing.id },
              doctorId: existing.doctorId,
              appointmentDate: normalizedDate,
              timeSlot: data.timeSlot,
              status: { not: "CANCELLED" },
            },
            select: { id: true },
          });
          if (doctorConflict) {
            throw new Error("Doctor already has an appointment at this slot");
          }

          const patientConflict = await tx.appointment.findFirst({
            where: {
              id: { not: existing.id },
              patientId: existing.patientId,
              appointmentDate: normalizedDate,
              timeSlot: data.timeSlot,
              status: { not: "CANCELLED" },
            },
            select: { id: true },
          });
          if (patientConflict) {
            throw new Error("Patient already has another appointment at this time");
          }

          await tx.appointment.update({
            where: { id: existing.id },
            data: {
              appointmentDate: normalizedDate,
              timeSlot: matchedSlot.timeSlot,
              endTime: matchedSlot.endTime,
              status: "CONFIRMED",
              notes: data.reason || existing.notes,
            },
          });

          await tx.notification.createMany({
            data: [
              {
                userId: existing.patient.user.id,
                title: "Appointment Rescheduled",
                message: `Appointment ${existing.appointmentNumber} with Dr. ${existing.doctor.user.name} moved to ${data.appointmentDate} at ${matchedSlot.timeSlot}.`,
                type: "APPOINTMENT_RESCHEDULE",
                link: "/patient",
              },
              {
                userId: existing.doctor.user.id,
                title: "Appointment Rescheduled",
                message: `${existing.patient.user.name} rescheduled ${existing.appointmentNumber} to ${data.appointmentDate} at ${matchedSlot.timeSlot}.`,
                type: "APPOINTMENT_RESCHEDULE",
                link: "/doctor",
              },
            ],
          });
        }, { timeout: 15000, maxWait: 10000 });

        return { success: true as const };
      } catch (err) {
        if (isPrismaUniqueConstraintError(err)) {
          return {
            success: false as const,
            error: "Slot conflict: another booking claimed this slot",
          };
        }
        return {
          success: false as const,
          error: err instanceof Error ? err.message : "Failed to reschedule",
        };
      }
    });

    if (!outcome.success) {
      return outcome;
    }

    await recordAuditLog({
      userId: actor.id,
      action: "APPOINTMENT_RESCHEDULED",
      entityType: "Appointment",
      entityId: data.appointmentId,
      details: `Rescheduled appointment to ${data.appointmentDate} ${data.timeSlot}`,
    });

    revalidatePath("/patient");
    revalidatePath("/doctor");
    revalidatePath("/receptionist");
    revalidatePath("/admin/appointments");

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Reschedule failed",
    };
  }
}

export async function cancelAppointmentAction(
  input: CancelAppointmentInput
): Promise<ActionResult> {
  try {
    const actor = await requireAuth();
    const parsed = cancelAppointmentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid cancellation request",
      };
    }

    const data = parsed.data;
    const existing = await prisma.appointment.findUnique({
      where: { id: data.appointmentId },
      include: {
        patient: { include: { user: { select: { id: true, name: true } } } },
        doctor: { include: { user: { select: { id: true, name: true } } } },
      },
    });

    if (!existing) {
      return { success: false, error: "Appointment not found" };
    }

    if (actor.role === "PATIENT" && existing.patientId !== actor.patientId) {
      return { success: false, error: "Cannot cancel another patient's appointment" };
    }
    if (actor.role === "DOCTOR" && existing.doctorId !== actor.doctorId) {
      return { success: false, error: "Cannot cancel another doctor's appointment" };
    }

    if (existing.status === "COMPLETED") {
      return { success: false, error: "Cannot cancel a completed consultation" };
    }
    if (existing.status === "CANCELLED") {
      return { success: false, error: "Appointment is already cancelled" };
    }

    await prisma.$transaction(async (tx) => {
      await tx.appointment.update({
        where: { id: existing.id },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancellationReason: data.cancellationReason || "Cancelled by user",
        },
      });

      await tx.notification.createMany({
        data: [
          {
            userId: existing.patient.user.id,
            title: "Appointment Cancelled",
            message: `Appointment ${existing.appointmentNumber} (${formatDateYYYYMMDD(existing.appointmentDate)} ${existing.timeSlot}) was cancelled.`,
            type: "APPOINTMENT_CANCELLATION",
            link: "/patient",
          },
          {
            userId: existing.doctor.user.id,
            title: "Appointment Cancelled",
            message: `Appointment ${existing.appointmentNumber} with ${existing.patient.user.name} was cancelled.`,
            type: "APPOINTMENT_CANCELLATION",
            link: "/doctor",
          },
        ],
      });
    }, { timeout: 15000, maxWait: 10000 });

    await recordAuditLog({
      userId: actor.id,
      action: "APPOINTMENT_CANCELLED",
      entityType: "Appointment",
      entityId: existing.id,
      details: `Cancelled ${existing.appointmentNumber}: ${data.cancellationReason || "N/A"}`,
    });

    revalidatePath("/patient");
    revalidatePath("/doctor");
    revalidatePath("/receptionist");
    revalidatePath("/admin/appointments");
    revalidatePath("/admin");

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Cancellation failed",
    };
  }
}

export async function checkInAppointmentAction(
  appointmentId: string
): Promise<ActionResult> {
  try {
    const actor = await requireRole(["ADMIN", "RECEPTIONIST"]);
    const apt = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: { id: true, status: true, appointmentNumber: true },
    });

    if (!apt) return { success: false, error: "Appointment not found" };
    if (!["SCHEDULED", "CONFIRMED"].includes(apt.status)) {
      return {
        success: false,
        error: `Cannot check in an appointment in ${apt.status} status`,
      };
    }

    await prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: "CHECKED_IN", checkedInAt: new Date() },
    });

    await recordAuditLog({
      userId: actor.id,
      action: "APPOINTMENT_CHECKED_IN",
      entityType: "Appointment",
      entityId: appointmentId,
      details: `Checked in ${apt.appointmentNumber}`,
    });

    revalidatePath("/receptionist");
    revalidatePath("/doctor");
    revalidatePath("/admin/appointments");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Check-in failed",
    };
  }
}

export async function startConsultationAction(
  appointmentId: string
): Promise<ActionResult> {
  try {
    const actor = await requireRole(["DOCTOR", "ADMIN"]);
    const apt = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: { id: true, doctorId: true, status: true, appointmentNumber: true },
    });

    if (!apt) return { success: false, error: "Appointment not found" };
    if (actor.role === "DOCTOR" && apt.doctorId !== actor.doctorId) {
      return { success: false, error: "You are not assigned to this appointment" };
    }
    if (!["CONFIRMED", "CHECKED_IN", "SCHEDULED"].includes(apt.status)) {
      return {
        success: false,
        error: `Cannot start consultation from ${apt.status} status`,
      };
    }

    await prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: "IN_PROGRESS", startedAt: new Date() },
    });

    await recordAuditLog({
      userId: actor.id,
      action: "CONSULTATION_STARTED",
      entityType: "Appointment",
      entityId: appointmentId,
      details: `Started consultation for ${apt.appointmentNumber}`,
    });

    revalidatePath("/doctor");
    revalidatePath("/receptionist");
    revalidatePath("/admin/appointments");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to start consultation",
    };
  }
}

export async function completeConsultationAction(
  appointmentId: string
): Promise<ActionResult> {
  try {
    const actor = await requireRole(["DOCTOR", "ADMIN"]);
    const apt = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: { id: true, doctorId: true, status: true, appointmentNumber: true },
    });

    if (!apt) return { success: false, error: "Appointment not found" };
    if (actor.role === "DOCTOR" && apt.doctorId !== actor.doctorId) {
      return { success: false, error: "You are not assigned to this appointment" };
    }
    if (apt.status !== "IN_PROGRESS") {
      return {
        success: false,
        error: "Only an IN_PROGRESS consultation can be marked completed",
      };
    }

    await prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: "COMPLETED", completedAt: new Date() },
    });

    await recordAuditLog({
      userId: actor.id,
      action: "CONSULTATION_COMPLETED",
      entityType: "Appointment",
      entityId: appointmentId,
      details: `Completed consultation for ${apt.appointmentNumber}`,
    });

    revalidatePath("/doctor");
    revalidatePath("/patient");
    revalidatePath("/admin/appointments");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to complete consultation",
    };
  }
}

export async function markNoShowAction(
  appointmentId: string
): Promise<ActionResult> {
  try {
    const actor = await requireRole(["ADMIN", "RECEPTIONIST", "DOCTOR"]);
    const apt = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: { id: true, doctorId: true, status: true, appointmentNumber: true },
    });

    if (!apt) return { success: false, error: "Appointment not found" };
    if (actor.role === "DOCTOR" && apt.doctorId !== actor.doctorId) {
      return { success: false, error: "Not authorized for another doctor's appointment" };
    }
    if (!["SCHEDULED", "CONFIRMED", "CHECKED_IN"].includes(apt.status)) {
      return {
        success: false,
        error: `Cannot mark no-show from ${apt.status} status`,
      };
    }

    await prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: "NO_SHOW" },
    });

    await recordAuditLog({
      userId: actor.id,
      action: "APPOINTMENT_NO_SHOW",
      entityType: "Appointment",
      entityId: appointmentId,
      details: `Marked ${apt.appointmentNumber} as NO_SHOW`,
    });

    revalidatePath("/receptionist");
    revalidatePath("/doctor");
    revalidatePath("/admin/appointments");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to mark no-show",
    };
  }
}

export async function reassignAppointmentDoctorAction(
  input: ReassignDoctorInput
): Promise<ActionResult> {
  try {
    const actor = await requireRole(["ADMIN", "RECEPTIONIST"]);
    const parsed = reassignDoctorSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid reassignment request",
      };
    }

    const { appointmentId, newDoctorId } = parsed.data;

    const outcome = await appointmentRequestQueue.enqueueAndRun(async () => {
      try {
        await prisma.$transaction(async (tx) => {
          const apt = await tx.appointment.findUnique({
            where: { id: appointmentId },
            include: {
              patient: { include: { user: { select: { id: true } } } },
            },
          });
          if (!apt) throw new Error("Appointment not found");
          if (!["SCHEDULED", "CONFIRMED", "CHECKED_IN"].includes(apt.status)) {
            throw new Error(`Cannot reassign appointment in ${apt.status} status`);
          }

          const newDoctor = await tx.doctor.findUnique({
            where: { id: newDoctorId },
            include: { user: { select: { id: true, name: true, isActive: true } } },
          });
          if (!newDoctor || !newDoctor.isAvailable || !newDoctor.user.isActive) {
            throw new Error("Target doctor is unavailable");
          }

          const dayOfWeek = getDayOfWeekUTC(apt.appointmentDate);
          const schedule = await tx.doctorSchedule.findUnique({
            where: {
              doctorId_dayOfWeek: { doctorId: newDoctor.id, dayOfWeek },
            },
          });
          if (!schedule || !schedule.isActive) {
            throw new Error("Target doctor does not work on that day");
          }

          const slotMatch = generateTimeSlots(schedule).some(
            (s) => s.timeSlot === apt.timeSlot
          );
          if (!slotMatch) {
            throw new Error(
              "Appointment slot falls outside the target doctor's hours or during a break"
            );
          }

          const leave = await tx.doctorLeave.findFirst({
            where: {
              doctorId: newDoctor.id,
              status: "APPROVED",
              startDate: { lte: apt.appointmentDate },
              endDate: { gte: apt.appointmentDate },
            },
          });
          if (leave) {
            throw new Error(`Target doctor is on leave (${leave.reason})`);
          }

          const conflict = await tx.appointment.findFirst({
            where: {
              doctorId: newDoctor.id,
              appointmentDate: apt.appointmentDate,
              timeSlot: apt.timeSlot,
              status: { not: "CANCELLED" },
            },
            select: { id: true },
          });
          if (conflict) {
            throw new Error("Target doctor already has an active appointment at that slot");
          }

          await tx.appointment.update({
            where: { id: apt.id },
            data: { doctorId: newDoctor.id },
          });

          await tx.notification.create({
            data: {
              userId: apt.patient.user.id,
              title: "Doctor Reassigned",
              message: `Your appointment ${apt.appointmentNumber} has been reassigned to Dr. ${newDoctor.user.name}.`,
              type: "APPOINTMENT_RESCHEDULE",
              link: "/patient",
            },
          });
        }, { timeout: 15000, maxWait: 10000 });

        return { success: true as const };
      } catch (err) {
        if (isPrismaUniqueConstraintError(err)) {
          return {
            success: false as const,
            error: "Target doctor slot conflict detected",
          };
        }
        return {
          success: false as const,
          error: err instanceof Error ? err.message : "Reassignment failed",
        };
      }
    });

    if (!outcome.success) return outcome;

    await recordAuditLog({
      userId: actor.id,
      action: "APPOINTMENT_DOCTOR_REASSIGNED",
      entityType: "Appointment",
      entityId: appointmentId,
      details: `Reassigned appointment to doctor ${newDoctorId}`,
    });

    revalidatePath("/admin/appointments");
    revalidatePath("/receptionist");
    revalidatePath("/doctor");
    revalidatePath("/patient");

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Reassignment failed",
    };
  }
}

export async function getAppointmentsAction(filters?: {
  status?: AppointmentStatus | "ALL";
  date?: string;
  doctorId?: string;
}): Promise<ActionResult<AppointmentDTO[]>> {
  try {
    const actor = await requireAuth();
    const where: Prisma.AppointmentWhereInput = {};

    if (actor.role === "PATIENT") {
      if (!actor.patientId) return { success: true, data: [] };
      where.patientId = actor.patientId;
    } else if (actor.role === "DOCTOR") {
      if (!actor.doctorId) return { success: true, data: [] };
      where.doctorId = actor.doctorId;
    } else if (filters?.doctorId && filters.doctorId !== "ALL") {
      where.doctorId = filters.doctorId;
    }

    if (filters?.status && filters.status !== "ALL") {
      where.status = filters.status;
    }
    if (filters?.date) {
      where.appointmentDate = normalizeDateToUtcMidnight(filters.date);
    }

    const rows = await prisma.appointment.findMany({
      where,
      orderBy: [{ appointmentDate: "desc" }, { timeSlot: "asc" }],
      include: {
        patient: {
          include: { user: { select: { name: true } } },
        },
        doctor: {
          include: {
            user: { select: { name: true } },
            department: { select: { name: true } },
          },
        },
        prescription: { select: { id: true } },
        bill: { select: { id: true } },
      },
    });

    return {
      success: true,
      data: rows.map((a) => ({
        id: a.id,
        appointmentNumber: a.appointmentNumber,
        patientId: a.patientId,
        patientName: a.patient.user.name,
        patientMrn: a.patient.mrn,
        doctorId: a.doctorId,
        doctorName: a.doctor.user.name,
        departmentName: a.doctor.department.name,
        consultationFee: a.doctor.consultationFee.toNumber(),
        appointmentDate: formatDateYYYYMMDD(a.appointmentDate),
        timeSlot: a.timeSlot,
        endTime: a.endTime,
        status: a.status,
        type: a.type,
        reason: a.reason,
        notes: a.notes,
        cancellationReason: a.cancellationReason,
        hasPrescription: Boolean(a.prescription),
        hasBill: Boolean(a.bill),
        createdAt: a.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to load appointments",
    };
  }
}
