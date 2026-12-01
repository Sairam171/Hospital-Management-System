import bcrypt from "bcryptjs";
import { Prisma, PrismaClient } from "@prisma/client";
import { computeBillBreakdown } from "../src/lib/domain/billing";
import { normalizeDateToUtcMidnight } from "../src/lib/domain/scheduling";
import { BCRYPT_SALT_ROUNDS } from "../src/lib/config/constants";

function createTargetPrisma(): PrismaClient {
  const targetTest = process.argv.includes("--test");
  const url = targetTest
    ? process.env.TEST_DATABASE_URL
    : process.env.DATABASE_URL;

  if (!url) {
    throw new Error(
      targetTest
        ? "TEST_DATABASE_URL is not configured."
        : "DATABASE_URL is not configured."
    );
  }
  if (
    targetTest &&
    (url === process.env.DATABASE_URL || url === process.env.DIRECT_URL)
  ) {
    throw new Error("Safety abort: TEST_DATABASE_URL matches production!");
  }

  console.log(
    `Seeding target database: ${targetTest ? "hms-test (TEST_DATABASE_URL)" : "DATABASE_URL"}`
  );
  return new PrismaClient({ datasources: { db: { url } } });
}

function dateOffsetYYYYMMDD(offsetDays: number): string {
  const dt = new Date(Date.now() + offsetDays * 86400000);
  return dt.toISOString().slice(0, 10);
}

