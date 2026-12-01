# Production Readiness Checklist & Deployment Runbook

> **CRITICAL SAFETY RULE**: Do **NOT** run migrations, seed scripts, restores, or deployments against the production database without explicit approval at each checkpoint below.

---

## 1. Required Production Environment Variables

Configure these variables strictly in your hosting platform's secret manager (never commit `.env` or secrets to Git):

| Variable | Requirement |
| --- | --- |
| `DATABASE_URL` | Neon **pooled** PostgreSQL connection string for production (`?sslmode=require&connect_timeout=20`) |
| `DIRECT_URL` | Neon **direct** (non-pooled) PostgreSQL connection string for Prisma migrations (`?sslmode=require&connect_timeout=20`) |
| `JWT_SECRET` | Freshly generated CSPRNG 256-bit+ secret (`>= 32` chars), distinct from any development/test secret |
| `NODE_ENV` | `"production"` |
| `NEXT_PUBLIC_APP_NAME` | `"Hospital Management System"` (or hospital brand name) |
| `NEXT_PUBLIC_ENABLE_DEMO_SWITCHER` | **MUST be `"false"`** before running `next build` for production |

*(Do **not** configure `TEST_DATABASE_URL` in production runtime environments.)*

---

## 2. Disabling `DemoSwitcher` & Demo Accounts in Production

1. Set `NEXT_PUBLIC_ENABLE_DEMO_SWITCHER="false"` **at build time** (`next build` inlines `NEXT_PUBLIC_*` variables into the client bundle).
2. Verify that neither the `/login` demo quick-login panel nor the navbar `Demo Switcher (7)` button renders in the built app.
3. **Do not run `prisma/seed.ts`** with `@hms.local` / `Password@123` accounts on a live clinical production database. Instead, provision a real Admin account with a strong password and unique email.

---

## 3. Database Credential & Secret Rotation Requirements

Before going live:
1. **Rotate Neon database passwords** if credentials were ever shared or used in local `.env` setups, and update `DATABASE_URL` / `DIRECT_URL` in the secret store.
2. **Generate a new production `JWT_SECRET`** (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`), never reusing the local development secret.
3. Verify `AUTH_COOKIE_NAME` (`hms_auth_token`) runs over **HTTPS** so `secure: process.env.NODE_ENV === "production"` is enforced by browsers.

---

## 4. Production Database Migration Procedure (Approval Checkpoints)

### Checkpoint A — Pre-Migration Approval
- [ ] Confirm `DATABASE_URL` and `DIRECT_URL` point to the intended **production** Neon branch (not `hms-test`).
- [ ] Confirm a Neon branch snapshot / manual backup exists before altering schema.
- [ ] Obtain explicit owner approval before running migrations.

### Checkpoint B — Apply Migrations (Idempotent)
Run against the production environment:

```bash
npx prisma generate
npx prisma migrate deploy
npx prisma migrate status
```

`prisma migrate deploy` applies both tracked migrations in order:
1. `20261201184755_init` (14 tables, 4 enums, 46 schema indexes)
2. `20261201184900_unique_active_appointment_slot` (PostgreSQL partial unique index `unique_active_appointment_slot` on `appointments ("doctorId", "appointmentDate", "timeSlot") WHERE status <> 'CANCELLED'`)

### Checkpoint C — Post-Migration Schema Verification (Read-Only)
Verify all 14 tables, 4 enums, 47 non-PK indexes, and `unique_active_appointment_slot`:

```bash
npx tsx scratch/verify-db.ts
```

---

## 5. Security, RBAC, and Backup/Restore Checks

- **Authentication**: `bcryptjs` (10 rounds), `jose` HS256 JWT (`7d`), HTTP-only `hms_auth_token` cookie, `src/middleware.ts` Edge protection (`/admin`, `/doctor`, `/patient`, `/receptionist`, `/dashboard`, `/billing`, `/reports`).
- **Server-Side RBAC**: `requireAuth()` and `requireRole()` verify active user status (`isActive === true`) and authoritative role against PostgreSQL on every Server Action and Server Component page.
- **Ownership Isolation**:
  - Doctors can only access patients assigned to them, appointments assigned to them, and bills owned by them (`doctorId` / `appointment.doctorId`).
  - Patients can only view/edit their own profile, appointments, prescriptions, medical reports, and bills.
- **Audit Trail & Backups**:
  - `AuditLog` captures logins, logouts, clinical, billing, payment, and administrative actions.
  - `scripts/backup-db.ts` exports all 14 models (including `DoctorLeave`); `scripts/restore-db.ts` validates JSON with Zod and requires `--confirm`.

---

## 6. Deployment Steps & Rollback Plan

### Deployment Steps
1. Set production environment variables (`DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `NODE_ENV=production`, `NEXT_PUBLIC_ENABLE_DEMO_SWITCHER=false`).
2. Obtain Checkpoint A–B approval and execute `prisma migrate deploy` + `scratch/verify-db.ts`.
3. Build and verify cleanly:
   ```bash
   npm ci
   npx prisma generate
   npm run typecheck
   npm run lint
   npm run build
   ```
4. Start the Next.js production server (`npm start` or platform deployment) and verify `GET /api/health` returns HTTP `200` with `"status": "healthy"` and `"connected": true`.

### Rollback Plan
1. **Application Rollback**: Re-deploy / promote the previous verified build artifact immediately.
2. **Database Rollback**:
   - Do **not** run destructive SQL manually during an active incident.
   - Use Neon's point-in-time recovery / branch restore to the pre-migration snapshot, OR restore a verified JSON backup via `scripts/restore-db.ts --file <backup.json> --confirm` after explicit approval and application maintenance lock.
3. Re-verify `GET /api/health` and `scratch/verify-db.ts` after rollback.
