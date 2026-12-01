# Windows PowerShell Setup Guide (Beginner-Friendly)

This guide walks you through setting up and running the **Hospital Management System (HMS)** locally on Windows using **PowerShell** and the isolated **`hms-test`** Neon PostgreSQL branch.

---

## 1. Verify Node.js and `npm`

Open PowerShell inside the project root (`Hospital-Management-System`) and check your Node.js version (`18.17+` or `20+` required):

```powershell
node -v
npm.cmd -v
```

> **Why `npm.cmd`?** On Windows systems where PowerShell's script execution policy restricts `.ps1` scripts, `npm` may fail on `npm.ps1`. Calling `npm.cmd`, `npx.cmd`, or `.\node_modules\.bin\<tool>.cmd` runs the Windows batch wrapper directly without lowering system security policies.

If `node` is not recognized after installation, prepend `C:\Program Files\nodejs` to your current PowerShell session:

```powershell
$env:PATH = "C:\Program Files\nodejs;" + $env:PATH
```

---

## 2. Install Project Dependencies

```powershell
npm.cmd install
```

---

## 3. Configure `.env` Safely

1. Copy `.env.example` to `.env` if `.env` does not already exist:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Open `.env` in your editor and fill in your **Neon PostgreSQL** URLs:
   - `DATABASE_URL` and `DIRECT_URL`: primary/production branch (leave untouched during local testing)
   - `TEST_DATABASE_URL`: your separate **`hms-test`** Neon branch connection string
   - Tip: append `&connect_timeout=20` (or `?connect_timeout=20`) to Neon URLs so Prisma handles Neon serverless cold-start wake-ups cleanly.
3. Generate a strong random `JWT_SECRET` (at least 32 characters) and paste it into `.env`:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
4. Never share or commit `.env` (it is excluded by `.gitignore`).

---

## 4. Generate Prisma Client & Migrate `hms-test` Only

To ensure migrations target **`hms-test`** and never touch production, load `TEST_DATABASE_URL` into ephemeral session environment variables:

```powershell
$lines = Get-Content '.\.env'
function GetEnvVal($k) {
  $m = $lines | Where-Object { $_ -match "^\s*$k\s*=" } | Select-Object -Last 1
  if (-not $m) { return '' }
  return ($m -split '=', 2)[1].Trim().Trim('"').Trim("'")
}

$testUrl = GetEnvVal 'TEST_DATABASE_URL'
$testDirect = $testUrl -replace '-pooler\.', '.'

$env:DATABASE_URL = $testUrl
$env:DIRECT_URL = $testDirect

.\node_modules\.bin\prisma.cmd validate
.\node_modules\.bin\prisma.cmd generate
.\node_modules\.bin\prisma.cmd migrate deploy
.\node_modules\.bin\prisma.cmd migrate status
```

---

## 5. Verify Schema & Seed `hms-test`

```powershell
.\node_modules\.bin\tsx.cmd --env-file=.env scratch/verify-db.ts --test
.\node_modules\.bin\tsx.cmd --env-file=.env prisma/seed.ts --test
```

You should see:
- `14` database tables, `4` enums, `47` non-PK PostgreSQL indexes, and `unique_active_appointment_slot: PRESENT`.
- `Seed completed: 5 departments, 3 doctors, 4 patients, 19 schedules.`

---

## 6. Run TypeScript, ESLint, and Automated Tests

```powershell
.\node_modules\.bin\tsc.cmd --noEmit
npm.cmd run lint

.\node_modules\.bin\tsx.cmd --env-file=.env scratch/test-login.ts
.\node_modules\.bin\tsx.cmd --env-file=.env scratch/test-concurrency.ts
.\node_modules\.bin\tsx.cmd --env-file=.env scratch/test-team2-edge-cases.ts
.\node_modules\.bin\tsx.cmd --env-file=.env scratch/test-team3-e2e.ts
```

---

## 7. Build and Run Locally Against `hms-test`

```powershell
npm.cmd run build

# Point the local server strictly to hms-test
$env:DATABASE_URL = $testUrl
$env:DIRECT_URL = $testDirect
npm.cmd start
```

Open `http://localhost:3000/login` (or `http://localhost:3000/api/health`) in your browser and use the **Demo Quick Login** buttons (see [README.md](file:///c:/Users/saira/OneDrive/Documents/Hospital-Management-System/README.md) for demo credentials).

---

## 8. Troubleshooting

- **`P1001: Can't reach database server` on first run**: Neon Serverless branches auto-suspend when idle. Retry after 2–3 seconds or add `&connect_timeout=20` to `TEST_DATABASE_URL`.
- **`npm.ps1 cannot be loaded`**: Use `npm.cmd` instead of `npm`.
- **`P2028: Transaction not found`**: Ensure your connection string includes `connect_timeout=20` and you are running the latest code where interactive transactions use `{ timeout: 15000, maxWait: 10000 }`.
