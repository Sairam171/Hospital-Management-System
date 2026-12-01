# Hospital Management System (HMS)

Full-stack Engineering Design and Innovation (EDI) Hospital Management System implemented with **Next.js 15 App Router**, **React 19**, **TypeScript (strict mode)**, **Tailwind CSS**, **Prisma ORM**, and **Neon Serverless PostgreSQL**.

---

## Key Features

### Worklet 1: Patient, Doctor, Department & User Management
- Patient self-registration (`/register`) and profile management (atomic `User` + `Patient` transaction).
- Role-based authentication and session verification (`ADMIN`, `DOCTOR`, `RECEPTIONIST`, `PATIENT`) using `bcryptjs` (10 salt rounds), `jose` HS256 JWTs, HTTP-only cookie (`hms_auth_token`, 7-day expiry), Edge Middleware, and PostgreSQL active-status checks.
- Admin department management with active-doctor deletion protection (`onDelete: Restrict` + server-side guard).
- Doctor onboarding & directory with specialization, qualification, department, INR consultation fee (`₹800–₹1,500` range in demo data), and active status toggling.
- Searchable patient & doctor directories and user activation/deactivation.

### Worklet 2: Conflict-Free Appointment Scheduling & Electronic Health Records (EHR)
- Weekly doctor schedules (`DoctorSchedule`) with working hours, break windows, and dynamic 30-minute slot generation.
- Doctor leave management (`DoctorLeave`) with conflict detection and automatic notifications to affected patients.
- **Three-Layer Double-Booking Protection**:
  1. In-memory singly linked-list FIFO queue `AppointmentRequestQueue` with $O(1)$ `enqueue()`, `dequeue()`, and `peek()`.
  2. Prisma interactive transactions (`prisma.$transaction()`).
  3. PostgreSQL partial unique index `unique_active_appointment_slot` on `("doctorId", "appointmentDate", "timeSlot") WHERE "status" <> 'CANCELLED'` (allowing cancelled slots to be reused).
- Validation against past bookings, outside working hours, break windows, doctor leaves, and patient cross-doctor time conflicts.
- Full appointment lifecycle: `SCHEDULED` / `CONFIRMED` → `CHECKED_IN` → `IN_PROGRESS` → `COMPLETED`, plus `CANCELLED`, `NO_SHOW`, rescheduling, and doctor reassignment.
- Digital prescriptions with structured medication arrays, diagnosis, symptoms, clinical notes, and follow-up date.
- Medical report metadata (`Blood Test`, `MRI`, `X-Ray`, `CT Scan`, `ECG`, etc.) with `fileUrl` metadata links.
- Chronological patient medical history timeline ordered via custom $O(n \log n)$ **Merge Sort** (`mergeSortHistory`).

### Worklet 3: Automated INR Billing, Analytics & Administration
- **Consultation-to-Billing Atomicity**: Issuing a prescription updates the appointment to `COMPLETED` and atomically generates an itemized INR `Bill` inside the same `prisma.$transaction()`.
- **Decimal-Safe Billing** (`Prisma.Decimal`):
  - Doctor consultation fee
  - Medication charges: `₹250.00` per medication
  - Diagnostic/lab report charges: `₹750.00` per report (maximum 2 matching reports)
  - Custom line items, discount percentage, and GST (default `5%`)
  - Indian Rupee formatting (`₹1,50,000.00` via `Intl.NumberFormat("en-IN")`)
- **Payments & `BillingRequestQueue`**:
  - Serialized via custom $O(1)$ singly linked-list FIFO `BillingRequestQueue`.
  - Supports `CASH`, `CARD`, `UPI`, `INSURANCE`, and `NET_BANKING`.
  - Supports partial and full payments (`UNPAID`, `PARTIALLY_PAID`, `PAID`) with strict overpayment rejection and doctor/patient ownership checks.
