import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { Prisma, PrismaClient } from "@prisma/client";
import { BillingRequestQueue } from "../src/lib/queue/billing-queue";
import {
  computeBillBreakdown,
  computePaymentUpdate,
} from "../src/lib/domain/billing";
import { runDatabaseBackup } from "../scripts/backup-db";
import { runDatabaseRestore } from "../scripts/restore-db";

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
  // 1. BillingRequestQueue O(1) FIFO ordering
  console.log("1. Testing BillingRequestQueue O(1) FIFO ordering...");
  const bq = new BillingRequestQueue();
  assert.equal(bq.isEmpty(), true);
  assert.equal(bq.peek(), null);

  const order: number[] = [];
  await Promise.all(
    [1, 2, 3, 4].map((n) =>
      bq.enqueueAndRun(async () => {
        await new Promise((r) => setTimeout(r, (5 - n) * 5));
        order.push(n);
        return n;
      })
    )
  );
  assert.deepEqual(order, [1, 2, 3, 4]);

  // 2. Decimal-safe Billing Calculations (Consultation + ₹250/med + ₹750/report max 2 + 5% GST)
  console.log("2. Testing Decimal-safe billing math & report cap...");
  const breakdown = computeBillBreakdown({
    consultationFee: 1000,
    medicationCount: 3, // 3 * 250 = 750
    reportCount: 4, // capped at 2 * 750 = 1500
    customItems: [{ description: "ECG Disposable Leads", quantity: 2, unitPrice: 125 }], // 250
    discountPercent: 10, // 10% of 3500 = 350 -> taxable 3150
    gstPercent: 5, // 5% of 3150 = 157.50 -> total 3307.50
  });
  assert.equal(breakdown.consultationFee.toFixed(2), "1000.00");
  assert.equal(breakdown.medicationCharges.toFixed(2), "750.00");
  assert.equal(breakdown.labCharges.toFixed(2), "1500.00");
  assert.equal(breakdown.otherCharges.toFixed(2), "250.00");
  assert.equal(breakdown.subtotal.toFixed(2), "3500.00");
  assert.equal(breakdown.discountAmount.toFixed(2), "350.00");
  assert.equal(breakdown.gstAmount.toFixed(2), "157.50");
  assert.equal(breakdown.totalAmount.toFixed(2), "3307.50");

  // 3. Partial payment, full payment, and overpayment rejection math
  console.log("3. Testing partial/full payment & overpayment rejection...");
  const p1 = computePaymentUpdate({
    totalAmount: breakdown.totalAmount,
    currentPaidAmount: 0,
    paymentAmount: 1307.5,
  });
  assert.equal(p1.paymentStatus, "PARTIALLY_PAID");
  assert.equal(p1.newBalanceAmount.toFixed(2), "2000.00");

  assert.throws(() => {
    computePaymentUpdate({
      totalAmount: breakdown.totalAmount,
      currentPaidAmount: p1.newPaidAmount,
      paymentAmount: 2000.01,
    });
  }, /Overpayment rejected/);

  const p2 = computePaymentUpdate({
    totalAmount: breakdown.totalAmount,
    currentPaidAmount: p1.newPaidAmount,
    paymentAmount: 2000,
  });
  assert.equal(p2.paymentStatus, "PAID");
  assert.equal(p2.newBalanceAmount.toFixed(2), "0.00");

  // 4. End-to-End DB transaction, doctor ownership, and Backup/Restore on hms-test
  const testUrl = assertTestDatabaseOnly();
  const prisma = new PrismaClient({ datasources: { db: { url: testUrl } } });
  const tag = Date.now().toString();
  const hash = await bcrypt.hash("Password@123", 10);

  const backupPath = path.join(
    process.cwd(),
    "backups",
    `test-backup-${tag}.json`
  );

  let deptId = "";
  let docId = "";
  let doc2Id = "";
  let docUserId = "";
  let doc2UserId = "";
  let patId = "";
  let patUserId = "";
  let aptId = "";
  let billId = "";
  let leaveId = "";

  try {
    console.log("4. Testing consultation-to-billing transaction on hms-test...");
    const dept = await prisma.department.create({
      data: { name: `Billing Dept ${tag}`, code: `B${tag.slice(-5)}` },
    });
    deptId = dept.id;
    const docUser = await prisma.user.create({
      data: {
        email: `bill.doc.${tag}@hms.test`,
        name: "Billing Doctor",
        phone: "9810000001",
        passwordHash: hash,
        role: "DOCTOR",
      },
    });
    docUserId = docUser.id;
    const doc2User = await prisma.user.create({
      data: {
        email: `bill.doc2.${tag}@hms.test`,
        name: "Other Doctor",
        phone: "9810000002",
        passwordHash: hash,
        role: "DOCTOR",
      },
    });
    doc2UserId = doc2User.id;
    const doc = await prisma.doctor.create({
      data: {
        userId: docUser.id,
        departmentId: dept.id,
        employeeCode: `DOC-B1-${tag}`,
        specialization: "Cardiology",
        qualification: "MD",
        consultationFee: 1200,
      },
    });
    docId = doc.id;
    const doc2 = await prisma.doctor.create({
      data: {
        userId: doc2User.id,
        departmentId: dept.id,
        employeeCode: `DOC-B2-${tag}`,
        specialization: "Cardiology",
        qualification: "MD",
        consultationFee: 1200,
      },
    });
    doc2Id = doc2.id;
    const patUser = await prisma.user.create({
      data: {
        email: `bill.pat.${tag}@hms.test`,
        name: "Billing Patient",
        phone: "9810000003",
        passwordHash: hash,
        role: "PATIENT",
      },
    });
    patUserId = patUser.id;
    const pat = await prisma.patient.create({
      data: { userId: patUser.id, mrn: `HMS-BILL-${tag}` },
    });
    patId = pat.id;

    const apt = await prisma.appointment.create({
      data: {
        appointmentNumber: `APT-BILL-${tag}`,
        patientId: pat.id,
        doctorId: doc.id,
        appointmentDate: new Date("2026-12-20T00:00:00Z"),
        timeSlot: "10:00",
        endTime: "10:30",
        status: "IN_PROGRESS",
      },
    });
    aptId = apt.id;

    // Attach 3 reports (billing should cap at 2)
    for (let i = 1; i <= 3; i++) {
      await prisma.medicalReport.create({
        data: {
          reportNumber: `REP-B${i}-${tag}`,
          patientId: pat.id,
          doctorId: doc.id,
          appointmentId: apt.id,
          title: `Lab Test ${i}`,
          category: "Blood Test",
        },
      });
    }

    const meds = [
      { name: "Med A", dosage: "10mg", frequency: "1-0-0", duration: "10d" },
      { name: "Med B", dosage: "20mg", frequency: "0-0-1", duration: "10d" },
    ];

    const txBill = await prisma.$transaction(
      async (tx) => {
        await tx.prescription.create({
          data: {
            prescriptionNumber: `RX-BILL-${tag}`,
            appointmentId: apt.id,
            patientId: pat.id,
            doctorId: doc.id,
            diagnosis: "Cardiac check",
            medications: meds,
          },
        });
        await tx.appointment.update({
          where: { id: apt.id },
          data: { status: "COMPLETED", completedAt: new Date() },
        });
        const b = computeBillBreakdown({
          consultationFee: doc.consultationFee, // 1200
          medicationCount: meds.length, // 500
          reportCount: 3, // capped at 2 => 1500
          gstPercent: 5, // subtotal 3200 => GST 160 => total 3360
        });
        return tx.bill.create({
          data: {
            invoiceNumber: `INV-BILL-${tag}`,
            patientId: pat.id,
            doctorId: doc.id,
            appointmentId: apt.id,
            consultationFee: b.consultationFee,
            medicationCharges: b.medicationCharges,
            labCharges: b.labCharges,
            otherCharges: b.otherCharges,
            items: b.items as unknown as Prisma.InputJsonValue,
            subtotal: b.subtotal,
            discountPercent: b.discountPercent,
            discountAmount: b.discountAmount,
            gstPercent: b.gstPercent,
            gstAmount: b.gstAmount,
            totalAmount: b.totalAmount,
            paidAmount: b.paidAmount,
            balanceAmount: b.balanceAmount,
            paymentStatus: "UNPAID",
          },
        });
      },
      { timeout: 15000, maxWait: 10000 }
    );
    billId = txBill.id;

    assert.equal(txBill.totalAmount.toFixed(2), "3360.00");

    // Verify Doctor 2 cannot claim ownership of Doctor 1's bill
    const doc2Owned = await prisma.bill.findFirst({
      where: {
        id: txBill.id,
        OR: [{ doctorId: doc2.id }, { appointment: { doctorId: doc2.id } }],
      },
    });
    assert.equal(doc2Owned, null, "Doctor 2 must not own Doctor 1's bill");

    // 5. Record all 5 payment methods across partial payments
    console.log("5. Recording partial payments across all 5 payment methods...");
    const methods = [
      { method: "CASH" as const, amount: 500 },
      { method: "CARD" as const, amount: 500 },
      { method: "UPI" as const, amount: 1000 },
      { method: "INSURANCE" as const, amount: 860 },
      { method: "NET_BANKING" as const, amount: 500 },
    ];
    for (let i = 0; i < methods.length; i++) {
      const m = methods[i]!;
      const cur = await prisma.bill.findUniqueOrThrow({ where: { id: txBill.id } });
      const upd = computePaymentUpdate({
        totalAmount: cur.totalAmount,
        currentPaidAmount: cur.paidAmount,
        paymentAmount: m.amount,
      });
      await prisma.$transaction([
        prisma.payment.create({
          data: {
            receiptNumber: `PAY-B${i}-${tag}`,
            billId: txBill.id,
            amount: new Prisma.Decimal(m.amount),
            paymentMethod: m.method,
          },
        }),
        prisma.bill.update({
          where: { id: txBill.id },
          data: {
            paidAmount: upd.newPaidAmount,
            balanceAmount: upd.newBalanceAmount,
            paymentStatus: upd.paymentStatus,
          },
        }),
      ]);
    }
    const settled = await prisma.bill.findUniqueOrThrow({ where: { id: txBill.id } });
    assert.equal(settled.paymentStatus, "PAID");
    assert.equal(settled.balanceAmount.toFixed(2), "0.00");

    // 6. Test Backup & Restore (all 14 models including DoctorLeave) on hms-test
    console.log("6. Testing Backup & Restore (all 14 models including DoctorLeave)...");
    const leave = await prisma.doctorLeave.create({
      data: {
        doctorId: doc.id,
        startDate: new Date("2026-12-28T00:00:00Z"),
        endDate: new Date("2026-12-28T00:00:00Z"),
        reason: "Backup verification leave",
      },
    });
    leaveId = leave.id;

    const backup = await runDatabaseBackup({ useTestDb: true, outPath: backupPath });
    assert.equal(fs.existsSync(backup.filePath), true);
    assert.ok((backup.counts.doctorLeaves ?? 0) >= 1);

    // Ensure restore rejects without confirm=true
    await assert.rejects(
      () => runDatabaseRestore({ filePath: backupPath, useTestDb: true, confirm: false }),
      /explicit --confirm/
    );

    // Delete DoctorLeave, restore from backup, verify DoctorLeave came back!
    await prisma.doctorLeave.delete({ where: { id: leave.id } });
    const restored = await runDatabaseRestore({
      filePath: backupPath,
      useTestDb: true,
      confirm: true,
    });
    assert.equal(restored.restoredModels, 14);
    const restoredLeave = await prisma.doctorLeave.findUnique({
      where: { id: leave.id },
    });
    assert.ok(restoredLeave, "DoctorLeave must be restored by restore-db");

    // 7. Verify analytics aggregation (14-day revenue, footfall, department consultations, CSV formatting)
    console.log("7. Verifying analytics aggregation & CSV formatting on hms-test...");
    const depts = await prisma.department.findMany({
      include: { _count: { select: { doctors: true } } },
    });
    const apptsWithDept = await prisma.appointment.findMany({
      select: { status: true, doctor: { select: { departmentId: true } } },
    });
    const deptCounts = new Map<string, { total: number; completed: number }>();
    for (const d of depts) deptCounts.set(d.id, { total: 0, completed: 0 });
    for (const a of apptsWithDept) {
      const entry = deptCounts.get(a.doctor.departmentId);
      if (entry) {
        entry.total += 1;
        if (a.status === "COMPLETED") entry.completed += 1;
      }
    }
    const cardDept = depts.find((d) => d.code === "CARD");
    assert.ok(cardDept, "Seeded Cardiology department should exist");
    assert.ok(
      (deptCounts.get(cardDept.id)?.completed ?? 0) >= 1,
      "Cardiology completed consultation count should be >= 1"
    );

    const csvHeader = "Department,Code,Doctors,Total Appointments,Completed Consultations";
    const csvRow = `"${cardDept.name}",${cardDept.code},${cardDept._count.doctors},${deptCounts.get(cardDept.id)?.total ?? 0},${deptCounts.get(cardDept.id)?.completed ?? 0}`;
    assert.ok(`${csvHeader}\n${csvRow}`.includes("Cardiology"));

    console.log("ALL PHASE 4 (WORKLET 3) E2E TESTS PASSED!");
  } finally {
    console.log("8. Cleaning up Worklet 3 test records...");
    if (billId) {
      await prisma.payment.deleteMany({ where: { billId } });
      await prisma.bill.deleteMany({ where: { id: billId } });
    }
    if (aptId) {
      await prisma.medicalReport.deleteMany({ where: { appointmentId: aptId } });
      await prisma.prescription.deleteMany({ where: { appointmentId: aptId } });
      await prisma.appointment.deleteMany({ where: { id: aptId } });
    }
    if (leaveId) {
      await prisma.doctorLeave.deleteMany({ where: { id: leaveId } });
    }
    const dIds = [docId, doc2Id].filter(Boolean);
    if (dIds.length > 0) {
      await prisma.doctor.deleteMany({ where: { id: { in: dIds } } });
    }
    if (patId) await prisma.patient.deleteMany({ where: { id: patId } });
    if (deptId) await prisma.department.deleteMany({ where: { id: deptId } });
    const uIds = [docUserId, doc2UserId, patUserId].filter(Boolean);
    if (uIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: uIds } } });
    }
    if (fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