async function main() {
  const prisma = createTargetPrisma();

  try {
    const passwordHash = await bcrypt.hash("Password@123", BCRYPT_SALT_ROUNDS);

    // 1. System Settings
    const settingsData = [
      {
        key: "hospital_name",
        value: "MedCore Multispeciality Hospital",
        description: "Official hospital display title on invoices and portals",
        category: "GENERAL",
      },
      {
        key: "gst_percent",
        value: "5",
        description: "Default GST percentage applied to itemized bills",
        category: "BILLING",
      },
      {
        key: "medication_fee_inr",
        value: "250",
        description: "Per-medication charge in INR",
        category: "BILLING",
      },
      {
        key: "lab_report_fee_inr",
        value: "750",
        description: "Per-report diagnostic charge in INR (max 2 reports)",
        category: "BILLING",
      },
      {
        key: "slot_duration_minutes",
        value: "30",
        description: "Default appointment slot duration in minutes",
        category: "SCHEDULING",
      },
    ];

    for (const s of settingsData) {
      await prisma.systemSetting.upsert({
        where: { key: s.key },
        create: s,
        update: { value: s.value, description: s.description, category: s.category },
      });
    }

    // 2. Five Hospital Departments
    const deptSpecs = [
      {
        name: "Cardiology",
        code: "CARD",
        description: "Interventional cardiology, ECG, and cardiac care",
        floor: "2nd Floor, Wing A",
        phoneExtension: "2101",
      },
      {
        name: "Neurology",
        code: "NEUR",
        description: "Stroke clinic, EEG, and neuromuscular diagnostics",
        floor: "3rd Floor, Wing A",
        phoneExtension: "3101",
      },
      {
        name: "Orthopedics",
        code: "ORTH",
        description: "Joint replacement, trauma, and sports medicine",
        floor: "2nd Floor, Wing B",
        phoneExtension: "2201",
      },
      {
        name: "Pediatrics",
        code: "PEDI",
        description: "Neonatal and pediatric outpatient care",
        floor: "1st Floor, Wing B",
        phoneExtension: "1201",
      },
      {
        name: "General Medicine",
        code: "GENM",
        description: "Primary internal medicine and preventive health",
        floor: "1st Floor, Wing A",
        phoneExtension: "1101",
      },
    ];

    const departments = new Map<string, string>();
    for (const d of deptSpecs) {
      const dept = await prisma.department.upsert({
        where: { code: d.code },
        create: { ...d, isActive: true },
        update: { name: d.name, description: d.description, floor: d.floor, phoneExtension: d.phoneExtension, isActive: true },
      });
      departments.set(d.code, dept.id);
    }

    // 3. Admin & Receptionist Users
    const adminUser = await prisma.user.upsert({
      where: { email: "admin@hms.local" },
      create: {
        email: "admin@hms.local",
        name: "Rajeshwari Deshpande",
        phone: "+91 98200 10001",
        passwordHash,
        role: "ADMIN",
        isActive: true,
      },
      update: { name: "Rajeshwari Deshpande", role: "ADMIN", isActive: true },
    });

    const receptionistUser = await prisma.user.upsert({
      where: { email: "receptionist@hms.local" },
      create: {
        email: "receptionist@hms.local",
        name: "Sneha Joshi",
        phone: "+91 98200 10002",
        passwordHash,
        role: "RECEPTIONIST",
        isActive: true,
      },
      update: { name: "Sneha Joshi", role: "RECEPTIONIST", isActive: true },
    });

    // 4. Three Doctor Accounts (Fees ₹800–₹1,500)
    const doctorSpecs = [
      {
        email: "arjun.mehta@hms.local",
        name: "Arjun Mehta",
        phone: "+91 98220 20001",
        deptCode: "CARD",
        employeeCode: "DOC-1001",
        specialization: "Interventional Cardiology",
        qualification: "MD, DM (Cardiology)",
        experienceYears: 14,
        consultationFee: 1500,
        licenseNumber: "MMC-2012-44101",
        bio: "Senior cardiologist specializing in preventive cardiology and echocardiography.",
        days: [1, 2, 3, 4, 5, 6], // 6 days
      },
      {
        email: "priya.nair@hms.local",
        name: "Priya Nair",
        phone: "+91 98220 20002",
        deptCode: "NEUR",
        employeeCode: "DOC-1002",
        specialization: "Clinical Neurology",
        qualification: "MD, DM (Neurology)",
        experienceYears: 11,
        consultationFee: 1200,
        licenseNumber: "MMC-2015-55209",
        bio: "Specialist in migraine management, epilepsy, and stroke rehabilitation.",
        days: [1, 2, 3, 4, 5, 6], // 6 days
      },
      {
        email: "rohan.kulkarni@hms.local",
        name: "Rohan Kulkarni",
        phone: "+91 98220 20003",
        deptCode: "ORTH",
        employeeCode: "DOC-1003",
        specialization: "Orthopedic & Sports Surgery",
        qualification: "MS (Orthopedics)",
        experienceYears: 9,
        consultationFee: 900,
        licenseNumber: "MMC-2017-66318",
        bio: "Focuses on arthroscopy, fracture management, and spine rehabilitation.",
        days: [0, 1, 2, 3, 4, 5, 6], // 7 days => 6+6+7 = 19 schedules
      },
    ];

    const doctors: Array<{ id: string; userId: string; name: string; fee: number }> = [];
    for (const docSpec of doctorSpecs) {
      const user = await prisma.user.upsert({
        where: { email: docSpec.email },
        create: {
          email: docSpec.email,
          name: docSpec.name,
          phone: docSpec.phone,
          passwordHash,
          role: "DOCTOR",
          isActive: true,
        },
        update: { name: docSpec.name, phone: docSpec.phone, role: "DOCTOR", isActive: true },
      });

      const doc = await prisma.doctor.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          departmentId: departments.get(docSpec.deptCode)!,
          employeeCode: docSpec.employeeCode,
          specialization: docSpec.specialization,
          qualification: docSpec.qualification,
          experienceYears: docSpec.experienceYears,
          consultationFee: new Prisma.Decimal(docSpec.consultationFee),
          licenseNumber: docSpec.licenseNumber,
          bio: docSpec.bio,
          isAvailable: true,
        },
        update: {
          departmentId: departments.get(docSpec.deptCode)!,
          consultationFee: new Prisma.Decimal(docSpec.consultationFee),
          isAvailable: true,
        },
      });
      doctors.push({ id: doc.id, userId: user.id, name: docSpec.name, fee: docSpec.consultationFee });

      // 5. 19 DoctorSchedule records (6 + 6 + 7)
      for (const dow of docSpec.days) {
        await prisma.doctorSchedule.upsert({
          where: {
            doctorId_dayOfWeek: { doctorId: doc.id, dayOfWeek: dow },
          },
          create: {
            doctorId: doc.id,
            dayOfWeek: dow,
            startTime: "09:00",
            endTime: "17:00",
            breakStartTime: "13:00",
            breakEndTime: "14:00",
            slotDurationMinutes: 30,
            isActive: true,
          },
          update: {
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

    // 6. Four Patient Accounts
    const patientSpecs = [
      {
        email: "ananya.sharma@hms.local",
        name: "Ananya Sharma",
        phone: "+91 98111 30001",
        mrn: "HMS-P-1001",
        gender: "FEMALE",
        bloodGroup: "O+",
        city: "Pune",
        state: "Maharashtra",
        pincode: "411001",
        allergies: "Penicillin",
      },
      {
        email: "vikram.patel@hms.local",
        name: "Vikram Patel",
        phone: "+91 98111 30002",
        mrn: "HMS-P-1002",
        gender: "MALE",
        bloodGroup: "B+",
        city: "Ahmedabad",
        state: "Gujarat",
        pincode: "380009",
        allergies: "None",
      },
      {
        email: "meera.iyer@hms.local",
        name: "Meera Iyer",
        phone: "+91 98111 30003",
        mrn: "HMS-P-1003",
        gender: "FEMALE",
        bloodGroup: "A+",
        city: "Bengaluru",
        state: "Karnataka",
        pincode: "560001",
        allergies: "Sulfa drugs",
      },
      {
        email: "kabir.deshmukh@hms.local",
        name: "Kabir Deshmukh",
        phone: "+91 98111 30004",
        mrn: "HMS-P-1004",
        gender: "MALE",
        bloodGroup: "AB+",
        city: "Mumbai",
        state: "Maharashtra",
        pincode: "400001",
        allergies: "None",
      },
    ];

    const patients: Array<{ id: string; userId: string; name: string }> = [];
    for (const pSpec of patientSpecs) {
      const user = await prisma.user.upsert({
        where: { email: pSpec.email },
        create: {
          email: pSpec.email,
          name: pSpec.name,
          phone: pSpec.phone,
          passwordHash,
          role: "PATIENT",
          isActive: true,
        },
        update: { name: pSpec.name, phone: pSpec.phone, role: "PATIENT", isActive: true },
      });

      const pat = await prisma.patient.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          mrn: pSpec.mrn,
          gender: pSpec.gender,
          bloodGroup: pSpec.bloodGroup,
          city: pSpec.city,
          state: pSpec.state,
          pincode: pSpec.pincode,
          allergies: pSpec.allergies,
        },
        update: {
          bloodGroup: pSpec.bloodGroup,
          city: pSpec.city,
          state: pSpec.state,
        },
      });
      patients.push({ id: pat.id, userId: user.id, name: pSpec.name });
    }

    // 7. Doctor Leaves (idempotent check)
    const leaveDate1 = normalizeDateToUtcMidnight(dateOffsetYYYYMMDD(14));
    const existingLeave = await prisma.doctorLeave.findFirst({
      where: { doctorId: doctors[0]!.id, startDate: leaveDate1 },
    });
    if (!existingLeave) {
      await prisma.doctorLeave.create({
        data: {
          doctorId: doctors[0]!.id,
          startDate: leaveDate1,
          endDate: leaveDate1,
          reason: "National Cardiology Symposium",
          status: "APPROVED",
        },
      });
    }

    // 8. Appointments, Prescriptions, Medical Reports, Bills, Payments (idempotent by appointmentNumber)
    const seedAppointments = [
      {
        appointmentNumber: "APT-SEED-0001",
        patientIdx: 0,
        doctorIdx: 0,
        dateStr: dateOffsetYYYYMMDD(-3),
        timeSlot: "10:00",
        endTime: "10:30",
        status: "COMPLETED" as const,
        reason: "Routine cardiac checkup and ECG review",
      },
      {
        appointmentNumber: "APT-SEED-0002",
        patientIdx: 1,
        doctorIdx: 1,
        dateStr: dateOffsetYYYYMMDD(-1),
        timeSlot: "11:00",
        endTime: "11:30",
        status: "COMPLETED" as const,
        reason: "Migraine evaluation",
      },
      {
        appointmentNumber: "APT-SEED-0003",
        patientIdx: 2,
        doctorIdx: 2,
        dateStr: dateOffsetYYYYMMDD(2),
        timeSlot: "10:30",
        endTime: "11:00",
        status: "CONFIRMED" as const,
        reason: "Knee ligament follow-up",
      },
      {
        appointmentNumber: "APT-SEED-0004",
        patientIdx: 3,
        doctorIdx: 0,
        dateStr: dateOffsetYYYYMMDD(3),
        timeSlot: "15:00",
        endTime: "15:30",
        status: "CHECKED_IN" as const,
        reason: "Hypertension consultation",
      },
      {
        appointmentNumber: "APT-SEED-0005",
        patientIdx: 0,
        doctorIdx: 2,
        dateStr: dateOffsetYYYYMMDD(-5),
        timeSlot: "16:00",
        endTime: "16:30",
        status: "CANCELLED" as const,
        reason: "Rescheduled by patient",
      },
      {
        appointmentNumber: "APT-SEED-0006",
        patientIdx: 1,
        doctorIdx: 2,
        dateStr: dateOffsetYYYYMMDD(-4),
        timeSlot: "14:30",
        endTime: "15:00",
        status: "NO_SHOW" as const,
        reason: "Orthopedic assessment",
      },
    ];

    for (const spec of seedAppointments) {
      const existing = await prisma.appointment.findUnique({
        where: { appointmentNumber: spec.appointmentNumber },
      });
      if (existing) continue;

      const pat = patients[spec.patientIdx]!;
      const doc = doctors[spec.doctorIdx]!;
      const apt = await prisma.appointment.create({
        data: {
          appointmentNumber: spec.appointmentNumber,
          patientId: pat.id,
          doctorId: doc.id,
          appointmentDate: normalizeDateToUtcMidnight(spec.dateStr),
          timeSlot: spec.timeSlot,
          endTime: spec.endTime,
          status: spec.status,
          type: "IN_PERSON",
          reason: spec.reason,
          createdByUserId: receptionistUser.id,
        },
      });

      if (spec.appointmentNumber === "APT-SEED-0001") {
        await prisma.medicalReport.createMany({
          data: [
            {
              reportNumber: "REP-SEED-0001",
              patientId: pat.id,
              doctorId: doc.id,
              appointmentId: apt.id,
              title: "12-Lead ECG",
              category: "ECG",
              summary: "Normal sinus rhythm, HR 72 bpm",
              findings: "No ST-T changes noted",
              fileUrl: "https://reports.hms.local/ecg-seed-0001.pdf",
              reportDate: normalizeDateToUtcMidnight(spec.dateStr),
            },
            {
              reportNumber: "REP-SEED-0002",
              patientId: pat.id,
              doctorId: doc.id,
              appointmentId: apt.id,
              title: "Lipid Profile Blood Test",
              category: "Blood Test",
              summary: "Borderline LDL cholesterol",
              findings: "LDL 132 mg/dL, HDL 52 mg/dL",
              fileUrl: "https://reports.hms.local/lipid-seed-0002.pdf",
              reportDate: normalizeDateToUtcMidnight(spec.dateStr),
            },
          ],
        });

        const meds = [
          { name: "Atorvastatin", dosage: "10mg", frequency: "0-0-1", duration: "30 days" },
          { name: "Aspirin", dosage: "75mg", frequency: "0-1-0", duration: "30 days" },
        ];
        await prisma.prescription.create({
          data: {
            prescriptionNumber: "RX-SEED-0001",
            appointmentId: apt.id,
            patientId: pat.id,
            doctorId: doc.id,
            diagnosis: "Mild Dyslipidemia",
            symptoms: "Routine preventive cardiac screening",
            clinicalNotes: "Low-oil diet and 30 min brisk walk daily.",
            medications: meds,
          },
        });

        const breakdown = computeBillBreakdown({
          consultationFee: doc.fee,
          medicationCount: meds.length,
          medicationNames: meds.map((m) => m.name),
          reportCount: 2,
          reportTitles: ["12-Lead ECG", "Lipid Profile Blood Test"],
          gstPercent: 5,
        });

        const bill = await prisma.bill.create({
          data: {
            invoiceNumber: "INV-SEED-0001",
            patientId: pat.id,
            doctorId: doc.id,
            appointmentId: apt.id,
            consultationFee: breakdown.consultationFee,
            medicationCharges: breakdown.medicationCharges,
            labCharges: breakdown.labCharges,
            otherCharges: breakdown.otherCharges,
            items: breakdown.items as unknown as Prisma.InputJsonValue,
            subtotal: breakdown.subtotal,
            discountPercent: breakdown.discountPercent,
            discountAmount: breakdown.discountAmount,
            gstPercent: breakdown.gstPercent,
            gstAmount: breakdown.gstAmount,
            totalAmount: breakdown.totalAmount,
            paidAmount: breakdown.totalAmount,
            balanceAmount: new Prisma.Decimal(0),
            paymentStatus: "PAID",
            issuedAt: normalizeDateToUtcMidnight(spec.dateStr),
          },
        });

        await prisma.payment.create({
          data: {
            receiptNumber: "PAY-SEED-0001",
            billId: bill.id,
            amount: breakdown.totalAmount,
            paymentMethod: "UPI",
            transactionReference: "UPI-9844120091",
            recordedByUserId: receptionistUser.id,
            paidAt: normalizeDateToUtcMidnight(spec.dateStr),
          },
        });
      }

      if (spec.appointmentNumber === "APT-SEED-0002") {
        await prisma.medicalReport.create({
          data: {
            reportNumber: "REP-SEED-0003",
            patientId: pat.id,
            doctorId: doc.id,
            appointmentId: apt.id,
            title: "Brain MRI Screening",
            category: "MRI",
            summary: "No acute intracranial abnormality",
            findings: "Normal brain parenchyma",
            fileUrl: "https://reports.hms.local/mri-seed-0003.pdf",
            reportDate: normalizeDateToUtcMidnight(spec.dateStr),
          },
        });

        const meds = [
          { name: "Sumatriptan", dosage: "50mg", frequency: "SOS", duration: "10 days" },
        ];
        await prisma.prescription.create({
          data: {
            prescriptionNumber: "RX-SEED-0002",
            appointmentId: apt.id,
            patientId: pat.id,
            doctorId: doc.id,
            diagnosis: "Migraine without aura",
            symptoms: "Episodic unilateral headache",
            clinicalNotes: "Maintain sleep hygiene and hydration.",
            medications: meds,
          },
        });

        const breakdown = computeBillBreakdown({
          consultationFee: doc.fee,
          medicationCount: meds.length,
          medicationNames: meds.map((m) => m.name),
          reportCount: 1,
          reportTitles: ["Brain MRI Screening"],
          gstPercent: 5,
        });

        const partialPaid = new Prisma.Decimal(1000);
        const bill = await prisma.bill.create({
          data: {
            invoiceNumber: "INV-SEED-0002",
            patientId: pat.id,
            doctorId: doc.id,
            appointmentId: apt.id,
            consultationFee: breakdown.consultationFee,
            medicationCharges: breakdown.medicationCharges,
            labCharges: breakdown.labCharges,
            otherCharges: breakdown.otherCharges,
            items: breakdown.items as unknown as Prisma.InputJsonValue,
            subtotal: breakdown.subtotal,
            discountPercent: breakdown.discountPercent,
            discountAmount: breakdown.discountAmount,
            gstPercent: breakdown.gstPercent,
            gstAmount: breakdown.gstAmount,
            totalAmount: breakdown.totalAmount,
            paidAmount: partialPaid,
            balanceAmount: breakdown.totalAmount.sub(partialPaid),
            paymentStatus: "PARTIALLY_PAID",
            issuedAt: normalizeDateToUtcMidnight(spec.dateStr),
          },
        });

        await prisma.payment.create({
          data: {
            receiptNumber: "PAY-SEED-0002",
            billId: bill.id,
            amount: partialPaid,
            paymentMethod: "CARD",
            transactionReference: "CARD-AUTH-7741",
            recordedByUserId: receptionistUser.id,
            paidAt: normalizeDateToUtcMidnight(spec.dateStr),
          },
        });
      }
    }

    // 9. Notifications & Audit Logs (idempotent count check)
    const notifCount = await prisma.notification.count();
    if (notifCount === 0) {
      await prisma.notification.createMany({
        data: [
          {
            userId: patients[0]!.userId,
            title: "Prescription & Invoice Ready",
            message: "Your Cardiology consultation INV-SEED-0001 has been marked PAID.",
            type: "PAYMENT",
            link: "/billing",
          },
          {
            userId: patients[1]!.userId,
            title: "Partial Payment Recorded",
            message: "₹1,000.00 received on INV-SEED-0002 via CARD. Please settle remaining balance.",
            type: "PAYMENT",
            link: "/billing",
          },
          {
            userId: doctors[0]!.userId,
            title: "Upcoming Schedule Active",
            message: "Your 6-day Cardiology schedule is active for online patient booking.",
            type: "SYSTEM",
            link: "/doctor/schedule",
          },
        ],
      });
    }

    const auditCount = await prisma.auditLog.count();
    if (auditCount === 0) {
      await prisma.auditLog.createMany({
        data: [
          {
            userId: adminUser.id,
            action: "SYSTEM_SEEDED",
            entityType: "SystemSetting",
            details: "Initialized demonstration departments, doctors, patients, schedules, and billing records",
          },
          {
            userId: receptionistUser.id,
            action: "PAYMENT_RECORDED",
            entityType: "Bill",
            details: "Recorded UPI payment PAY-SEED-0001 on INV-SEED-0001",
          },
        ],
      });
    }

    const [deptCount, docCount, patCount, schedCount] = await Promise.all([
      prisma.department.count(),
      prisma.doctor.count(),
      prisma.patient.count(),
      prisma.doctorSchedule.count(),
    ]);
    console.log(
      `Seed completed: ${deptCount} departments, ${docCount} doctors, ${patCount} patients, ${schedCount} schedules.`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
