import { Prisma, type PrismaClient } from "@prisma/client";
import { appointmentRequestQueue } from "@/lib/queue/appointment-queue";
import {
  generateTimeSlots,
  getDayOfWeekUTC,
  isSlotInPast,
  normalizeDateToUtcMidnight,
} from "@/lib/domain/scheduling";
import { generateDocumentNumber } from "@/lib/utils";
import type { ActionResult, UserRole } from "@/types";

export interface BookingActor {
  userId: string;
  role: UserRole;
  patientId?: string | null;
}

export interface BookAppointmentCoreInput {
  patientId: string;
  doctorId: string;
  appointmentDate: string;
  timeSlot: string;
  type: "IN_PERSON" | "FOLLOW_UP" | "EMERGENCY";
  reason?: string;
}

export interface BookedAppointmentSummary {
  id: string;
  appointmentNumber: string;
  appointmentDate: string;
  timeSlot: string;
  endTime: string;
  status: string;
  doctorId: string;
  patientId: string;
}

export function isPrismaUniqueConstraintError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    return err.code === "P2002";
  }
  if (typeof err === "object" && err !== null && "code" in err) {
    return (err as { code?: unknown }).code === "P2002";
  }
  return false;
}

/**
 * Validates schedule, breaks, leave, past time, doctor slot availability,
 * and patient slot conflict inside a transaction, then inserts the appointment.
 */
export async function bookAppointmentTransactional(
  db: PrismaClient,
  actor: BookingActor,
  input: BookAppointmentCoreInput,
  options?: { now?: Date; skipNotifications?: boolean }
): Promise<ActionResult<BookedAppointmentSummary>> {
  const normalizedDate = normalizeDateToUtcMidnight(input.appointmentDate);
  if (isSlotInPast(input.appointmentDate, input.timeSlot, options?.now)) {
    return {
      success: false,
      error: "Cannot book an appointment in the past.",
    };
  }

  const dayOfWeek = getDayOfWeekUTC(normalizedDate);

  try {
    const created = await db.$transaction(async (tx) => {
      const [patient, doctor] = await Promise.all([
        tx.patient.findUnique({
          where: { id: input.patientId },
          include: { user: { select: { id: true, name: true, isActive: true } } },
        }),
        tx.doctor.findUnique({
          where: { id: input.doctorId },
          include: { user: { select: { id: true, name: true, isActive: true } } },
        }),
      ]);

      if (!patient || !patient.user.isActive) {
        throw new Error("Selected patient is inactive or does not exist.");
      }
      if (!doctor || !doctor.user.isActive || !doctor.isAvailable) {
        throw new Error("Selected doctor is currently unavailable for booking.");
      }

      const schedule = await tx.doctorSchedule.findUnique({
        where: {
          doctorId_dayOfWeek: {
            doctorId: doctor.id,
            dayOfWeek,
          },
        },
      });

      if (!schedule || !schedule.isActive) {
        throw new Error("Doctor does not have working hours on the selected day.");
      }

      const validSlots = generateTimeSlots(schedule);
      const matchedSlot = validSlots.find((s) => s.timeSlot === input.timeSlot);
      if (!matchedSlot) {
        throw new Error(
          "Selected time slot is outside doctor working hours or falls during a break."
        );
      }

      const overlappingLeave = await tx.doctorLeave.findFirst({
        where: {
          doctorId: doctor.id,
          status: "APPROVED",
          startDate: { lte: normalizedDate },
          endDate: { gte: normalizedDate },
        },
      });

      if (overlappingLeave) {
        throw new Error(
          `Doctor is on approved leave on this date (${overlappingLeave.reason}).`
        );
      }

      const existingDoctorSlot = await tx.appointment.findFirst({
        where: {
          doctorId: doctor.id,
          appointmentDate: normalizedDate,
          timeSlot: input.timeSlot,
          status: { not: "CANCELLED" },
        },
        select: { id: true },
      });

      if (existingDoctorSlot) {
        throw new Error(
          "This doctor already has an active appointment for the selected time slot."
        );
      }

      const existingPatientSlot = await tx.appointment.findFirst({
        where: {
          patientId: patient.id,
          appointmentDate: normalizedDate,
          timeSlot: input.timeSlot,
          status: { not: "CANCELLED" },
        },
        select: { id: true },
      });

      if (existingPatientSlot) {
        throw new Error(
          "Patient already has another non-cancelled appointment at this date and time."
        );
      }

      const appointmentNumber = generateDocumentNumber("APT");
      const appointment = await tx.appointment.create({
        data: {
          appointmentNumber,
          patientId: patient.id,
          doctorId: doctor.id,
          appointmentDate: normalizedDate,
          timeSlot: matchedSlot.timeSlot,
          endTime: matchedSlot.endTime,
          status: "CONFIRMED",
          type: input.type,
          reason: input.reason || null,
          createdByUserId: actor.userId,
        },
      });

      if (!options?.skipNotifications) {
        await tx.notification.createMany({
          data: [
            {
              userId: patient.user.id,
              title: "Appointment Confirmed",
              message: `Appointment ${appointmentNumber} with Dr. ${doctor.user.name} on ${input.appointmentDate} at ${matchedSlot.timeSlot} is confirmed.`,
              type: "APPOINTMENT_CONFIRMATION",
              link: "/patient",
            },
            {
              userId: doctor.user.id,
              title: "New Appointment Scheduled",
              message: `${patient.user.name} booked ${appointmentNumber} on ${input.appointmentDate} at ${matchedSlot.timeSlot}.`,
              type: "APPOINTMENT_CONFIRMATION",
              link: "/doctor",
            },
          ],
        });
      }

      return appointment;
    }, { timeout: 15000, maxWait: 10000 });

    return {
      success: true,
      data: {
        id: created.id,
        appointmentNumber: created.appointmentNumber,
        appointmentDate: input.appointmentDate,
        timeSlot: created.timeSlot,
        endTime: created.endTime,
        status: created.status,
        doctorId: created.doctorId,
        patientId: created.patientId,
      },
    };
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      return {
        success: false,
        error:
          "Conflict detected (unique_active_appointment_slot): this slot is already booked.",
      };
    }
    return {
      success: false,
      error: error instanceof Error ? error.message : "Booking failed",
    };
  }
}

/**
 * Three-layer conflict-free booking entry point:
 * 1. AppointmentRequestQueue (O(1) singly linked-list FIFO queue)
 * 2. Prisma interactive transaction
 * 3. PostgreSQL partial unique index unique_active_appointment_slot
 */
export function bookAppointmentWithConcurrencyProtection(
  db: PrismaClient,
  actor: BookingActor,
  input: BookAppointmentCoreInput,
  options?: { now?: Date; skipNotifications?: boolean }
): Promise<ActionResult<BookedAppointmentSummary>> {
  return appointmentRequestQueue.enqueueAndRun(() =>
    bookAppointmentTransactional(db, actor, input, options)
  );
}
