import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import {
  AppointmentRequestQueue,
  SinglyLinkedListQueue,
} from "../src/lib/queue/appointment-queue";
import {
  bookAppointmentTransactional,
  bookAppointmentWithConcurrencyProtection,
} from "../src/lib/domain/booking-engine";
import {
  getDayOfWeekUTC,
  normalizeDateToUtcMidnight,
} from "../src/lib/domain/scheduling";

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
  // 1. Test O(1) singly linked-list FIFO queue ordering
  console.log("1. Testing AppointmentRequestQueue O(1) FIFO ordering...");
  const q = new SinglyLinkedListQueue<number>();
  assert.equal(q.isEmpty(), true);
  assert.equal(q.peek(), null);

  for (let i = 1; i <= 1000; i++) {
    q.enqueue(i);
  }
  assert.equal(q.getSize(), 1000);
  assert.equal(q.peek(), 1);

  for (let i = 1; i <= 1000; i++) {
    assert.equal(q.dequeue(), i);
  }
  assert.equal(q.isEmpty(), true);
  assert.equal(q.dequeue(), null);

  const taskQueue = new AppointmentRequestQueue();
  const executionOrder: number[] = [];
  await Promise.all(
    [1, 2, 3, 4, 5].map((n) =>
      taskQueue.enqueueAndRun(async () => {
        await new Promise((r) => setTimeout(r, (6 - n) * 5));
        executionOrder.push(n);
        return n;
      })
    )
  );
  assert.deepEqual(executionOrder, [1, 2, 3, 4, 5]);
  console.log("   FIFO queue ordering verified:", executionOrder);

  // 2. Database concurrency test on hms-test
  const testUrl = assertTestDatabaseOnly();
  const prisma = new PrismaClient({
    datasources: { db: { url: testUrl } },
  });

  const tag = Date.now().toString();
  const hash = await bcrypt.hash("Password@123", 10);

  const futureDate = new Date(Date.now() + 7 * 86400000);
  const dateStr = futureDate.toISOString().slice(0, 10);
  const normalizedDate = normalizeDateToUtcMidnight(dateStr);
  const dayOfWeek = getDayOfWeekUTC(normalizedDate);

  let deptId = "";
  let doctorId = "";
  let doctorUserId = "";
  const patientIds: string[] = [];
  const patientUserIds: string[] = [];

  try {
    console.log("2. Setting up isolated concurrency fixture on hms-test...");
    const dept = await prisma.department.create({
      data: {
        name: `Concurrency Dept ${tag}`,
        code: `C${tag.slice(-5)}`,
        isActive: true,
      },
    });
    deptId = dept.id;

    const docUser = await prisma.user.create({
      data: {
        email: `conc.doc.${tag}@hms.test`,
        name: "Concurrency Doctor",
        phone: "9876500000",
        passwordHash: hash,
        role: "DOCTOR",
        isActive: true,
      },
    });
    doctorUserId = docUser.id;

    const doctor = await prisma.doctor.create({
      data: {
        userId: docUser.id,
        departmentId: dept.id,
        employeeCode: `DOC-CONC-${tag}`,
        specialization: "General Medicine",
        qualification: "MD",
        consultationFee: 1000,
        isAvailable: true,
      },
    });
    doctorId = doctor.id;

    await prisma.doctorSchedule.create({
      data: {
        doctorId: doctor.id,
        dayOfWeek,
        startTime: "09:00",
        endTime: "17:00",
        breakStartTime: "13:00",
        breakEndTime: "14:00",
        slotDurationMinutes: 30,
        isActive: true,
      },
    });

    for (let i = 0; i < 10; i++) {
      const pu = await prisma.user.create({
        data: {
          email: `conc.pat.${i}.${tag}@hms.test`,
          name: `Concurrency Patient ${i}`,
          phone: `987650001${i}`,
          passwordHash: hash,
          role: "PATIENT",
          isActive: true,
        },
      });
      patientUserIds.push(pu.id);
      const p = await prisma.patient.create({
        data: {
          userId: pu.id,
          mrn: `HMS-CONC-${i}-${tag}`,
        },
      });
      patientIds.push(p.id);
    }

    // 3. Send 10 simultaneous booking requests through all 3 layers (slot 10:00)
    console.log(
      `3. Sending 10 simultaneous booking requests for ${dateStr} 10:00 (all 3 layers)...`
    );
    const layer3Results = await Promise.all(
      patientIds.map((pid, idx) =>
        bookAppointmentWithConcurrencyProtection(
          prisma,
          { userId: patientUserIds[idx]!, role: "PATIENT", patientId: pid },
          {
            patientId: pid,
            doctorId,
            appointmentDate: dateStr,
            timeSlot: "10:00",
            type: "IN_PERSON",
            reason: `Concurrent request #${idx + 1}`,
          },
          { skipNotifications: true }
        )
      )
    );

    const successes = layer3Results.filter((r) => r.success);
    const rejections = layer3Results.filter((r) => !r.success);
    console.log(
      `   Result (3-layer): ${successes.length} succeeded, ${rejections.length} rejected`
    );
    assert.equal(successes.length, 1);
    assert.equal(rejections.length, 9);

    const activeCountSlot1 = await prisma.appointment.count({
      where: {
        doctorId,
        appointmentDate: normalizedDate,
        timeSlot: "10:00",
        status: { not: "CANCELLED" },
      },
    });
    assert.equal(activeCountSlot1, 1);

    // 4. Send 10 simultaneous requests bypassing in-memory queue (testing Layer 2 + Layer 3 partial unique index!)
    console.log(
      `4. Sending 10 simultaneous multi-worker requests for ${dateStr} 10:30 (bypassing in-memory queue)...`
    );
    const multiWorkerResults = await Promise.all(
      patientIds.map((pid, idx) =>
        bookAppointmentTransactional(
          prisma,
          { userId: patientUserIds[idx]!, role: "PATIENT", patientId: pid },
          {
            patientId: pid,
            doctorId,
            appointmentDate: dateStr,
            timeSlot: "10:30",
            type: "IN_PERSON",
            reason: `Multi-worker request #${idx + 1}`,
          },
          { skipNotifications: true }
        )
      )
    );

    const mwSuccesses = multiWorkerResults.filter((r) => r.success);
    const mwRejections = multiWorkerResults.filter((r) => !r.success);
    console.log(
      `   Result (DB transaction + unique_active_appointment_slot): ${mwSuccesses.length} succeeded, ${mwRejections.length} rejected`
    );
    assert.equal(mwSuccesses.length, 1);
    assert.equal(mwRejections.length, 9);

    const activeCountSlot2 = await prisma.appointment.count({
      where: {
        doctorId,
        appointmentDate: normalizedDate,
        timeSlot: "10:30",
        status: { not: "CANCELLED" },
      },
    });
    assert.equal(activeCountSlot2, 1);

    // 5. Cancel and verify slot 10:00 is immediately reusable!
    console.log("5. Cancelling slot 10:00 and verifying slot reuse...");
    const bookedId = successes[0]!.data!.id;
    await prisma.appointment.update({
      where: { id: bookedId },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });

    const rebookResult = await bookAppointmentWithConcurrencyProtection(
      prisma,
      { userId: patientUserIds[5]!, role: "PATIENT", patientId: patientIds[5]! },
      {
        patientId: patientIds[5]!,
        doctorId,
        appointmentDate: dateStr,
        timeSlot: "10:00",
        type: "IN_PERSON",
        reason: "Rebooking cancelled slot",
      },
      { skipNotifications: true }
    );
    assert.equal(rebookResult.success, true, "Cancelled slot must be reusable");
    console.log("   Cancelled slot rebooked successfully!");

    console.log("ALL CONCURRENCY TESTS PASSED!");
  } finally {
    console.log("6. Cleaning up concurrency test records from hms-test...");
    if (doctorId) {
      await prisma.appointment.deleteMany({ where: { doctorId } });
      await prisma.doctorSchedule.deleteMany({ where: { doctorId } });
      await prisma.doctor.deleteMany({ where: { id: doctorId } });
    }
    if (doctorUserId) {
      await prisma.user.deleteMany({ where: { id: doctorUserId } });
    }
    if (deptId) {
      await prisma.department.deleteMany({ where: { id: deptId } });
    }
    if (patientIds.length > 0) {
      await prisma.patient.deleteMany({ where: { id: { in: patientIds } } });
    }
    if (patientUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: patientUserIds } } });
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
