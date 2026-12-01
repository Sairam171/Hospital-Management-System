import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { bookAppointmentWithConcurrencyProtection } from "../src/lib/domain/booking-engine";
import {
  computeAvailableSlots,
  getDayOfWeekUTC,
  normalizeDateToUtcMidnight,
} from "../src/lib/domain/scheduling";
import {
  sortMedicalHistoryTimeline,
  type MedicalHistoryEntry,
} from "../src/lib/domain/medical-history";

function assertTestDatabaseOnly(): string {
  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl) throw new Error("TEST_DATABASE_URL is required");
  if (
    testUrl === process.env.DATABASE_URL ||
    testUrl === process.env.DIRECT_URL
  ) {
    throw new Error("Safety abort: TEST_DATABASE_URL matches production!");
  }
  return testUrl;
}

async function main() {
  const testUrl = assertTestDatabaseOnly();
  const prisma = new PrismaClient({
    datasources: { db: { url: testUrl } },
  });

  const tag = Date.now().toString();
  const hash = await bcrypt.hash("Password@123", 10);

  const tomorrow = new Date(Date.now() + 86400000);
  const tomorrowStr = tomorrow.toISOString().slice(0, 10);
  const tomorrowUtc = normalizeDateToUtcMidnight(tomorrowStr);
  const tomorrowDow = getDayOfWeekUTC(tomorrowUtc);

  const dayAfter = new Date(Date.now() + 2 * 86400000);
  const dayAfterStr = dayAfter.toISOString().slice(0, 10);
  const dayAfterUtc = normalizeDateToUtcMidnight(dayAfterStr);
  const dayAfterDow = getDayOfWeekUTC(dayAfterUtc);

  const yesterdayStr = new Date(Date.now() - 86400000)
    .toISOString()
    .slice(0, 10);

  let deptId = "";
  let doc1Id = "";
  let doc1UserId = "";
  let doc2Id = "";
  let doc2UserId = "";
  let patId = "";
  let patUserId = "";

  try {
    console.log("1. Creating edge-case test fixtures on hms-test...");
    const dept = await prisma.department.create({
      data: {
        name: `EdgeCase Dept ${tag}`,
        code: `E${tag.slice(-5)}`,
      },
    });
    deptId = dept.id;

    const u1 = await prisma.user.create({
      data: {
        email: `edge.doc1.${tag}@hms.test`,
        name: "Edge Doctor 1",
        phone: "9900000001",
        passwordHash: hash,
        role: "DOCTOR",
      },
    });
    doc1UserId = u1.id;
    const d1 = await prisma.doctor.create({
      data: {
        userId: u1.id,
        departmentId: dept.id,
        employeeCode: `DOC-E1-${tag}`,
        specialization: "Cardiology",
        qualification: "MD",
        consultationFee: 1200,
      },
    });
    doc1Id = d1.id;

    const u2 = await prisma.user.create({
      data: {
        email: `edge.doc2.${tag}@hms.test`,
        name: "Edge Doctor 2",
        phone: "9900000002",
        passwordHash: hash,
        role: "DOCTOR",
      },
    });
    doc2UserId = u2.id;
    const d2 = await prisma.doctor.create({
      data: {
        userId: u2.id,
        departmentId: dept.id,
        employeeCode: `DOC-E2-${tag}`,
        specialization: "Neurology",
        qualification: "DM",
        consultationFee: 1500,
      },
    });
    doc2Id = d2.id;

    const pu = await prisma.user.create({
      data: {
        email: `edge.pat.${tag}@hms.test`,
        name: "Edge Patient",
        phone: "9900000003",
        passwordHash: hash,
        role: "PATIENT",
      },
    });
    patUserId = pu.id;
    const p = await prisma.patient.create({
      data: {
        userId: pu.id,
        mrn: `HMS-EDGE-${tag}`,
      },
    });
    patId = p.id;

    for (const docId of [doc1Id, doc2Id]) {
      for (const dow of new Set([tomorrowDow, dayAfterDow])) {
        await prisma.doctorSchedule.create({
          data: {
            doctorId: docId,
            dayOfWeek: dow,
            startTime: "09:00",
            endTime: "17:00",
            breakStartTime: "13:00",
            breakEndTime: "14:00",
            slotDurationMinutes: 30,
            isActive: true,
          },
        });
      }
    }

    console.log("2. Testing past booking, outside working hours, and break slot rejection...");
    const pastRes = await bookAppointmentWithConcurrencyProtection(
      prisma,
      { userId: patUserId, role: "PATIENT", patientId: patId },
      {
        patientId: patId,
        doctorId: doc1Id,
        appointmentDate: yesterdayStr,
        timeSlot: "10:00",
        type: "IN_PERSON",
      }
    );
    assert.equal(pastRes.success, false, "Past booking must be rejected");

    const afterHoursRes = await bookAppointmentWithConcurrencyProtection(
      prisma,
      { userId: patUserId, role: "PATIENT", patientId: patId },
      {
        patientId: patId,
        doctorId: doc1Id,
        appointmentDate: tomorrowStr,
        timeSlot: "18:00",
        type: "IN_PERSON",
      }
    );
    assert.equal(afterHoursRes.success, false, "Outside working hours must be rejected");

    const breakRes = await bookAppointmentWithConcurrencyProtection(
      prisma,
      { userId: patUserId, role: "PATIENT", patientId: patId },
      {
        patientId: patId,
        doctorId: doc1Id,
        appointmentDate: tomorrowStr,
        timeSlot: "13:30",
        type: "IN_PERSON",
      }
    );
    assert.equal(breakRes.success, false, "Break-time booking must be rejected");

    console.log("3. Testing patient cross-doctor conflict at identical slot...");
    const validBooking = await bookAppointmentWithConcurrencyProtection(
      prisma,
      { userId: patUserId, role: "PATIENT", patientId: patId },
      {
        patientId: patId,
        doctorId: doc1Id,
        appointmentDate: tomorrowStr,
        timeSlot: "09:30",
        type: "IN_PERSON",
        reason: "Chest checkup",
      }
    );
    assert.equal(validBooking.success, true);

    const patientConflict = await bookAppointmentWithConcurrencyProtection(
      prisma,
      { userId: patUserId, role: "PATIENT", patientId: patId },
      {
        patientId: patId,
        doctorId: doc2Id,
        appointmentDate: tomorrowStr,
        timeSlot: "09:30",
        type: "IN_PERSON",
      }
    );
    assert.equal(
      patientConflict.success,
      false,
      "Patient cannot hold two active appointments at the same date & time"
    );

    console.log("4. Testing doctor leave conflict detection & booking block...");
    await prisma.doctorLeave.create({
      data: {
        doctorId: doc1Id,
        startDate: dayAfterUtc,
        endDate: dayAfterUtc,
        reason: "Annual Cardiology Conference",
        status: "APPROVED",
      },
    });

    const leaveBooking = await bookAppointmentWithConcurrencyProtection(
      prisma,
      { userId: patUserId, role: "PATIENT", patientId: patId },
      {
        patientId: patId,
        doctorId: doc1Id,
        appointmentDate: dayAfterStr,
        timeSlot: "11:00",
        type: "IN_PERSON",
      }
    );
    assert.equal(leaveBooking.success, false, "Booking during leave must fail");

    const slotsOnLeave = computeAvailableSlots({
      dateStr: dayAfterStr,
      schedule: {
        startTime: "09:00",
        endTime: "17:00",
        breakStartTime: "13:00",
        breakEndTime: "14:00",
        slotDurationMinutes: 30,
        isActive: true,
      },
      onLeave: true,
      leaveReason: "Annual Cardiology Conference",
      doctorActive: true,
      bookedDoctorSlots: new Set(),
    });
    assert.equal(slotsOnLeave.every((s) => !s.available), true);

    console.log("5. Testing prescription, medical report metadata, and merge-sort timeline...");
    const aptId = validBooking.data!.id;
    const rx = await prisma.prescription.create({
      data: {
        prescriptionNumber: `RX-EDGE-${tag}`,
        appointmentId: aptId,
        patientId: patId,
        doctorId: doc1Id,
        diagnosis: "Mild Hypertension",
        symptoms: "Headache",
        clinicalNotes: "Monitor BP daily",
        medications: [
          {
            name: "Amlodipine",
            dosage: "5mg",
            frequency: "1-0-0",
            duration: "30 days",
          },
        ],
      },
    });
    await prisma.appointment.update({
      where: { id: aptId },
      data: { status: "COMPLETED", completedAt: new Date() },
    });

    const rep = await prisma.medicalReport.create({
      data: {
        reportNumber: `REP-EDGE-${tag}`,
        patientId: patId,
        doctorId: doc1Id,
        appointmentId: aptId,
        title: "ECG 12-Lead",
        category: "ECG",
        findings: "Normal sinus rhythm",
        fileUrl: "https://reports.hms.local/ecg-test.pdf",
        reportDate: new Date("2026-01-15T10:00:00Z"),
      },
    });

    const timelineEntries: MedicalHistoryEntry[] = [
      {
        id: "rx",
        kind: "PRESCRIPTION",
        timestamp: rx.createdAt.toISOString(),
        title: rx.diagnosis,
        subtitle: "Prescription",
        doctorName: "Dr. Edge Doctor 1",
      },
      {
        id: "rep",
        kind: "MEDICAL_REPORT",
        timestamp: rep.reportDate.toISOString(),
        title: rep.title,
        subtitle: rep.category,
        doctorName: "Dr. Edge Doctor 1",
      },
      {
        id: "apt",
        kind: "APPOINTMENT",
        timestamp: "2026-06-01T09:30:00Z",
        title: "Follow-up Visit",
        subtitle: "Cardiology",
        doctorName: "Dr. Edge Doctor 1",
      },
    ];

    const asc = sortMedicalHistoryTimeline(timelineEntries, "asc");
    assert.deepEqual(
      asc.map((e) => e.id),
      ["rep", "apt", "rx"]
    );
    const desc = sortMedicalHistoryTimeline(timelineEntries, "desc");
    assert.deepEqual(
      desc.map((e) => e.id),
      ["rx", "apt", "rep"]
    );

    console.log("ALL WORKLET 2 EDGE-CASE TESTS PASSED!");
  } finally {
    console.log("6. Cleaning up Worklet 2 edge-case fixtures...");
    await prisma.medicalReport.deleteMany({ where: { patientId: patId } });
    await prisma.prescription.deleteMany({ where: { patientId: patId } });
    await prisma.appointment.deleteMany({ where: { patientId: patId } });
    await prisma.notification.deleteMany({
      where: { userId: { in: [patUserId, doc1UserId, doc2UserId].filter(Boolean) } },
    });
    if (doc1Id || doc2Id) {
      await prisma.doctorLeave.deleteMany({
        where: { doctorId: { in: [doc1Id, doc2Id].filter(Boolean) } },
      });
      await prisma.doctorSchedule.deleteMany({
        where: { doctorId: { in: [doc1Id, doc2Id].filter(Boolean) } },
      });
      await prisma.doctor.deleteMany({
        where: { id: { in: [doc1Id, doc2Id].filter(Boolean) } },
      });
    }
    if (patId) await prisma.patient.deleteMany({ where: { id: patId } });
    if (deptId) await prisma.department.deleteMany({ where: { id: deptId } });
    await prisma.user.deleteMany({
      where: {
        id: { in: [patUserId, doc1UserId, doc2UserId].filter(Boolean) },
      },
    });
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