- Printable tax invoices via `window.print()`.
- Admin analytics dashboard (`/reports`): KPI totals, 14-day revenue report, 14-day patient footfall report, department-wise consultation & revenue aggregation, payment method mix, and CSV exports.
- Security audit logs (`/admin/audit-logs`), system settings (`/admin/settings`), 20-second polling `NotificationBell`, `/api/health`, and JSON backup/restore CLI scripts covering all 14 models.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| Frontend | Next.js `15.1.7` (App Router), React `19.0.0`, TypeScript `5.7.3` (strict), Tailwind CSS `3.4.17`, `lucide-react` `0.475.0`, `Inter` & `JetBrains Mono` |
| Backend | Next.js Server Actions (11 modules), Zod `3.24.2` |
| Database | Neon Serverless PostgreSQL (PostgreSQL 16 compatible), Prisma `6.4.1`, `@prisma/client` `6.4.1` (14 models, 4 enums, 47 non-PK indexes) |
| Auth & Security | `jose` `6.2.10` (HS256 JWT), `bcryptjs` `3.0.2` (10 rounds), HTTP-only cookies, Edge Middleware, server-side RBAC |
| Tooling | Node.js `18.17+` / `20+`, npm, ESLint `9` (`eslint-config-next@15.1.7`), `tsx` |

---

## Project Structure

```text
prisma/
  schema.prisma                     # 14 models, 4 enums, 46 schema indexes
  seed.ts                           # Repeatable demo dataset seed script
  sql/unique_active_appointment_slot.sql
  migrations/
    20261201184755_init/
    20261201184900_unique_active_appointment_slot/
scripts/
  backup-db.ts                      # JSON export of all 14 Prisma models
  restore-db.ts                     # Zod-validated, --confirm-gated FK-ordered restore
scratch/
  verify-db.ts                      # Schema, table, enum, and index verification
  test-login.ts                     # Worklet 1 auth, RBAC, and CRUD tests
  test-concurrency.ts               # O(1) FIFO queue + 10-way concurrency tests
  test-team2-edge-cases.ts          # Worklet 2 scheduling, leave, EHR & merge-sort tests
  test-team3-e2e.ts                 # Worklet 3 billing, payments, backup/restore & analytics tests
src/
  middleware.ts                     # Edge JWT + role route protection
  types/index.ts
  app/                              # 16 App Router pages + /api/health
  actions/                          # 11 Server Action modules
  components/                       # DashboardShell, Navbar, NotificationBell, DemoSwitcher, Modal, role UIs
  lib/
    auth/                           # jwt.ts, session.ts, rbac.ts
    config/                         # constants.ts, demo-accounts.ts
    domain/                         # billing.ts, booking-engine.ts, medical-history.ts, scheduling.ts
    queue/                          # appointment-queue.ts, billing-queue.ts
    validations/                    # auth.ts, worklet1.ts, worklet2.ts, worklet3.ts
    prisma.ts
    utils.ts
```

---

## Prerequisites & Installation

- **Node.js** `18.17+` / `20+` (verified on `v26.14.0`) and **npm**
- **Neon Serverless PostgreSQL** project with a primary branch and an isolated test branch (e.g., `hms-test`)

```bash
npm install
```

