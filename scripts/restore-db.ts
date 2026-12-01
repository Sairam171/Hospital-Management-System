import fs from "node:fs";
import { z } from "zod";
import { PrismaClient, type Prisma } from "@prisma/client";

const backupPayloadSchema = z.object({
  version: z.string(),
  exportedAt: z.string(),
  modelCount: z.literal(14),
  data: z.object({
    systemSettings: z.array(z.record(z.unknown())),
    departments: z.array(z.record(z.unknown())),
    users: z.array(z.record(z.unknown())),
    doctors: z.array(z.record(z.unknown())),
    patients: z.array(z.record(z.unknown())),
    doctorSchedules: z.array(z.record(z.unknown())),
    doctorLeaves: z.array(z.record(z.unknown())),
    appointments: z.array(z.record(z.unknown())),
    prescriptions: z.array(z.record(z.unknown())),
    medicalReports: z.array(z.record(z.unknown())),
    bills: z.array(z.record(z.unknown())),
    payments: z.array(z.record(z.unknown())),
    notifications: z.array(z.record(z.unknown())),
    auditLogs: z.array(z.record(z.unknown())),
  }),
});

function getArgValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

export async function runDatabaseRestore(options?: {
  filePath?: string;
  useTestDb?: boolean;
  confirm?: boolean;
}): Promise<{ restoredModels: number; totalRows: number }> {
  const useTestDb = options?.useTestDb ?? process.argv.includes("--test");
  const confirmed = options?.confirm ?? process.argv.includes("--confirm");
  const filePath = options?.filePath ?? getArgValue("--file");

  if (!confirmed) {
    throw new Error(
      "Restore aborted: explicit --confirm flag is required before overwriting database contents."
    );
  }
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error("Backup file path is missing or does not exist (--file <path>).");
  }

  const url = useTestDb
    ? process.env.TEST_DATABASE_URL
    : process.env.DATABASE_URL;

  if (!url) {
    throw new Error(
      useTestDb
        ? "TEST_DATABASE_URL is not configured."
        : "DATABASE_URL is not configured."
    );
  }
  if (
    useTestDb &&
    (url === process.env.DATABASE_URL || url === process.env.DIRECT_URL)
  ) {
    throw new Error("Safety abort: TEST_DATABASE_URL matches production!");
  }

  const rawJson = JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown;
  const parsed = backupPayloadSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new Error(
      `Backup validation failed: ${parsed.error.issues[0]?.message ?? "Invalid JSON structure"}`
    );
  }

  const d = parsed.data.data;
  const prisma = new PrismaClient({ datasources: { db: { url } } });

  try {
    await prisma.$transaction(
      async (tx) => {
        // Delete in reverse FK dependency order
        await tx.auditLog.deleteMany();
        await tx.notification.deleteMany();
        await tx.payment.deleteMany();
        await tx.bill.deleteMany();
        await tx.medicalReport.deleteMany();
        await tx.prescription.deleteMany();
        await tx.appointment.deleteMany();
        await tx.doctorLeave.deleteMany();
        await tx.doctorSchedule.deleteMany();
        await tx.patient.deleteMany();
        await tx.doctor.deleteMany();
        await tx.user.deleteMany();
        await tx.department.deleteMany();
        await tx.systemSetting.deleteMany();

        // Restore in strict topological FK dependency order across all 14 models
        if (d.systemSettings.length > 0) {
          await tx.systemSetting.createMany({
            data: d.systemSettings as unknown as Prisma.SystemSettingCreateManyInput[],
          });
        }
        if (d.departments.length > 0) {
          await tx.department.createMany({
            data: d.departments as unknown as Prisma.DepartmentCreateManyInput[],
          });
        }
        if (d.users.length > 0) {
          await tx.user.createMany({
            data: d.users as unknown as Prisma.UserCreateManyInput[],
          });
        }
        if (d.doctors.length > 0) {
          await tx.doctor.createMany({
            data: d.doctors as unknown as Prisma.DoctorCreateManyInput[],
          });
        }
        if (d.patients.length > 0) {
          await tx.patient.createMany({
            data: d.patients as unknown as Prisma.PatientCreateManyInput[],
          });
        }
        if (d.doctorSchedules.length > 0) {
          await tx.doctorSchedule.createMany({
            data: d.doctorSchedules as unknown as Prisma.DoctorScheduleCreateManyInput[],
          });
        }
        if (d.doctorLeaves.length > 0) {
          await tx.doctorLeave.createMany({
            data: d.doctorLeaves as unknown as Prisma.DoctorLeaveCreateManyInput[],
          });
        }
        if (d.appointments.length > 0) {
          await tx.appointment.createMany({
            data: d.appointments as unknown as Prisma.AppointmentCreateManyInput[],
          });
        }
        if (d.prescriptions.length > 0) {
          await tx.prescription.createMany({
            data: d.prescriptions as unknown as Prisma.PrescriptionCreateManyInput[],
          });
        }
        if (d.medicalReports.length > 0) {
          await tx.medicalReport.createMany({
            data: d.medicalReports as unknown as Prisma.MedicalReportCreateManyInput[],
          });
        }
        if (d.bills.length > 0) {
          await tx.bill.createMany({
            data: d.bills as unknown as Prisma.BillCreateManyInput[],
          });
        }
        if (d.payments.length > 0) {
          await tx.payment.createMany({
            data: d.payments as unknown as Prisma.PaymentCreateManyInput[],
          });
        }
        if (d.notifications.length > 0) {
          await tx.notification.createMany({
            data: d.notifications as unknown as Prisma.NotificationCreateManyInput[],
          });
        }
        if (d.auditLogs.length > 0) {
          await tx.auditLog.createMany({
            data: d.auditLogs as unknown as Prisma.AuditLogCreateManyInput[],
          });
        }
      },
      { timeout: 60000 }
    );

    const totalRows =
      d.systemSettings.length +
      d.departments.length +
      d.users.length +
      d.doctors.length +
      d.patients.length +
      d.doctorSchedules.length +
      d.doctorLeaves.length +
      d.appointments.length +
      d.prescriptions.length +
      d.medicalReports.length +
      d.bills.length +
      d.payments.length +
      d.notifications.length +
      d.auditLogs.length;

    return { restoredModels: 14, totalRows };
  } finally {
    await prisma.$disconnect();
  }
}

if (
  typeof require !== "undefined" &&
  require.main === module
) {
  runDatabaseRestore()
    .then(({ restoredModels, totalRows }) => {
      console.log(
        `Restore complete: ${restoredModels} models restored (${totalRows} total rows).`
      );
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
