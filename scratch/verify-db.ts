import { PrismaClient } from "@prisma/client";

const EXPECTED_TABLES = [
  "appointments",
  "audit_logs",
  "bills",
  "departments",
  "doctor_leaves",
  "doctor_schedules",
  "doctors",
  "medical_reports",
  "notifications",
  "patients",
  "payments",
  "prescriptions",
  "system_settings",
  "users",
];

const EXPECTED_ENUMS = [
  "AppointmentStatus",
  "PaymentMethod",
  "PaymentStatus",
  "UserRole",
];

async function main() {
  const targetTest = process.argv.includes("--test");
  const datasourceUrl = targetTest
    ? process.env.TEST_DATABASE_URL
    : process.env.DATABASE_URL;

  if (!datasourceUrl) {
    throw new Error(
      targetTest
        ? "TEST_DATABASE_URL is not configured."
        : "DATABASE_URL is not configured."
    );
  }

  if (
    targetTest &&
    (datasourceUrl === process.env.DATABASE_URL ||
      datasourceUrl === process.env.DIRECT_URL)
  ) {
    throw new Error(
      "Safety abort: TEST_DATABASE_URL matches production connection string."
    );
  }

  const prisma = new PrismaClient({
    datasources: { db: { url: datasourceUrl } },
  });

  try {
    await prisma.$queryRaw`SELECT 1`;

    const tables = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type = 'BASE TABLE'
        AND table_name <> '_prisma_migrations'
      ORDER BY table_name
    `;

    const enums = await prisma.$queryRaw<Array<{ typname: string }>>`
      SELECT t.typname
      FROM pg_type t
      JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = 'public'
        AND t.typtype = 'e'
      ORDER BY t.typname
    `;

    const indexes = await prisma.$queryRaw<
      Array<{ indexname: string; tablename: string; indexdef: string }>
    >`
      SELECT indexname, tablename, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename <> '_prisma_migrations'
        AND indexname NOT LIKE '%_pkey'
      ORDER BY tablename, indexname
    `;

    const tableNames = tables.map((t) => t.table_name);
    const missingTables = EXPECTED_TABLES.filter(
      (t) => !tableNames.includes(t)
    );

    const enumNames = enums.map((e) => e.typname);
    const missingEnums = EXPECTED_ENUMS.filter((e) => !enumNames.includes(e));

    const partialIndex = indexes.find(
      (i) => i.indexname === "unique_active_appointment_slot"
    );

    console.log(`Target: ${targetTest ? "hms-test (TEST_DATABASE_URL)" : "DATABASE_URL"}`);
    console.log(`Database tables found: ${tableNames.length} (expected ${EXPECTED_TABLES.length})`);
    console.log(`Tables: ${tableNames.join(", ")}`);
    console.log(`Enums found: ${enumNames.length} (${enumNames.join(", ")})`);
    console.log(`Non-PK PostgreSQL indexes: ${indexes.length}`);
    console.log(`Partial unique index unique_active_appointment_slot: ${partialIndex ? "PRESENT" : "MISSING"}`);
    if (partialIndex) {
      console.log(`Partial unique index definition: ${partialIndex.indexdef}`);
    }

    if (missingTables.length > 0 || missingEnums.length > 0 || !partialIndex) {
      throw new Error(
        `Schema verification failed. Missing tables: [${missingTables.join(", ")}], Missing enums: [${missingEnums.join(", ")}], Partial index: ${Boolean(partialIndex)}`
      );
    }

    // Verify Prisma Client delegates exist for all 14 models
    const delegates = [
      prisma.user,
      prisma.department,
      prisma.doctor,
      prisma.patient,
      prisma.doctorSchedule,
      prisma.doctorLeave,
      prisma.appointment,
      prisma.prescription,
      prisma.medicalReport,
      prisma.bill,
      prisma.payment,
      prisma.notification,
      prisma.auditLog,
      prisma.systemSetting,
    ];
    console.log(`Prisma Client model delegates verified: ${delegates.length}/14`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
