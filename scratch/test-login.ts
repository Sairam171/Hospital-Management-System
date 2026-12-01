import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { signAuthToken, verifyAuthToken } from "../src/lib/auth/jwt";
import { loginSchema, registerPatientSchema } from "../src/lib/validations/auth";
import {
  createDoctorSchema,
  departmentSchema,
} from "../src/lib/validations/worklet1";
import { BCRYPT_SALT_ROUNDS } from "../src/lib/config/constants";

function assertTestDatabaseOnly() {
  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl) {
    throw new Error("TEST_DATABASE_URL is required for tests.");
  }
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
  const testPatientEmail = `phase2.patient.${tag}@hms.test`;
  const testDoctorEmail = `phase2.doctor.${tag}@hms.test`;
  const testDeptCode = `T${tag.slice(-5)}`;

  try {
    console.log("1. Validating Zod schemas...");
    assert.equal(
      loginSchema.safeParse({ email: "bad-email", password: "123" }).success,
      false
    );
    assert.equal(
      loginSchema.safeParse({
        email: "patient@hms.local",
        password: "Password@123",
      }).success,
      true
    );
    assert.equal(
      registerPatientSchema.safeParse({
        name: "Test Patient",
        email: testPatientEmail,
        phone: "9876543210",
        password: "Password@123",
        confirmPassword: "Mismatch@123",
      }).success,
      false
    );
    assert.equal(
      departmentSchema.safeParse({ name: "Test Dept", code: testDeptCode }).success,
      true
    );
    assert.equal(
      createDoctorSchema.safeParse({
        name: "Dr Test",
        email: testDoctorEmail,
        phone: "9876543211",
        password: "Password@123",
        departmentId: "dept-1",
        specialization: "Cardiology",
        qualification: "MD",
        consultationFee: 1200,
      }).success,
      true
    );

    console.log("2. Testing bcryptjs hashing (10 rounds) & jose HS256 JWT...");
    const hash = await bcrypt.hash("Password@123", BCRYPT_SALT_ROUNDS);
    assert.equal(await bcrypt.compare("Password@123", hash), true);
    assert.equal(await bcrypt.compare("WrongPassword", hash), false);

    const jwt = await signAuthToken({
      sub: "user-test-id",
      email: testPatientEmail,
      name: "Test Patient",
      role: "PATIENT",
    });
    const decoded = await verifyAuthToken(jwt);
    assert.ok(decoded);
    assert.equal(decoded.sub, "user-test-id");
    assert.equal(decoded.role, "PATIENT");
    assert.equal(await verifyAuthToken(`${jwt}tampered`), null);

    console.log("3. Testing atomic User + Patient creation on hms-test...");
    const patientResult = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: testPatientEmail,
          name: "Phase2 Test Patient",
          phone: "9876543210",
          passwordHash: hash,
          role: "PATIENT",
          isActive: true,
        },
      });
      const patient = await tx.patient.create({
        data: {
          userId: user.id,
          mrn: `HMS-TEST-${tag}`,
          bloodGroup: "O+",
        },
      });
      return { user, patient };
    });
    assert.equal(patientResult.user.role, "PATIENT");
    assert.equal(patientResult.patient.userId, patientResult.user.id);

    console.log("4. Testing Department + Doctor creation & delete restriction on hms-test...");
    const dept = await prisma.department.create({
      data: {
        name: `Test Cardiology ${tag}`,
        code: testDeptCode,
        isActive: true,
      },
    });
    const doctorResult = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: testDoctorEmail,
          name: "Phase2 Test Doctor",
          phone: "9876543211",
          passwordHash: hash,
          role: "DOCTOR",
          isActive: true,
        },
      });
      const doctor = await tx.doctor.create({
        data: {
          userId: user.id,
          departmentId: dept.id,
          employeeCode: `DOC-TEST-${tag}`,
          specialization: "Cardiology",
          qualification: "MD, DM",
          consultationFee: 1200,
          isAvailable: true,
        },
      });
      return { user, doctor };
    });

    // Verify DB FK Restrict prevents department deletion while doctor exists
    let deleteBlocked = false;
    try {
      await prisma.department.delete({ where: { id: dept.id } });
    } catch {
      deleteBlocked = true;
    }
    assert.equal(
      deleteBlocked,
      true,
      "Department deletion must be blocked while doctors are assigned"
    );

    console.log("5. Testing User deactivation & AuditLog persistence...");
    await prisma.user.update({
      where: { id: patientResult.user.id },
      data: { isActive: false },
    });
    const deactivatedUser = await prisma.user.findUnique({
      where: { id: patientResult.user.id },
      select: { isActive: true },
    });
    assert.equal(deactivatedUser?.isActive, false);

    await prisma.auditLog.create({
      data: {
        userId: patientResult.user.id,
        action: "PHASE2_TEST_CHECK",
        entityType: "Patient",
        entityId: patientResult.patient.id,
        details: "Automated Phase 2 Worklet 1 verification on hms-test",
      },
    });

    console.log("6. Cleaning up Phase 2 test records from hms-test...");
    await prisma.auditLog.deleteMany({
      where: { userId: patientResult.user.id },
    });
    await prisma.doctor.delete({ where: { id: doctorResult.doctor.id } });
    await prisma.user.delete({ where: { id: doctorResult.user.id } });
    await prisma.department.delete({ where: { id: dept.id } });
    await prisma.patient.delete({ where: { id: patientResult.patient.id } });
    await prisma.user.delete({ where: { id: patientResult.user.id } });

    console.log("ALL PHASE 2 (WORKLET 1) TESTS PASSED!");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
