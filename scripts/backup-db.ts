import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

function getArgValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

export async function runDatabaseBackup(options?: {
  useTestDb?: boolean;
  outPath?: string;
}): Promise<{ filePath: string; counts: Record<string, number> }> {
  const useTestDb = options?.useTestDb ?? process.argv.includes("--test");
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

  const prisma = new PrismaClient({ datasources: { db: { url } } });

  try {
    const [
      systemSettings,
      departments,
      users,
      doctors,
      patients,
      doctorSchedules,
      doctorLeaves,
      appointments,
      prescriptions,
      medicalReports,
      bills,
      payments,
      notifications,
      auditLogs,
    ] = await Promise.all([
      prisma.systemSetting.findMany(),
      prisma.department.findMany(),
      prisma.user.findMany(),
      prisma.doctor.findMany(),
      prisma.patient.findMany(),
      prisma.doctorSchedule.findMany(),
      prisma.doctorLeave.findMany(),
      prisma.appointment.findMany(),
      prisma.prescription.findMany(),
      prisma.medicalReport.findMany(),
      prisma.bill.findMany(),
      prisma.payment.findMany(),
      prisma.notification.findMany(),
      prisma.auditLog.findMany(),
    ]);

    const counts: Record<string, number> = {
      systemSettings: systemSettings.length,
      departments: departments.length,
      users: users.length,
      doctors: doctors.length,
      patients: patients.length,
      doctorSchedules: doctorSchedules.length,
      doctorLeaves: doctorLeaves.length,
      appointments: appointments.length,
      prescriptions: prescriptions.length,
      medicalReports: medicalReports.length,
      bills: bills.length,
      payments: payments.length,
      notifications: notifications.length,
      auditLogs: auditLogs.length,
    };

    const payload = {
      version: "1.0",
      exportedAt: new Date().toISOString(),
      modelCount: 14,
      counts,
      data: {
        systemSettings,
        departments,
        users,
        doctors,
        patients,
        doctorSchedules,
        doctorLeaves,
        appointments,
        prescriptions,
        medicalReports,
        bills,
        payments,
        notifications,
        auditLogs,
      },
    };

    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const targetPath =
      options?.outPath ??
      getArgValue("--out") ??
      path.join(process.cwd(), "backups", `hms-backup-${stamp}.json`);

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, JSON.stringify(payload, null, 2), "utf8");

    return { filePath: targetPath, counts };
  } finally {
    await prisma.$disconnect();
  }
}

if (
  typeof require !== "undefined" &&
  require.main === module
) {
  runDatabaseBackup()
    .then(({ filePath, counts }) => {
      console.log(`Backup saved to ${filePath}`);
      console.log("Model counts:", counts);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