> **Windows PowerShell Note**: If PowerShell script execution policy blocks `npm.ps1`, run `npm.cmd`, `npx.cmd`, and `.\node_modules\.bin\tsx.cmd` (see [SETUP_GUIDE.md](file:///c:/Users/saira/OneDrive/Documents/Hospital-Management-System/SETUP_GUIDE.md)).

---

## Environment Variables

Copy `.env.example` to `.env` (never commit `.env`):

```env
DATABASE_URL="postgresql://USER:PASSWORD@EP-POOLER.REGION.aws.neon.tech/hms_db?sslmode=require&connect_timeout=20"
DIRECT_URL="postgresql://USER:PASSWORD@EP-DIRECT.REGION.aws.neon.tech/hms_db?sslmode=require&connect_timeout=20"
TEST_DATABASE_URL="postgresql://USER:PASSWORD@EP-TEST.REGION.aws.neon.tech/hms_test_db?sslmode=require&connect_timeout=20"
JWT_SECRET="replace-with-a-strong-random-32-plus-char-secret"
NODE_ENV="development"
NEXT_PUBLIC_APP_NAME="Hospital Management System"
NEXT_PUBLIC_ENABLE_DEMO_SWITCHER="true"
```

Generate a 256-bit `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## Database Setup, Migrations & Seeding

### 1. Test Database (`hms-test`) Setup
Run migrations and tests only against `TEST_DATABASE_URL` (`hms-test`) during development:

```bash
npx prisma validate
npx prisma generate
# Set DATABASE_URL and DIRECT_URL in your shell session to your hms-test branch, then:
npx prisma migrate deploy
npx prisma migrate status
```

Seed the `hms-test` branch idempotently:

```bash
npx tsx --env-file=.env prisma/seed.ts --test
```

Verify all 14 tables, 4 enums, and 47 non-PK indexes (including `unique_active_appointment_slot`):

```bash
npx tsx --env-file=.env scratch/verify-db.ts --test
```

### 2. Production Database Migration
See [PRODUCTION_READINESS.md](file:///c:/Users/saira/OneDrive/Documents/Hospital-Management-System/PRODUCTION_READINESS.md) before running `prisma migrate deploy` against `DATABASE_URL` / `DIRECT_URL`.

---

## Running the Application

```bash
# Development server
npm run dev

# TypeScript strict check & ESLint
npm run typecheck
npm run lint

# Production build & local production server
npm run build
npm start
```

Health check endpoint: `GET /api/health` returns JSON with database connectivity, query latency (`SELECT 1`), uptime, Node.js version, and heap memory usage.

---

## Automated Tests (Run Against `hms-test` Only)

All destructive and concurrency tests enforce a safety check that aborts if `TEST_DATABASE_URL` matches `DATABASE_URL` or `DIRECT_URL`.

```bash
npx tsx --env-file=.env scratch/verify-db.ts --test
npx tsx --env-file=.env scratch/test-login.ts
npx tsx --env-file=.env scratch/test-concurrency.ts
npx tsx --env-file=.env scratch/test-team2-edge-cases.ts
npx tsx --env-file=.env scratch/test-team3-e2e.ts
```

---

## Demo Login Accounts (Development / Academic Demo Only)

> **WARNING**: These credentials are strictly for local development and academic evaluation. Disable `DemoSwitcher` before production deployment by setting `NEXT_PUBLIC_ENABLE_DEMO_SWITCHER="false"` and do not seed demo accounts into a live clinical database.

| Account | Role | Email | Password | DemoSwitcher |
| --- | --- | --- | --- | --- |
| Rajeshwari Deshpande | `ADMIN` | `admin@hms.local` | `Password@123` | Yes |
| Sneha Joshi | `RECEPTIONIST` | `receptionist@hms.local` | `Password@123` | Yes |
| Dr. Arjun Mehta (Cardiology, ₹1,500) | `DOCTOR` | `arjun.mehta@hms.local` | `Password@123` | Yes |
| Dr. Priya Nair (Neurology, ₹1,200) | `DOCTOR` | `priya.nair@hms.local` | `Password@123` | Yes |
| Dr. Rohan Kulkarni (Orthopedics, ₹900) | `DOCTOR` | `rohan.kulkarni@hms.local` | `Password@123` | Yes |
| Ananya Sharma | `PATIENT` | `ananya.sharma@hms.local` | `Password@123` | Yes |
| Vikram Patel | `PATIENT` | `vikram.patel@hms.local` | `Password@123` | Yes |
| Meera Iyer | `PATIENT` | `meera.iyer@hms.local` | `Password@123` | Seeded |
| Kabir Deshmukh | `PATIENT` | `kabir.deshmukh@hms.local` | `Password@123` | Seeded |

---

## Backup and Restore

Both CLI scripts cover all **14 Prisma models**, including `DoctorLeave`.

```bash
# Backup hms-test to backups/hms-backup-<timestamp>.json
npx tsx --env-file=.env scripts/backup-db.ts --test

# Restore to hms-test (requires explicit --confirm; validates JSON with Zod first)
npx tsx --env-file=.env scripts/restore-db.ts --test --file backups/hms-backup-example.json --confirm
```

> **Safety Warning**: `restore-db.ts` clears existing rows in reverse foreign-key order and restores all 14 models atomically inside a Prisma transaction. It refuses to execute without `--confirm`. Always take a fresh backup before restoring, and never run `--confirm` against production without explicit authorization.
