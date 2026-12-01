export interface ScheduleWindow {
  startTime: string;
  endTime: string;
  breakStartTime: string | null;
  breakEndTime: string | null;
  slotDurationMinutes: number;
  isActive: boolean;
}

export interface SlotAvailability {
  timeSlot: string;
  endTime: string;
  available: boolean;
  reason?: string;
}

/**
 * Parse YYYY-MM-DD strictly to UTC midnight so PostgreSQL unique_active_appointment_slot
 * compares identical timestamps across requests.
 */
export function normalizeDateToUtcMidnight(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    throw new Error("Invalid date format. Expected YYYY-MM-DD.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    throw new Error("Invalid calendar date.");
  }
  return dt;
}

export function formatDateYYYYMMDD(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getDayOfWeekUTC(date: Date): number {
  return date.getUTCDay();
}

export function timeToMinutes(hhmm: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) {
    throw new Error(`Invalid time format "${hhmm}". Expected HH:mm.`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function minutesToTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

/**
 * Check if a YYYY-MM-DD + HH:mm slot is already in the past (IST +05:30).
 */
export function isSlotInPast(
  dateStr: string,
  timeSlot: string,
  now: Date = new Date()
): boolean {
  const slotDateTime = new Date(`${dateStr}T${timeSlot}:00+05:30`);
  return slotDateTime.getTime() <= now.getTime();
}

/**
 * Generate dynamic 30-minute (or configured duration) slots within working hours,
 * excluding any slot overlapping the doctor's break window.
 */
export function generateTimeSlots(
  schedule: ScheduleWindow
): Array<{ timeSlot: string; endTime: string }> {
  if (!schedule.isActive) return [];

  const startMins = timeToMinutes(schedule.startTime);
  const endMins = timeToMinutes(schedule.endTime);
  const duration = schedule.slotDurationMinutes || 30;
  if (startMins >= endMins || duration <= 0) return [];

  const hasBreak =
    Boolean(schedule.breakStartTime) && Boolean(schedule.breakEndTime);
  const breakStart = hasBreak ? timeToMinutes(schedule.breakStartTime!) : -1;
  const breakEnd = hasBreak ? timeToMinutes(schedule.breakEndTime!) : -1;

  const slots: Array<{ timeSlot: string; endTime: string }> = [];
  for (let t = startMins; t + duration <= endMins; t += duration) {
    const slotEnd = t + duration;
    const overlapsBreak =
      hasBreak && breakStart < breakEnd && t < breakEnd && slotEnd > breakStart;

    if (!overlapsBreak) {
      slots.push({
        timeSlot: minutesToTime(t),
        endTime: minutesToTime(slotEnd),
      });
    }
  }

  return slots;
}

export function computeAvailableSlots(params: {
  dateStr: string;
  schedule: ScheduleWindow | null;
  onLeave: boolean;
  leaveReason?: string;
  doctorActive: boolean;
  bookedDoctorSlots: Set<string>;
  bookedPatientSlots?: Set<string>;
  now?: Date;
}): SlotAvailability[] {
  const {
    dateStr,
    schedule,
    onLeave,
    leaveReason,
    doctorActive,
    bookedDoctorSlots,
    bookedPatientSlots,
    now,
  } = params;

  if (!doctorActive || !schedule || !schedule.isActive) {
    return [];
  }

  const rawSlots = generateTimeSlots(schedule);
  return rawSlots.map((slot) => {
    if (onLeave) {
      return {
        ...slot,
        available: false,
        reason: leaveReason ? `Doctor on leave (${leaveReason})` : "Doctor on leave",
      };
    }
    if (isSlotInPast(dateStr, slot.timeSlot, now)) {
      return {
        ...slot,
        available: false,
        reason: "Slot is in the past",
      };
    }
    if (bookedDoctorSlots.has(slot.timeSlot)) {
      return {
        ...slot,
        available: false,
        reason: "Doctor already booked",
      };
    }
    if (bookedPatientSlots?.has(slot.timeSlot)) {
      return {
        ...slot,
        available: false,
        reason: "Patient has another appointment at this time",
      };
    }
    return {
      ...slot,
      available: true,
    };
  });
}
