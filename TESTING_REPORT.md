# Hospital Management System — Testing Report

All database-backed tests and browser checks documented below were executed strictly against the isolated **`hms-test`** Neon PostgreSQL branch. The production database was never modified.

---

## 1. Automated Verification & Test Suites (Executed Post-Final-Edits)

| Suite / Check | Scope Verified | Result |
| --- | --- | --- |
| `tsc --noEmit` | TypeScript `5.7.3` strict mode across entire codebase | **PASSED** (exit `0`) |
| `npm.cmd run lint` | ESLint 9 (`next/core-web-vitals`, `next/typescript`) | **PASSED** (exit `0`) |
| `npm.cmd run build` | Production Next.js `15.1.7` build (all 16 App Router pages, `/api/health`, `Middleware`) | **PASSED** (exit `0`) |
| [verify-db.ts](file:///c:/Users/saira/OneDrive/Documents/Hospital-Management-System/scratch/verify-db.ts) `--test` | PostgreSQL connectivity, 14 tables, 4 enums, 47 non-PK indexes, partial unique index `unique_active_appointment_slot`, 14/14 Prisma delegates | **PASSED** |
| [test-login.ts](file:///c:/Users/saira/OneDrive/Documents/Hospital-Management-System/scratch/test-login.ts) | Zod schemas, `bcryptjs` (10 rounds), `jose` HS256 JWT + tamper rejection, atomic `User`+`Patient`, `Department` delete protection, user deactivation, `AuditLog` | **PASSED** |
| [test-concurrency.ts](file:///c:/Users/saira/OneDrive/Documents/Hospital-Management-System/scratch/test-concurrency.ts) | `AppointmentRequestQueue` $O(1)$ FIFO ordering; 10 simultaneous 3-layer booking requests (`1` succeeded, `9` rejected); 10 simultaneous multi-worker DB-constraint requests (`1` succeeded, `9` rejected); cancelled slot reuse | **PASSED** |
| [test-team2-edge-cases.ts](file:///c:/Users/saira/OneDrive/Documents/Hospital-Management-System/scratch/test-team2-edge-cases.ts) | Past booking rejection, outside-hours rejection, break-time rejection, patient cross-doctor time conflict rejection, doctor leave block, prescription + completion, `MedicalReport.fileUrl` metadata, merge-sort chronological timeline (`asc` and `desc`) | **PASSED** |
| [test-team3-e2e.ts](file:///c:/Users/saira/OneDrive/Documents/Hospital-Management-System/scratch/test-team3-e2e.ts) | `BillingRequestQueue` $O(1)$ FIFO ordering; Decimal math (`₹1,000 + ₹750 + ₹1,500 (cap 2) + ₹250 - 10% + 5% GST = ₹3,307.50`); partial/full payment & overpayment rejection; atomic consultation-to-billing (`₹3,360.00`); doctor bill ownership isolation; all 5 payment methods; JSON backup & FK-ordered restore of all 14 models (including `DoctorLeave`) with `--confirm` guard; department analytics & CSV formatting | **PASSED** |

---

## 2. Live Browser Verification (`http://localhost:3100` on `hms-test`)

Executed in a live headless/webview Chromium browser against the local production-built Next.js server:

- **`/api/health`**: Initial requests during Neon cold wake-up returned HTTP `503` (`status: "degraded"`), then recovered to HTTP `200 OK` (`{"status":"healthy","database":{"connected":true,"latencyMs":2506.55}}`).
- **`/login` & All 7 `DemoSwitcher` Accounts**: **PASSED**
  - `admin@hms.local` → `/admin`
  - `receptionist@hms.local` → `/receptionist`
  - `arjun.mehta@hms.local` → `/doctor`
  - `priya.nair@hms.local` → `/doctor`
  - `rohan.kulkarni@hms.local` → `/doctor`
  - `ananya.sharma@hms.local` → `/patient`
  - `vikram.patel@hms.local` → `/patient`
- **Admin Routes & Controls**: **PASSED** (`/admin`, `/admin/doctors` search/filter, `/admin/patients` search/filter, `/admin/departments` confirmed active-doctor delete protection blocked Cardiology deletion, `/admin/appointments` dynamic 30-min slot modal, `/reports` 14-day charts + `14-Day Revenue CSV` download, `/admin/audit-logs` action filter, `/admin/settings`, `/billing` itemized INR/GST printable invoice modal).
- **Doctor Routes & Ownership**: **PASSED** (`/doctor`, Patient Medical History Timeline modal, `/doctor/schedule` weekly schedule & leave history, `/billing` doctor-scoped invoice `INV-SEED-0001`).
- **Patient Workflows & Notifications**: **PASSED** (`NotificationBell` dropdown, `/patient` appointments/prescriptions/reports/history, `/register` self-registration, booking & cancelling an appointment — succeeded on retry prior to the 15s transaction timeout fix).
- **RBAC Redirect Enforcement**: **PASSED** — Logged in as patient `vikram.patel@hms.local`, navigating to `/admin`, `/doctor`, `/receptionist`, and `/reports` all redirected to `/patient`.
- **Browser Console Errors**: None observed.

---

## 3. Bugs Found and Fixed During Phase 5

1. **Prisma `P2028` 5,000ms Interactive Transaction Timeout over Neon RTT**:
   - Extended interactive `prisma.$transaction()` calls across `booking-engine.ts`, `appointment.ts`, `auth.ts`, `medical-record.ts`, `patient.ts`, and `doctor.ts` with `{ timeout: 15000, maxWait: 10000 }`.
2. **`DemoSwitcher` Hidden Under Local `next start`**:
   - Updated `DemoSwitcher.tsx` and `src/app/login/page.tsx` to gate visibility on `NEXT_PUBLIC_ENABLE_DEMO_SWITCHER !== "false"` instead of `NODE_ENV === "production"`, preserving an explicit production toggle while enabling local production-build evaluation.
3. **Doctor Report Appointment Linking & Client Refresh**:
   - Added an optional **Linked Appointment** dropdown to the Doctor medical report modal and `router.refresh()` calls after clinical/patient mutations.
4. **Admin Stat Card Links & Invoice Dialog Semantics**:
   - Linked Admin overview cards directly to `/admin/appointments` and `/reports`, and added `role="dialog"` / `aria-modal="true"` to the printable invoice modal in `BillingClient.tsx`.

---

## 4. Tests Not Performed Interactively in Browser UI

The following workflows were verified in the automated server-action/domain/database test suites above, but their modal forms were **not submitted end-to-end via browser clicks**:
- Creating, editing, or deactivating a doctor, patient, or department from Admin UI modals.
- Receptionist check-in, reschedule, doctor reassignment, and no-show UI actions.
- Doctor submitting a digital prescription/consultation completion or medical report metadata via UI modals.
- Submitting a partial/full payment or custom invoice in `/billing`, invoking the native browser `window.print()` dialog, or saving a setting in `/admin/settings`.
- Re-testing the browser appointment booking click after applying the 15-second transaction timeout fix.

---

## 5. Remaining Limitations

- **Neon Serverless Cold-Start Latency**: When an idle Neon branch suspends, the initial connection can hit Prisma's default 5s connect timeout unless `?connect_timeout=20` is included in the PostgreSQL connection string.
- **Documented Report Scope**: Single-process in-memory queues (`AppointmentRequestQueue`, `BillingRequestQueue`), URL-based `MedicalReport.fileUrl` metadata, and 20-second notification polling remain intact per the academic report architecture.
