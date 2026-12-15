import { pool } from '../db/index.ts';
import { hashPassword } from './auth.ts';
import { liveConsumptionRecords } from '../data/liveConsumptions.ts';
import { liveMortalityLogs, liveVaccineSchedules } from '../data/liveBirdHealth.ts';
import {
  liveStaffRoster,
  liveAdvanceRecords,
  liveSalaryDisbursals,
} from '../data/liveSalaries.ts';
import {
  liveFeedDistributors,
  liveFeedLedgerEntries,
} from '../data/liveFeedLedger.ts';

let initPromise: Promise<void> | null = null;

function flockNameForId(fid: number): string {
  if (fid === 8) return 'Unit 1';
  if (fid === 9) return 'Unit 2';
  if (fid === 10) return 'Unit 3';
  return `Unit ${fid}`;
}

const PG_INT_MAX = 2147483647;

function safePgInt(val: any): number {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') return 0;
  const str = String(val).trim();
  if (!/^\d+$/.test(str)) return 0;
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num <= 0 || num > PG_INT_MAX) return 0;
  return num;
}

export function flockIdFromInput(flockId?: any, flockName?: string): number {
  const num = safePgInt(flockId);
  if (num > 0) return num;
  if (flockName) {
    const low = flockName.toLowerCase();
    if (low.includes('2')) return 9;
    if (low.includes('3')) return 10;
    if (low.includes('1')) return 8;
  }
  return 8;
}

async function alignSequence(tableName: string) {
  try {
    await pool.query(
      `SELECT setval(pg_get_serial_sequence('public."${tableName}"', 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM public."${tableName}"), 1), 1), true)`
    );
  } catch (err) {
    console.warn(`Sequence align warning for ${tableName}:`, err);
  }
}

async function hasMeta(key: string): Promise<boolean> {
  const res = await pool.query('SELECT value FROM public."AppMeta" WHERE key = $1 LIMIT 1', [key]);
  return res.rows.length > 0;
}

async function setMeta(key: string, value = '1') {
  await pool.query(
    `INSERT INTO public."AppMeta" (key, value, "updatedAt")
     VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = NOW()`,
    [key, value]
  );
}

async function enforcePublicSchemaSecurity(): Promise<void> {
  await pool.query(`
    DO $$
    DECLARE
      rec RECORD;
    BEGIN
      FOR rec IN
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'public'
      LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', rec.tablename);
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM anon, authenticated, PUBLIC', rec.tablename);
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'deny_public_api_access', rec.tablename);
        EXECUTE format(
          'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',
          'deny_public_api_access',
          rec.tablename
        );
      END LOOP;
    END $$;
  `);

  await pool.query(`
    REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon, authenticated, PUBLIC;
    REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated, PUBLIC;
    REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated, PUBLIC;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated, PUBLIC;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated, PUBLIC;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated, PUBLIC;
  `);
}

async function runInitialization(): Promise<void> {
  // 1. Metadata & Additional Tables
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public."AppMeta" (
      key text PRIMARY KEY,
      value text NOT NULL,
      "updatedAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS public."VaccineSchedule" (
      id serial PRIMARY KEY,
      "clientId" text,
      "flockId" integer NOT NULL,
      "flockName" text,
      "vaccineName" text NOT NULL,
      "scheduledWeek" integer,
      "scheduledDate" text,
      "administeredDate" text,
      status text NOT NULL DEFAULT 'Scheduled',
      method text,
      dosage text,
      "batchNumber" text,
      "vetNotes" text,
      "createdAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS public."BankAccount" (
      id text PRIMARY KEY,
      "bankName" text NOT NULL,
      "accountTitle" text NOT NULL,
      "accountNumber" text DEFAULT '',
      "openingBalance" double precision NOT NULL DEFAULT 0,
      "openingDate" text,
      notes text DEFAULT '',
      "createdAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS public."StaffWorker" (
      id text PRIMARY KEY,
      name text NOT NULL,
      role text NOT NULL,
      "farmAssigned" text,
      "flockId" integer,
      "flockName" text,
      "monthlySalary" double precision NOT NULL DEFAULT 0,
      "advanceBalance" double precision NOT NULL DEFAULT 0,
      phone text,
      status text NOT NULL DEFAULT 'Active',
      "joinedDate" text,
      "checkInTime" text,
      "checkOutTime" text,
      shift text,
      "shiftHours" integer DEFAULT 10,
      "attendanceStatus" text DEFAULT 'Present',
      notes text,
      "createdAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS public."PowerConsumption" (
      id serial PRIMARY KEY,
      "clientId" text,
      date text NOT NULL,
      "flockId" integer NOT NULL DEFAULT 8,
      "flockName" text,
      "solarProducedUnits" double precision NOT NULL DEFAULT 0,
      "solarConsumedUnits" double precision NOT NULL DEFAULT 0,
      "gridConsumedUnits" double precision NOT NULL DEFAULT 0,
      "unitRatePkr" double precision NOT NULL DEFAULT 35,
      "gridUnitRatePkr" double precision NOT NULL DEFAULT 60,
      "dieselPurchasedLiters" double precision NOT NULL DEFAULT 0,
      "dieselConsumedLiters" double precision NOT NULL DEFAULT 0,
      "dieselRatePerLiter" double precision NOT NULL DEFAULT 0,
      "dieselPurchaseCost" double precision NOT NULL DEFAULT 0,
      "referenceNo" text DEFAULT '',
      notes text DEFAULT '',
      "createdAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    ALTER TABLE public."PowerConsumption" ADD COLUMN IF NOT EXISTS "gridUnitRatePkr" double precision NOT NULL DEFAULT 60;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS public."FeedDistributor" (
      id text PRIMARY KEY,
      name text NOT NULL,
      "accountCode" text DEFAULT '',
      "accountTitle" text DEFAULT '',
      "contactPerson" text DEFAULT '',
      phone text DEFAULT '',
      address text DEFAULT '',
      "flockId" integer DEFAULT 10,
      "flockName" text DEFAULT 'Unit 3',
      "openingBalance" double precision NOT NULL DEFAULT 0,
      notes text DEFAULT '',
      "createdAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS public."FeedLedger" (
      id serial PRIMARY KEY,
      "clientId" text UNIQUE,
      "srNo" integer,
      "distributorId" text NOT NULL,
      "distributorName" text NOT NULL,
      "flockId" integer NOT NULL DEFAULT 10,
      "flockName" text DEFAULT 'Unit 3',
      date text NOT NULL,
      "voucherNo" text DEFAULT '',
      "vehicleNo" text DEFAULT '',
      "entryType" text NOT NULL DEFAULT 'credit_purchase',
      "paymentBasis" text NOT NULL DEFAULT 'Credit',
      description text NOT NULL DEFAULT '',
      "subParty" text DEFAULT '',
      qty double precision NOT NULL DEFAULT 0,
      rate double precision NOT NULL DEFAULT 0,
      amount double precision NOT NULL DEFAULT 0,
      discount double precision NOT NULL DEFAULT 0,
      freight double precision NOT NULL DEFAULT 0,
      addition double precision NOT NULL DEFAULT 0,
      debit double precision NOT NULL DEFAULT 0,
      credit double precision NOT NULL DEFAULT 0,
      notes text DEFAULT '',
      "createdAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS "idx_feed_ledger_dist_date" ON public."FeedLedger" ("distributorId", date, id);

    CREATE TABLE IF NOT EXISTS public."Partner" (
      id text PRIMARY KEY,
      name text NOT NULL,
      phone text DEFAULT '',
      email text DEFAULT '',
      "sharePercent" double precision NOT NULL DEFAULT 0,
      "initialInvestment" double precision NOT NULL DEFAULT 0,
      "openingDate" text NOT NULL,
      status text NOT NULL DEFAULT 'Active',
      notes text DEFAULT '',
      "createdAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS public."PartnerLedger" (
      id serial PRIMARY KEY,
      "clientId" text UNIQUE,
      "partnerId" text NOT NULL,
      "partnerName" text NOT NULL,
      date text NOT NULL,
      "entryType" text NOT NULL DEFAULT 'cash_in',
      amount double precision NOT NULL DEFAULT 0,
      "paymentMode" text NOT NULL DEFAULT 'Cash',
      "bankName" text DEFAULT '',
      "voucherNo" text DEFAULT '',
      description text NOT NULL DEFAULT '',
      notes text DEFAULT '',
      "createdAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS "idx_partner_ledger_pid_date" ON public."PartnerLedger" ("partnerId", date, id);
  `);

  // 2. Non-destructive schema extensions & sequence alignment (guarded once per schema version)
  if (!(await hasMeta('schema_migrated_v2'))) {
    await pool.query(`
      ALTER TABLE public."user" ADD COLUMN IF NOT EXISTS "farmAssigned" text DEFAULT 'All Farm Complexes';
      ALTER TABLE public."user" ADD COLUMN IF NOT EXISTS "lastLogin" text;

      ALTER TABLE public."Flock" ADD COLUMN IF NOT EXISTS "ageWeeks" integer;
      ALTER TABLE public."Flock" ADD COLUMN IF NOT EXISTS "shedNumber" text;

      ALTER TABLE public."Farm" ADD COLUMN IF NOT EXISTS capacity integer DEFAULT 50000;
      ALTER TABLE public."Farm" ADD COLUMN IF NOT EXISTS "currentBirds" integer DEFAULT 0;
      ALTER TABLE public."Farm" ADD COLUMN IF NOT EXISTS "shedsCount" integer DEFAULT 1;
      ALTER TABLE public."Farm" ADD COLUMN IF NOT EXISTS manager text DEFAULT 'Farm Supervisor';
      ALTER TABLE public."Farm" ADD COLUMN IF NOT EXISTS temperature double precision DEFAULT 25;
      ALTER TABLE public."Farm" ADD COLUMN IF NOT EXISTS humidity double precision DEFAULT 56;

      ALTER TABLE public."EggProduction" ADD COLUMN IF NOT EXISTS "clientId" text;
      ALTER TABLE public."EggProduction" ADD COLUMN IF NOT EXISTS cartons integer;
      ALTER TABLE public."EggProduction" ADD COLUMN IF NOT EXISTS trays integer;
      ALTER TABLE public."EggProduction" ADD COLUMN IF NOT EXISTS eggs integer;
      ALTER TABLE public."EggProduction" ADD COLUMN IF NOT EXISTS "morningEggs" integer;
      ALTER TABLE public."EggProduction" ADD COLUMN IF NOT EXISTS "eveningEggs" integer;

      ALTER TABLE public."Expense" ADD COLUMN IF NOT EXISTS "clientId" text;

      ALTER TABLE public."Sale" ADD COLUMN IF NOT EXISTS "clientId" text;
      ALTER TABLE public."Sale" ADD COLUMN IF NOT EXISTS rate double precision;
      ALTER TABLE public."Sale" ADD COLUMN IF NOT EXISTS "bankId" text;
      ALTER TABLE public."Sale" ADD COLUMN IF NOT EXISTS "bankName" text;
      ALTER TABLE public."Sale" ADD COLUMN IF NOT EXISTS "paymentMethod" text;
      ALTER TABLE public."Sale" ADD COLUMN IF NOT EXISTS cartons integer;
      ALTER TABLE public."Sale" ADD COLUMN IF NOT EXISTS trays integer;
      ALTER TABLE public."Sale" ADD COLUMN IF NOT EXISTS "looseEggs" integer;

      ALTER TABLE public."Stock" ADD COLUMN IF NOT EXISTS "clientId" text;

      ALTER TABLE public."BirdHealth" ADD COLUMN IF NOT EXISTS "clientId" text;
      ALTER TABLE public."BirdHealth" ADD COLUMN IF NOT EXISTS cause text;
      ALTER TABLE public."BirdHealth" ADD COLUMN IF NOT EXISTS symptoms text;
      ALTER TABLE public."BirdHealth" ADD COLUMN IF NOT EXISTS "recordedBy" text;

      ALTER TABLE public."DailyConsumption" ADD COLUMN IF NOT EXISTS "clientId" text;
      ALTER TABLE public."DailyConsumption" ADD COLUMN IF NOT EXISTS bags integer;
      ALTER TABLE public."DailyConsumption" ADD COLUMN IF NOT EXISTS "gramsPerBird" double precision;
      ALTER TABLE public."DailyConsumption" ADD COLUMN IF NOT EXISTS "challanNo" text;

      ALTER TABLE public."Salary" ADD COLUMN IF NOT EXISTS "clientId" text;
      ALTER TABLE public."Salary" ADD COLUMN IF NOT EXISTS "recordType" text DEFAULT 'salary';
      ALTER TABLE public."Salary" ADD COLUMN IF NOT EXISTS date text;
      ALTER TABLE public."Salary" ADD COLUMN IF NOT EXISTS month text;
      ALTER TABLE public."Salary" ADD COLUMN IF NOT EXISTS "challanNo" text;
      ALTER TABLE public."Salary" ADD COLUMN IF NOT EXISTS "paymentMode" text;
      ALTER TABLE public."Salary" ADD COLUMN IF NOT EXISTS "bankName" text;
      ALTER TABLE public."Salary" ADD COLUMN IF NOT EXISTS deduction double precision DEFAULT 0;
      ALTER TABLE public."Salary" ADD COLUMN IF NOT EXISTS "remainingBalance" double precision DEFAULT 0;
      ALTER TABLE public."Salary" ADD COLUMN IF NOT EXISTS "repaymentStatus" text;
    `);

    // 3. Align sequences across all serial tables
    await Promise.all([
      alignSequence('Farm'),
      alignSequence('Flock'),
      alignSequence('EggProduction'),
      alignSequence('Expense'),
      alignSequence('Sale'),
      alignSequence('Stock'),
      alignSequence('Salary'),
      alignSequence('BirdHealth'),
      alignSequence('DailyConsumption'),
      alignSequence('VaccineSchedule'),
      alignSequence('PowerConsumption'),
      alignSequence('user'),
    ]);

    await setMeta('schema_migrated_v2');
  }

  if (!(await hasMeta('perf_indexes_v1'))) {
    await pool.query(`
      CREATE INDEX IF NOT EXISTS "idx_expense_clientId" ON public."Expense" ("clientId");
      CREATE INDEX IF NOT EXISTS "idx_sale_clientId" ON public."Sale" ("clientId");
      CREATE INDEX IF NOT EXISTS "idx_stock_expenseId" ON public."Stock" ("expenseId");
    `);
    await setMeta('perf_indexes_v1');
  }

  if (!(await hasMeta('sale_gift_v1'))) {
    await pool.query(`
      ALTER TABLE public."Sale" ADD COLUMN IF NOT EXISTS "isGift" boolean NOT NULL DEFAULT false;
      UPDATE public."Sale"
      SET "isGift" = true
      WHERE head = 'EGG' AND "totalAmount" = 0 AND "itemsSold" > 0 AND "isGift" = false;
    `);
    await setMeta('sale_gift_v1');
  }

  if (!(await hasMeta('sale_loose_v1'))) {
    await pool.query(`
      ALTER TABLE public."Sale" ADD COLUMN IF NOT EXISTS "isLooseSale" boolean NOT NULL DEFAULT false;
    `);
    await setMeta('sale_loose_v1');
  }

  // 4. One-Time Idempotent Seeding (only when empty & not previously seeded)
  // 4a. Users
  if (!(await hasMeta('users_seeded_v1'))) {
    const userCntRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM public."user"');
    if (userCntRes.rows[0].cnt === 0) {
      const initialUsers = [
        { name: 'Ahsan Nawaz', email: 'aaglobal500@gmail.com', role: 'super_admin', farmAssigned: 'All Farm Complexes', pass: 'GreenovaAdmin@2026', verified: true },
        { name: 'Farm Director (Admin)', email: 'admin@greenovapk.com', role: 'admin', farmAssigned: 'All Farm Complexes', pass: 'Greenova@2026', verified: true },
        { name: 'Dr. Tariq (Chief Vet)', email: 'vet.tariq@greenovapk.com', role: 'veterinarian', farmAssigned: 'Unit 1 & Unit 2', pass: 'Greenova@2026', verified: true },
        { name: 'Mustafa (Shed In-charge)', email: 'mustafa@greenovapk.com', role: 'supervisor', farmAssigned: 'GreenOva Unit 2', pass: 'Greenova@2026', verified: true },
        { name: 'Sadam (Shift Lead)', email: 'sadam@greenovapk.com', role: 'supervisor', farmAssigned: 'GreenOva Unit 3', pass: 'Greenova@2026', verified: true },
        { name: 'Farooq (Accounts Officer)', email: 'accounts@greenovapk.com', role: 'accountant', farmAssigned: 'Head Office', pass: 'Greenova@2026', verified: true },
        { name: 'Rana Adeel', email: 'adeelrana981@gmail.com', role: 'admin', farmAssigned: 'All Farm Complexes', pass: 'Greenova@2026', verified: true },
        { name: 'Midhat Fatima', email: 'midhatfatima2004@gmail.com', role: 'admin', farmAssigned: 'All Farm Complexes', pass: 'Greenova@2026', verified: true },
      ];
      for (const u of initialUsers) {
        await pool.query(
          `INSERT INTO public."user" (name, email, password, status, role, "isEmailVerified", "farmAssigned", "lastLogin", "createdAt")
           VALUES ($1, $2, $3, 'allowed'::"UserStatus", $4, $5, $6, 'Ready', NOW())`,
          [u.name, u.email, hashPassword(u.pass), u.role, u.verified, u.farmAssigned]
        );
      }
    }
    await setMeta('users_seeded_v1');
  }

  // 4b. DailyConsumption (including Unit 3 Mar–Oct 2026 + Unit 1 & Unit 2 baseline)
  if (!(await hasMeta('consumptions_seeded_v1'))) {
    const cntRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM public."DailyConsumption"');
    if (cntRes.rows[0].cnt === 0) {
      for (const c of liveConsumptionRecords) {
        const fid = flockIdFromInput(c.flockId, c.flockName);
        const bags = Number(c.bags ?? Math.round((Number(c.feedQuantityKg) || 0) / 50));
        const feedKg = Number(c.feedQuantityKg || bags * 50);
        await pool.query(
          `INSERT INTO public."DailyConsumption" ("clientId", date, "flockId", "feedQuantity", "waterIntake", "feedType", notes, bags, "gramsPerBird", "challanNo", "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())`,
          [
            c.id,
            c.date ? new Date(c.date).toISOString() : new Date().toISOString(),
            fid,
            feedKg,
            Number(c.waterIntakeLiters || 0),
            c.feedType || 'Layer Feed 13',
            c.notes || '',
            bags,
            Number(c.gramsPerBird || 0),
            c.challanNo || '',
          ]
        );
      }
      await alignSequence('DailyConsumption');
    }
    await setMeta('consumptions_seeded_v1');
  }

  // 4c. BirdHealth mortality logs
  if (!(await hasMeta('bird_health_seeded_v1'))) {
    const cntRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM public."BirdHealth"');
    if (cntRes.rows[0].cnt === 0) {
      for (const m of liveMortalityLogs) {
        const fid = flockIdFromInput(m.flockId, m.flockName);
        await pool.query(
          `INSERT INTO public."BirdHealth" ("clientId", date, "flockId", "openingBirds", mortality, cull, notes, cause, symptoms, "recordedBy", "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, 0, $6, $7, $8, $9, NOW(), NOW())`,
          [
            m.id,
            m.date ? new Date(m.date).toISOString() : new Date().toISOString(),
            fid,
            fid === 8 ? 24786 : fid === 9 ? 31739 : 25189,
            Number(m.count || 0),
            m.symptoms || m.cause || '',
            m.cause || 'Daily Mortality',
            m.symptoms || '',
            m.recordedBy || 'Farm Admin',
          ]
        );
      }
      await alignSequence('BirdHealth');
    }
    await setMeta('bird_health_seeded_v1');
  }

  // Ensure BirdHealth logs stay reconciled with authoritative Flock.mortality values on startup
  await reconcileAllFlocksBirdHealth();

  // 4d. VaccineSchedule
  if (!(await hasMeta('vaccines_seeded_v1'))) {
    const cntRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM public."VaccineSchedule"');
    if (cntRes.rows[0].cnt === 0) {
      for (const v of liveVaccineSchedules) {
        const fid = flockIdFromInput(v.flockId, v.flockName);
        await pool.query(
          `INSERT INTO public."VaccineSchedule" ("clientId", "flockId", "flockName", "vaccineName", "scheduledWeek", "scheduledDate", "administeredDate", status, method, dosage, "batchNumber", "vetNotes", "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())`,
          [
            v.id,
            fid,
            v.flockName || flockNameForId(fid),
            v.vaccineName,
            Number(v.scheduledWeek || 0),
            v.scheduledDate || null,
            v.administeredDate || null,
            v.status || 'Scheduled',
            v.method || 'Drinking Water',
            v.dosage || '',
            v.batchNumber || '',
            v.vetNotes || '',
          ]
        );
      }
      await alignSequence('VaccineSchedule');
    }
    await setMeta('vaccines_seeded_v1');
  }

  // 4e. StaffWorker
  if (!(await hasMeta('workers_seeded_v1'))) {
    const cntRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM public."StaffWorker"');
    if (cntRes.rows[0].cnt === 0) {
      for (const w of liveStaffRoster) {
        const fid = flockIdFromInput(w.flockId, w.flockName);
        await pool.query(
          `INSERT INTO public."StaffWorker" (id, name, role, "farmAssigned", "flockId", "flockName", "monthlySalary", "advanceBalance", phone, status, "joinedDate", "checkInTime", "checkOutTime", shift, "shiftHours", "attendanceStatus", notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
           ON CONFLICT (id) DO NOTHING`,
          [
            w.id,
            w.name,
            w.role,
            w.farmAssigned || '',
            fid,
            w.flockName || flockNameForId(fid),
            Number(w.monthlySalary || 0),
            Number(w.advanceBalance || 0),
            w.phone || '',
            w.status || 'Active',
            w.joinedDate || '',
            w.checkInTime || '',
            w.checkOutTime || '',
            w.shift || 'Morning Shift (07:00 - 17:00)',
            Number(w.shiftHours || 10),
            w.attendanceStatus || 'Present',
            w.notes || '',
          ]
        );
      }
    }
    await setMeta('workers_seeded_v1');
  }

  // 4f. Salary Disbursals & Advance Records
  if (!(await hasMeta('salaries_seeded_v1'))) {
    const existingRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM public."Salary" WHERE "clientId" IS NOT NULL');
    if (existingRes.rows[0].cnt === 0) {
      for (const s of liveSalaryDisbursals) {
        const fid = flockIdFromInput(s.flockId, s.flockName);
        await pool.query(
          `INSERT INTO public."Salary" ("clientId", "recordType", "employeeName", designation, "basicSalary", "salaryAmount", advance, deduction, total, remarks, "flockId", date, month, "challanNo", "paymentMode", "repaymentStatus", "createdAt", "updatedAt")
           VALUES ($1, 'salary_disbursal', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW(), NOW())`,
          [
            s.id,
            s.employeeName,
            s.designation || 'Farm Staff',
            Number(s.basicSalary || 0),
            Number(s.netSalaryPaid || 0),
            Number(s.advanceDeducted || 0),
            Number(s.penaltyDeduction || 0),
            Number(s.totalSalary || s.netSalaryPaid || 0),
            s.remarks || '',
            fid,
            s.paymentDate || '',
            s.month || '',
            s.challanNo || '',
            s.paymentMethod || 'Cash',
            s.status || 'Paid',
          ]
        );
      }
      for (const a of liveAdvanceRecords) {
        const fid = flockIdFromInput(a.flockId, a.flockName);
        await pool.query(
          `INSERT INTO public."Salary" ("clientId", "recordType", "employeeName", designation, "basicSalary", "salaryAmount", advance, deduction, "remainingBalance", total, remarks, "flockId", date, "challanNo", "repaymentStatus", "createdAt", "updatedAt")
           VALUES ($1, 'advance', $2, $3, 0, 0, $4, $5, $6, $4, $7, $8, $9, $10, $11, NOW(), NOW())`,
          [
            a.id,
            a.employeeName,
            a.designation || 'Farm Staff',
            Number(a.advanceAmount || 0),
            Number(a.deductedAmount || 0),
            Number(a.remainingBalance || 0),
            a.remarks || '',
            fid,
            a.date || '',
            a.challanNo || '',
            a.repaymentStatus || 'Pending',
          ]
        );
      }
      await alignSequence('Salary');
    }
    await setMeta('salaries_seeded_v1');
  }

  // 4g. Feed Distributors & Unit 3 Mukhtar Feeds Ledger (all 64 entries)
  if (!(await hasMeta('feed_ledger_seeded_v1'))) {
    const distCnt = await pool.query('SELECT COUNT(*)::int AS cnt FROM public."FeedDistributor"');
    if (distCnt.rows[0].cnt === 0) {
      for (const d of liveFeedDistributors) {
        const fid = flockIdFromInput(d.flockId, d.flockName);
        await pool.query(
          `INSERT INTO public."FeedDistributor" (id, name, "accountCode", "accountTitle", "contactPerson", phone, address, "flockId", "flockName", "openingBalance", notes, "createdAt", "updatedAt")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),NOW())
           ON CONFLICT (id) DO NOTHING`,
          [
            d.id,
            d.name,
            d.accountCode || '',
            d.accountTitle || '',
            d.contactPerson || '',
            d.phone || '',
            d.address || '',
            fid,
            d.flockName || flockNameForId(fid),
            Number(d.openingBalance || 0),
            d.notes || '',
          ]
        );
      }
    }

    const ledgerCnt = await pool.query('SELECT COUNT(*)::int AS cnt FROM public."FeedLedger"');
    if (ledgerCnt.rows[0].cnt === 0) {
      for (const row of liveFeedLedgerEntries) {
        const fid = flockIdFromInput(row.flockId, row.flockName);
        await pool.query(
          `INSERT INTO public."FeedLedger" (
             "clientId", "srNo", "distributorId", "distributorName", "flockId", "flockName",
             date, "voucherNo", "vehicleNo", "entryType", "paymentBasis", description, "subParty",
             qty, rate, amount, discount, freight, addition, debit, credit, notes, "createdAt", "updatedAt"
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,NOW(),NOW())
           ON CONFLICT ("clientId") DO NOTHING`,
          [
            row.id,
            row.srNo ?? null,
            row.distributorId,
            row.distributorName,
            fid,
            row.flockName || flockNameForId(fid),
            row.date,
            row.voucherNo || '',
            row.vehicleNo || '',
            row.entryType,
            row.paymentBasis,
            row.description,
            row.subParty || '',
            Number(row.qty || 0),
            Number(row.rate || 0),
            Number(row.amount || 0),
            Number(row.discount || 0),
            Number(row.freight || 0),
            Number(row.addition || 0),
            Number(row.debit || 0),
            Number(row.credit || 0),
            row.notes || '',
          ]
        );
      }
      await alignSequence('FeedLedger');
    }
    await setMeta('feed_ledger_seeded_v1');
  }

  // 4g-2. Unit 2 Crystal Feed (MPS) Distributor & 209 Ledger Entries
  if (!(await hasMeta('feed_ledger_unit2_seeded_v1'))) {
    const u2Dists = liveFeedDistributors.filter((d) => d.id === 'dist-crystal-feed-unit2');
    for (const d of u2Dists) {
      const fid = flockIdFromInput(d.flockId, d.flockName);
      await pool.query(
        `INSERT INTO public."FeedDistributor" (id, name, "accountCode", "accountTitle", "contactPerson", phone, address, "flockId", "flockName", "openingBalance", notes, "createdAt", "updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),NOW())
         ON CONFLICT (id) DO NOTHING`,
        [
          d.id,
          d.name,
          d.accountCode || '',
          d.accountTitle || '',
          d.contactPerson || '',
          d.phone || '',
          d.address || '',
          fid,
          d.flockName || flockNameForId(fid),
          Number(d.openingBalance || 0),
          d.notes || '',
        ]
      );
    }

    const u2Rows = liveFeedLedgerEntries.filter(
      (row) => row.distributorId === 'dist-crystal-feed-unit2'
    );
    for (const row of u2Rows) {
      const fid = flockIdFromInput(row.flockId, row.flockName);
      await pool.query(
        `INSERT INTO public."FeedLedger" (
           "clientId", "srNo", "distributorId", "distributorName", "flockId", "flockName",
           date, "voucherNo", "vehicleNo", "entryType", "paymentBasis", description, "subParty",
           qty, rate, amount, discount, freight, addition, debit, credit, notes, "createdAt", "updatedAt"
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,NOW(),NOW())
         ON CONFLICT ("clientId") DO NOTHING`,
        [
          row.id,
          row.srNo ?? null,
          row.distributorId,
          row.distributorName,
          fid,
          row.flockName || flockNameForId(fid),
          row.date,
          row.voucherNo || '',
          row.vehicleNo || '',
          row.entryType,
          row.paymentBasis,
          row.description,
          row.subParty || '',
          Number(row.qty || 0),
          Number(row.rate || 0),
          Number(row.amount || 0),
          Number(row.discount || 0),
          Number(row.freight || 0),
          Number(row.addition || 0),
          Number(row.debit || 0),
          Number(row.credit || 0),
          row.notes || '',
        ]
      );
    }
    await alignSequence('FeedLedger');
    await setMeta('feed_ledger_unit2_seeded_v1');
  }

  // 4g-3. Unit 1 Crystal Feed (MPS - New Birds) Distributor & 121 Ledger Entries
  if (!(await hasMeta('feed_ledger_unit1_seeded_v1'))) {
    const u1Dists = liveFeedDistributors.filter((d) => d.id === 'dist-crystal-feed-unit1');
    for (const d of u1Dists) {
      const fid = flockIdFromInput(d.flockId, d.flockName);
      await pool.query(
        `INSERT INTO public."FeedDistributor" (id, name, "accountCode", "accountTitle", "contactPerson", phone, address, "flockId", "flockName", "openingBalance", notes, "createdAt", "updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),NOW())
         ON CONFLICT (id) DO NOTHING`,
        [
          d.id,
          d.name,
          d.accountCode || '',
          d.accountTitle || '',
          d.contactPerson || '',
          d.phone || '',
          d.address || '',
          fid,
          d.flockName || flockNameForId(fid),
          Number(d.openingBalance || 0),
          d.notes || '',
        ]
      );
    }

    const u1Rows = liveFeedLedgerEntries.filter(
      (row) => row.distributorId === 'dist-crystal-feed-unit1'
    );
    for (const row of u1Rows) {
      const fid = flockIdFromInput(row.flockId, row.flockName);
      await pool.query(
        `INSERT INTO public."FeedLedger" (
           "clientId", "srNo", "distributorId", "distributorName", "flockId", "flockName",
           date, "voucherNo", "vehicleNo", "entryType", "paymentBasis", description, "subParty",
           qty, rate, amount, discount, freight, addition, debit, credit, notes, "createdAt", "updatedAt"
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,NOW(),NOW())
         ON CONFLICT ("clientId") DO NOTHING`,
        [
          row.id,
          row.srNo ?? null,
          row.distributorId,
          row.distributorName,
          fid,
          row.flockName || flockNameForId(fid),
          row.date,
          row.voucherNo || '',
          row.vehicleNo || '',
          row.entryType,
          row.paymentBasis,
          row.description,
          row.subParty || '',
          Number(row.qty || 0),
          Number(row.rate || 0),
          Number(row.amount || 0),
          Number(row.discount || 0),
          Number(row.freight || 0),
          Number(row.addition || 0),
          Number(row.debit || 0),
          Number(row.credit || 0),
          row.notes || '',
        ]
      );
    }
    await alignSequence('FeedLedger');
    await setMeta('feed_ledger_unit1_seeded_v1');
  }

  // 4g-4. Unit 3 Initial Crystal Feed (MPS - Unit 3) Distributor & 20 Ledger Entries
  if (!(await hasMeta('feed_ledger_unit3_crystal_seeded_v1'))) {
    const u3Dists = liveFeedDistributors.filter((d) => d.id === 'dist-crystal-feed-unit3');
    for (const d of u3Dists) {
      const fid = flockIdFromInput(d.flockId, d.flockName);
      await pool.query(
        `INSERT INTO public."FeedDistributor" (id, name, "accountCode", "accountTitle", "contactPerson", phone, address, "flockId", "flockName", "openingBalance", notes, "createdAt", "updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),NOW())
         ON CONFLICT (id) DO NOTHING`,
        [
          d.id,
          d.name,
          d.accountCode || '',
          d.accountTitle || '',
          d.contactPerson || '',
          d.phone || '',
          d.address || '',
          fid,
          d.flockName || flockNameForId(fid),
          Number(d.openingBalance || 0),
          d.notes || '',
        ]
      );
    }

    const u3Rows = liveFeedLedgerEntries.filter(
      (row) => row.distributorId === 'dist-crystal-feed-unit3'
    );
    for (const row of u3Rows) {
      const fid = flockIdFromInput(row.flockId, row.flockName);
      await pool.query(
        `INSERT INTO public."FeedLedger" (
           "clientId", "srNo", "distributorId", "distributorName", "flockId", "flockName",
           date, "voucherNo", "vehicleNo", "entryType", "paymentBasis", description, "subParty",
           qty, rate, amount, discount, freight, addition, debit, credit, notes, "createdAt", "updatedAt"
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,NOW(),NOW())
         ON CONFLICT ("clientId") DO NOTHING`,
        [
          row.id,
          row.srNo ?? null,
          row.distributorId,
          row.distributorName,
          fid,
          row.flockName || flockNameForId(fid),
          row.date,
          row.voucherNo || '',
          row.vehicleNo || '',
          row.entryType,
          row.paymentBasis,
          row.description,
          row.subParty || '',
          Number(row.qty || 0),
          Number(row.rate || 0),
          Number(row.amount || 0),
          Number(row.discount || 0),
          Number(row.freight || 0),
          Number(row.addition || 0),
          Number(row.debit || 0),
          Number(row.credit || 0),
          row.notes || '',
        ]
      );
    }
    await alignSequence('FeedLedger');
    await setMeta('feed_ledger_unit3_crystal_seeded_v1');
  }

  // 5. Database Security Hardening: enable RLS on every public table & revoke direct Data API grants
  const unprotectedRes = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity`
  );
  const unprotectedCount = Number(unprotectedRes.rows[0]?.cnt ?? 0);
  if (unprotectedCount > 0 || !(await hasMeta('rls_hardened_v1'))) {
    await enforcePublicSchemaSecurity();
    await setMeta('rls_hardened_v1');
  }
}

export async function ensureDbInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = runInitialization().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

// ==========================================
// FLOCKS
// ==========================================
export async function fetchAllFlocks() {
  const res = await pool.query('SELECT * FROM public."Flock" ORDER BY id ASC');
  return res.rows.map((r: any) => {
    const defaultMort = r.id === 8 ? 5 : r.id === 9 ? 7 : r.id === 10 ? 3 : 0;
    const defaultAge = r.id === 8 ? 42 : r.id === 9 ? 36 : r.id === 10 ? 30 : 20;
    const defaultShed = r.id === 8 ? 'Shed 1' : r.id === 9 ? 'Shed 2' : r.id === 10 ? 'Shed 3' : `Shed ${r.id}`;
    return {
      id: r.id,
      farmId: r.farmId,
      flockName: r.flockName,
      breed: r.breed,
      shedNumber: r.shedNumber || defaultShed,
      totalBirds: Number(r.totalBirds ?? 0),
      originalTotalBirds: Number(r.originalTotalBirds ?? r.totalBirds ?? 0),
      cost: Number(r.cost || 0),
      isActive: r.isActive !== false,
      ageWeeks: Number(r.ageWeeks ?? defaultAge),
      ageInWeeks: Number(r.ageWeeks ?? defaultAge),
      mortality: r.mortality !== null && r.mortality !== undefined ? Number(r.mortality) : defaultMort,
      acquiredDate: r.acquiredDate ? new Date(r.acquiredDate).toISOString() : new Date().toISOString(),
      exitDate: r.exitDate ? new Date(r.exitDate).toISOString() : null,
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
      updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
      notes: r.notes || '',
      farm: { id: r.farmId || 9, name: 'GreenOva', code: 'GVF2025', location: 'Multan, Punjab' },
    };
  });
}

export async function upsertFlock(flock: any, explicitId?: number) {
  const id = explicitId ?? (Number(flock.id) > 0 ? Number(flock.id) : undefined);

  if (id) {
    const prevRes = await pool.query('SELECT * FROM public."Flock" WHERE id = $1 LIMIT 1', [id]);
    const prev = prevRes.rows[0] || {};
    const acquired =
      flock.acquiredDate ?? flock.startDate ?? prev.acquiredDate ?? new Date().toISOString();
    const totalBirds = Number(flock.totalBirds ?? flock.currentCount ?? prev.totalBirds ?? 0);
    const originalBirds = Number(
      flock.originalTotalBirds ?? flock.initialCount ?? prev.originalTotalBirds ?? totalBirds
    );
    const ageWeeks = Number(flock.ageWeeks ?? flock.ageInWeeks ?? prev.ageWeeks ?? 20);
    const isActive =
      flock.isActive !== undefined
        ? Boolean(flock.isActive)
        : flock.status
        ? flock.status === 'Active'
        : prev.isActive !== undefined
        ? prev.isActive
        : true;

    const res = await pool.query(
      `INSERT INTO public."Flock" (id, "farmId", mortality, notes, "isActive", "acquiredDate", breed, "flockName", "totalBirds", "originalTotalBirds", cost, "ageWeeks", "shedNumber", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW())
       ON CONFLICT (id) DO UPDATE SET
         "farmId" = COALESCE(NULLIF($2, 0), public."Flock"."farmId"),
         mortality = $3,
         notes = $4,
         "isActive" = $5,
         "acquiredDate" = $6,
         breed = $7,
         "flockName" = $8,
         "totalBirds" = $9,
         "originalTotalBirds" = $10,
         cost = $11,
         "ageWeeks" = $12,
         "shedNumber" = COALESCE($13, public."Flock"."shedNumber"),
         "updatedAt" = NOW()
       RETURNING *`,
      [
        id,
        Number(flock.farmId ?? prev.farmId ?? 9),
        Number(flock.mortality ?? prev.mortality ?? 0),
        flock.notes ?? prev.notes ?? '',
        isActive,
        new Date(acquired).toISOString(),
        flock.breed ?? prev.breed ?? 'LSL',
        flock.flockName ?? flock.name ?? prev.flockName ?? `Unit ${id}`,
        totalBirds,
        originalBirds,
        Number(flock.cost ?? prev.cost ?? 7500000),
        ageWeeks,
        flock.shedNumber ?? prev.shedNumber ?? null,
      ]
    );
    await alignSequence('Flock');
    return res.rows[0];
  } else {
    const acquired = flock.acquiredDate || flock.startDate || new Date().toISOString();
    const totalBirds = Number(flock.totalBirds ?? flock.currentCount ?? 0);
    const originalBirds = Number(flock.originalTotalBirds ?? flock.initialCount ?? totalBirds);
    const ageWeeks = Number(flock.ageWeeks ?? flock.ageInWeeks ?? 20);
    const isActive =
      flock.isActive !== undefined ? Boolean(flock.isActive) : flock.status ? flock.status === 'Active' : true;
    const res = await pool.query(
      `INSERT INTO public."Flock" ("farmId", mortality, notes, "isActive", "acquiredDate", breed, "flockName", "totalBirds", "originalTotalBirds", cost, "ageWeeks", "shedNumber", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())
       RETURNING *`,
      [
        Number(flock.farmId || 9),
        Number(flock.mortality || 0),
        flock.notes || '',
        isActive,
        new Date(acquired).toISOString(),
        flock.breed || 'LSL',
        flock.flockName || flock.name || 'New Unit',
        totalBirds,
        originalBirds,
        Number(flock.cost || 7500000),
        ageWeeks,
        flock.shedNumber || null,
      ]
    );
    return res.rows[0];
  }
}

export async function deleteFlock(id: number) {
  await pool.query('DELETE FROM public."Flock" WHERE id = $1', [id]);
}

// ==========================================
// FARMS
// ==========================================
export async function fetchAllFarms() {
  const res = await pool.query('SELECT * FROM public."Farm" ORDER BY id DESC');
  return res.rows.map((r: any) => ({
    id: r.id,
    name: r.name,
    code: r.code,
    location: r.location || 'Multan, Punjab',
    description: r.description || '',
    capacity: Number(r.capacity ?? 50000),
    currentBirds: Number(r.currentBirds ?? 0),
    shedsCount: Number(r.shedsCount ?? 1),
    manager: r.manager || 'Farm Supervisor',
    temperature: Number(r.temperature ?? 25),
    humidity: Number(r.humidity ?? 56),
    active: r.active !== false,
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
  }));
}

export async function upsertFarm(farm: any, explicitId?: number) {
  const id = explicitId ?? (Number(farm.id) > 0 ? Number(farm.id) : undefined);
  if (id) {
    const prevRes = await pool.query('SELECT * FROM public."Farm" WHERE id = $1 LIMIT 1', [id]);
    const prev = prevRes.rows[0] || {};
    const merged = { ...prev, ...farm };
    const res = await pool.query(
      `INSERT INTO public."Farm" (id, name, code, location, description, active, capacity, "currentBirds", "shedsCount", manager, temperature, humidity, "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW(),NOW())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         code = EXCLUDED.code,
         location = EXCLUDED.location,
         description = EXCLUDED.description,
         active = EXCLUDED.active,
         capacity = EXCLUDED.capacity,
         "currentBirds" = EXCLUDED."currentBirds",
         "shedsCount" = EXCLUDED."shedsCount",
         manager = EXCLUDED.manager,
         temperature = EXCLUDED.temperature,
         humidity = EXCLUDED.humidity,
         "updatedAt" = NOW()
       RETURNING *`,
      [
        id,
        merged.name || 'GreenOva Farm',
        merged.code || `GVF-${id}`,
        merged.location || 'Punjab, Pakistan',
        merged.description || '',
        merged.active !== false,
        Number(merged.capacity ?? 50000),
        Number(merged.currentBirds ?? 0),
        Number(merged.shedsCount ?? 1),
        merged.manager || 'Farm Supervisor',
        Number(merged.temperature ?? 25),
        Number(merged.humidity ?? 56),
      ]
    );
    await alignSequence('Farm');
    return res.rows[0];
  } else {
    const code = farm.code || `GVF-${Date.now().toString().slice(-4)}`;
    const res = await pool.query(
      `INSERT INTO public."Farm" (name, code, location, description, active, capacity, "currentBirds", "shedsCount", manager, temperature, humidity, "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),NOW())
       RETURNING *`,
      [
        farm.name || 'New Farm Facility',
        code,
        farm.location || 'Punjab, Pakistan',
        farm.description || '',
        farm.active !== false,
        Number(farm.capacity ?? 50000),
        Number(farm.currentBirds ?? 0),
        Number(farm.shedsCount ?? 1),
        farm.manager || 'Farm Supervisor',
        Number(farm.temperature ?? 25),
        Number(farm.humidity ?? 56),
      ]
    );
    return res.rows[0];
  }
}

export async function deleteFarm(id: number) {
  await pool.query('DELETE FROM public."Farm" WHERE id = $1', [id]);
}

// ==========================================
// EGG PRODUCTION
// ==========================================
export async function fetchAllEggProductions() {
  const res = await pool.query('SELECT * FROM public."EggProduction" ORDER BY date DESC, id DESC');
  return res.rows.map((r: any) => {
    const fid = Number(r.flockId) || 8;
    const totalEggs = Number(r.totalEggs || 0);
    const brokenEggs = Number(r.brokenEggs || 0);
    const trays = r.trays !== null && r.trays !== undefined ? Number(r.trays) : Math.floor(totalEggs / 30);
    const cartons = r.cartons !== null && r.cartons !== undefined ? Number(r.cartons) : Math.floor(totalEggs / 360);
    const birds = Number(r.birds || (fid === 8 ? 24786 : fid === 9 ? 31739 : 25189));
    return {
      id: r.id,
      clientId: r.clientId || undefined,
      date: r.date ? new Date(r.date).toISOString() : new Date().toISOString(),
      totalEggs,
      brokenEggs,
      damagedEggs: brokenEggs,
      cleanTrays: trays,
      trays,
      cartons,
      looseEggs: r.eggs !== null && r.eggs !== undefined ? Number(r.eggs) : totalEggs % 30,
      morningEggs: r.morningEggs !== null && r.morningEggs !== undefined ? Number(r.morningEggs) : Math.round(totalEggs * 0.55),
      eveningEggs: r.eveningEggs !== null && r.eveningEggs !== undefined ? Number(r.eveningEggs) : Math.max(0, totalEggs - Math.round(totalEggs * 0.55)),
      averageWeight: Number(r.averageWeight || 60),
      avgWeightGrams: Number(r.averageWeight || 60),
      flockId: fid,
      grade: r.grade || 'standard',
      eggGrade: r.grade || 'standard',
      birds,
      notes: r.notes || '',
      flock: { id: fid, flockName: flockNameForId(fid) },
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
      updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
    };
  });
}

export async function upsertEggProduction(
  prod: any,
  explicitId?: number | string,
  options?: { createOnly?: boolean }
) {
  const validGrades = new Set(['started', 'medium', 'standard', 'jumbo']);
  const clientId =
    prod.clientId ||
    (explicitId !== undefined && safePgInt(explicitId) === 0 ? String(explicitId) : null) ||
    (prod.id !== undefined && safePgInt(prod.id) === 0 ? String(prod.id) : null);

  let targetId = explicitId !== undefined ? safePgInt(explicitId) : safePgInt(prod.trackingId ?? prod.id);
  let prev: any = {};
  if (!targetId && clientId) {
    const found = await pool.query('SELECT * FROM public."EggProduction" WHERE "clientId" = $1 LIMIT 1', [clientId]);
    if (found.rows[0]) {
      prev = found.rows[0];
      if (options?.createOnly) {
        const reqFid = flockIdFromInput(prod.flockId, prod.flockName);
        const reqTotal = Number(prod.totalEggs ?? 0);
        const reqBroken = Number(prod.brokenEggs ?? prod.damagedEggs ?? 0);
        if (
          Number(prev.flockId) === reqFid &&
          Number(prev.totalEggs) === reqTotal &&
          Number(prev.brokenEggs) === reqBroken
        ) {
          return { ...prev, __deduplicated: true };
        }
        throw new CreateOnlyConflictError(
          'Forbidden: Only Super Administrators can modify existing egg production records.'
        );
      }
      targetId = prev.id;
    }
  } else if (targetId > 0) {
    const prevRes = await pool.query('SELECT * FROM public."EggProduction" WHERE id = $1 LIMIT 1', [targetId]);
    if (prevRes.rows[0]) {
      if (options?.createOnly) {
        throw new CreateOnlyConflictError(
          'Forbidden: Only Super Administrators can modify existing egg production records.'
        );
      }
      prev = prevRes.rows[0];
    }
  }

  const merged = { ...prev, ...prod };
  let rawGrade = String(merged.grade || merged.eggGrade || 'standard').toLowerCase().trim();
  if (rawGrade === 'starter') rawGrade = 'started';
  const grade = validGrades.has(rawGrade) ? rawGrade : 'standard';
  const fid = flockIdFromInput(merged.flockId, merged.flockName);
  const totalEggs = Number(
    prod.totalEggs !== undefined || prod.cartons !== undefined || prod.trays !== undefined || prod.cleanTrays !== undefined || prod.eggs !== undefined || prod.looseEggs !== undefined
      ? (prod.totalEggs ?? (Number(prod.cartons ?? prev.cartons ?? 0) * 360 + Number(prod.trays ?? prod.cleanTrays ?? prev.trays ?? 0) * 30 + Number(prod.eggs ?? prod.looseEggs ?? prev.eggs ?? 0)))
      : (prev.totalEggs ?? 0)
  );
  const brokenEggs = Number(prod.brokenEggs ?? prod.damagedEggs ?? prev.brokenEggs ?? 0);
  const avgWeight = Math.round(Number(prod.averageWeight ?? prod.avgWeightGrams ?? prev.averageWeight ?? 60));
  const dateIso = merged.date ? new Date(merged.date).toISOString() : new Date().toISOString();
  const cartons = prod.cartons !== undefined ? Number(prod.cartons) : prev.cartons !== undefined && prod.totalEggs === undefined ? Number(prev.cartons) : Math.floor(totalEggs / 360);
  const trays = prod.trays !== undefined ? Number(prod.trays) : prod.cleanTrays !== undefined ? Number(prod.cleanTrays) : prev.trays !== undefined && prod.totalEggs === undefined ? Number(prev.trays) : Math.floor((totalEggs % 360) / 30);
  const looseEggs = prod.eggs !== undefined ? Number(prod.eggs) : prod.looseEggs !== undefined ? Number(prod.looseEggs) : prev.eggs !== undefined && prod.totalEggs === undefined ? Number(prev.eggs) : totalEggs % 30;
  const morningEggs = prod.morningEggs !== undefined ? Number(prod.morningEggs) : prev.morningEggs !== undefined && prod.totalEggs === undefined ? Number(prev.morningEggs) : Math.round(totalEggs * 0.55);
  const eveningEggs = prod.eveningEggs !== undefined ? Number(prod.eveningEggs) : prev.eveningEggs !== undefined && prod.totalEggs === undefined ? Number(prev.eveningEggs) : Math.max(0, totalEggs - morningEggs);

  if (targetId > 0) {
    const res = await pool.query(
      `INSERT INTO public."EggProduction" (id, "clientId", date, "totalEggs", notes, "averageWeight", "brokenEggs", "flockId", grade, birds, cartons, trays, eggs, "morningEggs", "eveningEggs", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::"EGG_GRADE",$10,$11,$12,$13,$14,$15,NOW(),NOW())
       ON CONFLICT (id) DO UPDATE SET
         date = EXCLUDED.date,
         "totalEggs" = EXCLUDED."totalEggs",
         "brokenEggs" = EXCLUDED."brokenEggs",
         "averageWeight" = EXCLUDED."averageWeight",
         "flockId" = EXCLUDED."flockId",
         grade = EXCLUDED.grade,
         birds = COALESCE(EXCLUDED.birds, public."EggProduction".birds),
         notes = EXCLUDED.notes,
         cartons = EXCLUDED.cartons,
         trays = EXCLUDED.trays,
         eggs = EXCLUDED.eggs,
         "morningEggs" = EXCLUDED."morningEggs",
         "eveningEggs" = EXCLUDED."eveningEggs",
         "clientId" = COALESCE(EXCLUDED."clientId", public."EggProduction"."clientId"),
         "updatedAt" = NOW()
       RETURNING *`,
      [targetId, clientId || prev.clientId || null, dateIso, totalEggs, merged.notes || '', avgWeight, brokenEggs, fid, grade, merged.birds ? Number(merged.birds) : null, cartons, trays, looseEggs, morningEggs, eveningEggs]
    );
    await alignSequence('EggProduction');
    return res.rows[0];
  } else {
    const res = await pool.query(
      `INSERT INTO public."EggProduction" ("clientId", date, "totalEggs", notes, "averageWeight", "brokenEggs", "flockId", grade, birds, cartons, trays, eggs, "morningEggs", "eveningEggs", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::"EGG_GRADE",$9,$10,$11,$12,$13,$14,NOW(),NOW())
       RETURNING *`,
      [clientId, dateIso, totalEggs, prod.notes || '', avgWeight, brokenEggs, fid, grade, prod.birds ? Number(prod.birds) : null, cartons, trays, looseEggs, morningEggs, eveningEggs]
    );
    return res.rows[0];
  }
}

export async function deleteEggProduction(idOrClient: number | string) {
  const num = safePgInt(idOrClient);
  if (num > 0) {
    await pool.query('DELETE FROM public."EggProduction" WHERE id = $1 OR "clientId" = $2', [num, String(idOrClient)]);
  } else {
    await pool.query('DELETE FROM public."EggProduction" WHERE "clientId" = $1', [String(idOrClient)]);
  }
}

// ==========================================
// EXPENSES
// ==========================================
const VALID_EXPENSE_HEADS = new Set([
  'CHICKEN', 'FEED', 'RENT', 'UTILITIES', 'PACKING_MATERIAL', 'TP',
  'SALARIES_PAYMENTS', 'MESS', 'POWER_ELECTRIC', 'POL', 'MEDICINE', 'VACCINE',
  'REPAIR_MAINTENANCE', 'TRAVELLING_LOGISTICS', 'OFFICE_EXPENSES', 'MEETING_REFRESHMENT',
  'FURNITURE_FIXTURE', 'COMPUTER_DEVICES', 'PROFESSIONAL_FEE', 'MISCELLANEOUS',
  'SHAREHOLDERS_DIVIDEND', 'OTHER', 'EQUIPMENT',
]);

function normalizeExpenseHead(raw?: string): string {
  const clean = String(raw || 'OTHER').toUpperCase().trim().replace(/\s+/g, '_');
  if (VALID_EXPENSE_HEADS.has(clean)) return clean;
  return 'OTHER';
}

export class StockLinkedExpenseError extends Error {
  statusCode = 403;
  code = 'STOCK_LINKED_EXPENSE';
  constructor(message: string) {
    super(message);
    this.name = 'StockLinkedExpenseError';
  }
}

export class CreateOnlyConflictError extends Error {
  statusCode = 403;
  code = 'FORBIDDEN';
  constructor(message: string) {
    super(message);
    this.name = 'CreateOnlyConflictError';
  }
}

function stockExpenseSignature(
  head?: string,
  flockId?: number | string,
  dateVal?: any,
  amountVal?: number | string,
  challanNo?: string
): string {
  const cleanHead = String(head || 'OTHER').toUpperCase().trim();
  const fid = Number(flockId) || 8;
  let dateKey = '';
  if (dateVal) {
    const d = dateVal instanceof Date ? dateVal : new Date(dateVal);
    if (!isNaN(d.getTime())) {
      dateKey = d.toISOString().slice(0, 10);
    } else {
      dateKey = String(dateVal).slice(0, 10);
    }
  }
  const amtKey = Math.round((Number(amountVal) || 0) * 100);
  const challanKey = String(challanNo || '').trim() || '0';
  return `${cleanHead}|${fid}|${dateKey}|${amtKey}|${challanKey}`;
}

function formatExpenseRow(r: any, linkedStock?: any) {
  const fid = Number(r.flockId) || 8;
  const dIso = r.expense_date ? new Date(r.expense_date).toISOString() : new Date().toISOString();
  const isStockLinked = Boolean(linkedStock || String(r.clientId || '').startsWith('exp-stk-'));
  return {
    id: r.id,
    clientId: r.clientId || undefined,
    expenseDate: dIso,
    date: dIso,
    expenseCost: Number(r.expense_cost || 0),
    amount: Number(r.expense_cost || 0),
    head: r.head,
    category: r.head,
    notes: r.notes || '',
    description: r.notes || r.head,
    attachment: r.attachment || null,
    challanNo: r.challanNo || '0',
    flockId: fid,
    flock: { id: fid, flockName: flockNameForId(fid) },
    isStockLinked,
    linkedStockId: linkedStock?.id ?? undefined,
    linkedStockHead: linkedStock?.head ?? undefined,
    linkedStockType: linkedStock?.Type ?? linkedStock?.type ?? undefined,
    linkedStockQuantity: linkedStock?.quantity !== undefined ? Number(linkedStock.quantity) : undefined,
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : dIso,
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : dIso,
  };
}

async function findLinkedStockForExpenseRow(exp: any) {
  if (!exp) return null;

  const direct = await pool.query(
    'SELECT id, head::text AS head, "Type", quantity FROM public."Stock" WHERE "expenseId" = $1 LIMIT 1',
    [exp.id]
  );
  if (direct.rows[0]) {
    return direct.rows[0];
  }

  const sigMatch = await pool.query(
    `SELECT id, head::text AS head, "Type", quantity
     FROM public."Stock"
     WHERE ("expenseId" IS NULL OR "expenseId" = 0)
       AND head::text = $1
       AND "flockId" = $2
       AND date::date = $3::date
       AND ROUND("amountPaid"::numeric, 2) = ROUND($4::numeric, 2)
       AND COALESCE(NULLIF(TRIM("challanNo"), ''), '0') = $5
     ORDER BY id DESC
     LIMIT 1`,
    [
      String(exp.head || 'OTHER'),
      Number(exp.flockId) || 8,
      exp.expense_date,
      Number(exp.expense_cost || 0),
      String(exp.challanNo || '').trim() || '0',
    ]
  );
  if (sigMatch.rows[0]) {
    return sigMatch.rows[0];
  }

  if (String(exp.clientId || '').startsWith('exp-stk-')) {
    return { id: exp.clientId, head: exp.head };
  }

  return null;
}

async function findLinkedStockForExpense(idOrClient: number | string) {
  const num = safePgInt(idOrClient);
  const expRes =
    num > 0
      ? await pool.query('SELECT * FROM public."Expense" WHERE id = $1 OR "clientId" = $2 LIMIT 1', [
          num,
          String(idOrClient),
        ])
      : await pool.query('SELECT * FROM public."Expense" WHERE "clientId" = $1 LIMIT 1', [
          String(idOrClient),
        ]);
  const exp = expRes.rows[0];
  if (!exp) return { expense: null, stock: null };
  const stock = await findLinkedStockForExpenseRow(exp);
  return { expense: exp, stock };
}

export async function fetchAllExpenses() {
  const [expRes, stkRes] = await Promise.all([
    pool.query('SELECT * FROM public."Expense" ORDER BY expense_date DESC, id DESC'),
    pool.query(
      'SELECT id, "expenseId", head::text AS head, "Type", quantity, "flockId", date, "amountPaid", "challanNo" FROM public."Stock" ORDER BY id DESC'
    ),
  ]);

  const stockByExpenseId = new Map<number, any>();
  const stockBySig = new Map<string, any>();

  for (const s of stkRes.rows) {
    const eid = Number(s.expenseId || 0);
    if (eid > 0 && !stockByExpenseId.has(eid)) {
      stockByExpenseId.set(eid, s);
    }
    const sig = stockExpenseSignature(s.head, s.flockId, s.date, s.amountPaid, s.challanNo);
    if (!stockBySig.has(sig)) {
      stockBySig.set(sig, s);
    }
  }

  return expRes.rows.map((r: any) => {
    let linkedStock = stockByExpenseId.get(Number(r.id));
    if (!linkedStock) {
      const sig = stockExpenseSignature(r.head, r.flockId, r.expense_date, r.expense_cost, r.challanNo);
      linkedStock = stockBySig.get(sig);
    }
    return formatExpenseRow(r, linkedStock);
  });
}

export async function upsertExpense(
  exp: any,
  explicitId?: number | string,
  options?: { createOnly?: boolean }
) {
  const clientId =
    exp.clientId ||
    (explicitId !== undefined && safePgInt(explicitId) === 0 ? String(explicitId) : null) ||
    (exp.id !== undefined && safePgInt(exp.id) === 0 ? String(exp.id) : null);

  let targetId = explicitId !== undefined ? safePgInt(explicitId) : safePgInt(exp.trackingId ?? exp.id);

  let prev: any = null;
  if (targetId > 0) {
    const found = await pool.query('SELECT * FROM public."Expense" WHERE id = $1 LIMIT 1', [targetId]);
    if (found.rows[0]) prev = found.rows[0];
  } else if (clientId || explicitId) {
    const key = String(clientId || explicitId);
    const found = await pool.query('SELECT * FROM public."Expense" WHERE "clientId" = $1 LIMIT 1', [key]);
    if (found.rows[0]) {
      prev = found.rows[0];
      targetId = prev.id;
    }
  }

  if (prev) {
    if (options?.createOnly) {
      const reqHead = normalizeExpenseHead(exp.head || exp.expenseHead || exp.category || prev.head);
      const reqFid = flockIdFromInput(exp.flockId ?? prev.flockId, exp.flockName);
      const reqCost = Number(exp.expenseCost ?? exp.amount ?? exp.cost ?? prev.expense_cost ?? 0);
      if (
        !explicitId &&
        clientId &&
        String(prev.head) === reqHead &&
        Number(prev.flockId) === reqFid &&
        Math.abs(Number(prev.expense_cost || 0) - reqCost) < 0.01
      ) {
        return { ...prev, __deduplicated: true };
      }
      throw new CreateOnlyConflictError(
        'Forbidden: Only Super Administrators can modify existing expense records.'
      );
    }
    const linkedStock = await findLinkedStockForExpenseRow(prev);
    if (linkedStock) {
      throw new StockLinkedExpenseError(
        "It's a stock record — you can't edit it in Expenses. You need to go to Stocks to edit it."
      );
    }
  }
  const prevData = prev || {};

  const head = normalizeExpenseHead(exp.head || exp.expenseHead || exp.category || prevData.head);
  const fid = flockIdFromInput(exp.flockId ?? prevData.flockId, exp.flockName);
  const cost = Number(exp.expenseCost ?? exp.amount ?? exp.cost ?? prevData.expense_cost ?? 0);
  const rawDate = exp.expenseDate ?? exp.date ?? prevData.expense_date;
  const dateIso = rawDate ? new Date(rawDate).toISOString() : new Date().toISOString();
  const notes = exp.notes ?? exp.description ?? prevData.notes ?? '';
  const challanNo = String(exp.challanNo ?? exp.referenceNo ?? prevData.challanNo ?? '0');

  if (targetId > 0) {
    const res = await pool.query(
      `INSERT INTO public."Expense" (id, expense_date, expense_cost, head, notes, attachment, "challanNo", "flockId", "clientId", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4::"ExpenseHead",$5,$6,$7,$8,$9,NOW(),NOW())
       ON CONFLICT (id) DO UPDATE SET
         expense_date = EXCLUDED.expense_date,
         expense_cost = EXCLUDED.expense_cost,
         head = EXCLUDED.head,
         notes = EXCLUDED.notes,
         attachment = COALESCE(EXCLUDED.attachment, public."Expense".attachment),
         "challanNo" = EXCLUDED."challanNo",
         "flockId" = EXCLUDED."flockId",
         "clientId" = COALESCE(EXCLUDED."clientId", public."Expense"."clientId"),
         "updatedAt" = NOW()
       RETURNING *`,
      [targetId, dateIso, cost, head, notes, exp.attachment || null, challanNo, fid, clientId || prevData.clientId || null]
    );
    await alignSequence('Expense');
    return res.rows[0];
  } else {
    const res = await pool.query(
      `INSERT INTO public."Expense" (expense_date, expense_cost, head, notes, attachment, "challanNo", "flockId", "clientId", "createdAt", "updatedAt")
       VALUES ($1,$2,$3::"ExpenseHead",$4,$5,$6,$7,$8,NOW(),NOW())
       RETURNING *`,
      [dateIso, cost, head, notes, exp.attachment || null, challanNo, fid, clientId]
    );
    return res.rows[0];
  }
}

export async function deleteExpense(idOrClient: number | string) {
  const { stock } = await findLinkedStockForExpense(idOrClient);
  if (stock) {
    throw new StockLinkedExpenseError(
      "It's a stock record — you can't delete it in Expenses. You need to go to Stocks to manage or delete it."
    );
  }
  const num = safePgInt(idOrClient);
  if (num > 0) {
    await pool.query('DELETE FROM public."Expense" WHERE id = $1 OR "clientId" = $2', [num, String(idOrClient)]);
  } else {
    await pool.query('DELETE FROM public."Expense" WHERE "clientId" = $1', [String(idOrClient)]);
  }
}

// ==========================================
// SALES
// ==========================================
function normalizeSaleHeadForDb(raw?: string): string {
  const s = String(raw || 'EGG').trim();
  if (s === 'Feed BAGS' || s === 'Feed_BAG' || s === 'Feed_BAGS') return 'Feed_BAGS';
  if (s === 'Cull Birds' || s === 'Chicken') return 'Chicken';
  if (s === 'Manure') return 'Manure';
  if (s === 'EGG' || s === 'Eggs') return 'EGG';
  if (s === 'OTHER') return 'OTHER';
  return 'EGG';
}

function normalizeSaleHeadForUi(dbHead?: string): string {
  if (dbHead === 'Feed_BAGS') return 'Feed BAGS';
  return dbHead || 'EGG';
}

export async function fetchAllSales() {
  const res = await pool.query('SELECT * FROM public."Sale" ORDER BY "saleDate" DESC, id DESC');
  return res.rows.map((r: any) => {
    const fid = Number(r.flockId) || 8;
    const dIso = r.saleDate ? new Date(r.saleDate).toISOString() : new Date().toISOString();
    const qty = Number(r.itemsSold || 0);
    const totalAmount = Number(r.totalAmount || 0);
    const uiHead = normalizeSaleHeadForUi(r.head);
    const isGift = Boolean(r.isGift) || (uiHead === 'EGG' && totalAmount === 0 && qty > 0);
    const isLooseSale = !isGift && Boolean(r.isLooseSale);
    const rate = isGift
      ? 0
      : r.rate !== null && r.rate !== undefined
      ? Number(r.rate)
      : qty > 0
      ? Number((totalAmount / qty).toFixed(2))
      : 0;
    return {
      id: r.id,
      clientId: r.clientId || undefined,
      saleDate: dIso,
      date: dIso,
      flockId: fid,
      flock: { id: fid, flockName: flockNameForId(fid) },
      itemsSold: qty,
      quantity: qty,
      unitPrice: rate,
      rate,
      isGift,
      isLooseSale,
      attachment: r.attachment || null,
      head: uiHead,
      category: uiHead,
      totalAmount,
      amount: totalAmount,
      notes: r.notes || '',
      description:
        r.notes ||
        (isGift
          ? `Gift Eggs — ${r.partyName || 'Recipient'}`
          : isLooseSale
          ? `Loose Eggs Sale — ${r.partyName || 'Buyer'}`
          : `${uiHead} Sale`),
      grade: r.grade || 'standard',
      averageWeight: Number(r.averageWeight || 60),
      cashPayment: isGift ? 0 : Number(r.cashPayment || 0),
      onlinePayment: isGift ? 0 : Number(r.onlinePayment || 0),
      partyName: r.partyName || (isGift ? 'Gift Recipient' : 'Market'),
      vehicleNumber: r.vehicleNumber || (isGift ? 'Gift / F.O.C' : 'Direct'),
      weight: r.weight,
      challanNo: r.challanNo || (isGift ? 'GIFT' : '0'),
      bankId: isGift ? undefined : r.bankId || undefined,
      bankName: isGift ? undefined : r.bankName || undefined,
      paymentMethod: isGift ? 'Gift' : r.paymentMethod || undefined,
      cartons: r.cartons ?? undefined,
      trays: r.trays ?? undefined,
      looseEggs: r.looseEggs ?? undefined,
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : dIso,
      updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : dIso,
    };
  });
}

export async function fetchLooseEggSaleQuantities() {
  const res = await pool.query(
    `SELECT id, "clientId", "saleDate", "flockId", "itemsSold", head, "isLooseSale", "isGift"
     FROM public."Sale"
     WHERE "isLooseSale" = true AND COALESCE("isGift", false) = false
     ORDER BY "saleDate" DESC, id DESC`
  );
  return res.rows.map((r: any) => {
    const fid = Number(r.flockId) || 8;
    const dStr = r.saleDate ? new Date(r.saleDate).toISOString().split('T')[0] : '';
    const qty = Number(r.itemsSold || 0);
    return {
      id: r.clientId || `sale-${r.id}`,
      date: dStr,
      saleDate: dStr,
      flockId: fid,
      flockName: flockNameForId(fid),
      head: normalizeSaleHeadForUi(r.head),
      itemsSold: qty,
      quantity: qty,
      isLooseSale: true,
      isGift: false,
      type: 'Income',
    };
  });
}

export async function upsertSale(
  sale: any,
  explicitId?: number | string,
  options?: { createOnly?: boolean }
) {
  const clientId =
    sale.clientId ||
    (explicitId !== undefined && safePgInt(explicitId) === 0 ? String(explicitId) : null) ||
    (sale.id !== undefined && safePgInt(sale.id) === 0 ? String(sale.id) : null);

  let targetId = explicitId !== undefined ? safePgInt(explicitId) : safePgInt(sale.trackingId ?? sale.id);

  let prev: any = {};
  if (!targetId && (clientId || explicitId)) {
    const key = String(clientId || explicitId);
    const found = await pool.query('SELECT * FROM public."Sale" WHERE "clientId" = $1 LIMIT 1', [key]);
    if (found.rows[0]) {
      const existing = found.rows[0];
      if (options?.createOnly) {
        const reqFid = flockIdFromInput(sale.flockId ?? existing.flockId, sale.flockName);
        const reqItems = Math.round(Number(sale.itemsSold ?? sale.quantity ?? existing.itemsSold ?? 0));
        const reqAmt = Number(sale.totalAmount ?? sale.amount ?? existing.totalAmount ?? 0);
        if (
          !explicitId &&
          clientId &&
          Number(existing.flockId) === reqFid &&
          Math.round(Number(existing.itemsSold || 0)) === reqItems &&
          Math.abs(Number(existing.totalAmount || 0) - reqAmt) < 0.01
        ) {
          return { ...existing, __deduplicated: true };
        }
        throw new CreateOnlyConflictError(
          'Forbidden: Only Super Administrators can modify existing sale records.'
        );
      }
      prev = existing;
      targetId = prev.id;
    }
  } else if (targetId > 0) {
    const found = await pool.query('SELECT * FROM public."Sale" WHERE id = $1 LIMIT 1', [targetId]);
    if (found.rows[0]) {
      if (options?.createOnly) {
        throw new CreateOnlyConflictError(
          'Forbidden: Only Super Administrators can modify existing sale records.'
        );
      }
      prev = found.rows[0];
    }
  }

  const rawHead = normalizeSaleHeadForDb(sale.head || sale.saleHead || sale.category || prev.head);
  const fid = flockIdFromInput(sale.flockId ?? prev.flockId, sale.flockName);
  const itemsSold = Math.round(Number(sale.itemsSold ?? sale.quantity ?? prev.itemsSold ?? 0));
  const rawTotalAmount = Number(sale.totalAmount ?? sale.amount ?? prev.totalAmount ?? 0);
  const isGift =
    sale.isGift !== undefined
      ? Boolean(sale.isGift)
      : prev.isGift !== undefined && sale.totalAmount === undefined && sale.amount === undefined
      ? Boolean(prev.isGift)
      : String(sale.paymentMethod || '').toLowerCase() === 'gift' ||
        (rawHead === 'EGG' && rawTotalAmount === 0 && itemsSold > 0);
  const isLooseSale =
    !isGift &&
    (sale.isLooseSale !== undefined
      ? Boolean(sale.isLooseSale)
      : prev.isLooseSale !== undefined
      ? Boolean(prev.isLooseSale)
      : false);

  const head = isGift || isLooseSale ? 'EGG' : rawHead;
  const totalAmount = isGift ? 0 : rawTotalAmount;
  const rate = isGift
    ? 0
    : sale.rate !== undefined
    ? Number(sale.rate)
    : sale.unitPrice !== undefined
    ? Number(sale.unitPrice)
    : prev.rate !== undefined && prev.rate !== null
    ? Number(prev.rate)
    : itemsSold > 0
    ? Number((totalAmount / itemsSold).toFixed(2))
    : 0;
  const cashPayment = isGift ? 0 : Math.round(Number(sale.cashPayment ?? prev.cashPayment ?? 0));
  const onlinePayment = isGift
    ? 0
    : Math.round(
        Number(
          sale.onlinePayment ??
            (sale.totalAmount !== undefined || sale.amount !== undefined || sale.cashPayment !== undefined
              ? totalAmount - cashPayment
              : prev.onlinePayment ?? totalAmount - cashPayment)
        )
      );
  const rawDate = sale.saleDate ?? sale.date ?? prev.saleDate;
  const dateIso = rawDate ? new Date(rawDate).toISOString() : new Date().toISOString();
  const notes = sale.notes ?? sale.description ?? prev.notes ?? '';
  const partyName = sale.partyName ?? prev.partyName ?? (isGift ? 'Gift Recipient' : 'Market');
  const vehicleNumber = sale.vehicleNumber ?? prev.vehicleNumber ?? (isGift ? 'Gift / F.O.C' : 'Direct');
  const challanNo = isGift
    ? String(sale.challanNo ?? sale.referenceNo ?? prev.challanNo ?? 'GIFT')
    : String(sale.challanNo ?? sale.referenceNo ?? prev.challanNo ?? '0');
  const bankId = isGift ? null : sale.bankId ?? prev.bankId ?? null;
  const bankName = isGift ? null : sale.bankName ?? prev.bankName ?? null;
  const paymentMethod = isGift ? 'Gift' : sale.paymentMethod ?? prev.paymentMethod ?? null;

  if (targetId > 0) {
    const res = await pool.query(
      `INSERT INTO public."Sale" (id, "saleDate", "flockId", "itemsSold", attachment, head, "totalAmount", notes, "cashPayment", "onlinePayment", "partyName", "vehicleNumber", "challanNo", "clientId", rate, "bankId", "bankName", "paymentMethod", cartons, trays, "looseEggs", "isGift", "isLooseSale", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6::"Sale_Head",$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,NOW(),NOW())
       ON CONFLICT (id) DO UPDATE SET
         "saleDate" = EXCLUDED."saleDate",
         "flockId" = EXCLUDED."flockId",
         "itemsSold" = EXCLUDED."itemsSold",
         attachment = COALESCE(EXCLUDED.attachment, public."Sale".attachment),
         head = EXCLUDED.head,
         "totalAmount" = EXCLUDED."totalAmount",
         notes = EXCLUDED.notes,
         "cashPayment" = EXCLUDED."cashPayment",
         "onlinePayment" = EXCLUDED."onlinePayment",
         "partyName" = EXCLUDED."partyName",
         "vehicleNumber" = EXCLUDED."vehicleNumber",
         "challanNo" = EXCLUDED."challanNo",
         "clientId" = COALESCE(EXCLUDED."clientId", public."Sale"."clientId"),
         rate = EXCLUDED.rate,
         "bankId" = EXCLUDED."bankId",
         "bankName" = EXCLUDED."bankName",
         "paymentMethod" = EXCLUDED."paymentMethod",
         cartons = EXCLUDED.cartons,
         trays = EXCLUDED.trays,
         "looseEggs" = EXCLUDED."looseEggs",
         "isGift" = EXCLUDED."isGift",
         "isLooseSale" = EXCLUDED."isLooseSale",
         "updatedAt" = NOW()
       RETURNING *`,
      [
        targetId, dateIso, fid, itemsSold, sale.attachment || null, head, totalAmount, notes,
        cashPayment, onlinePayment, partyName, vehicleNumber, challanNo, clientId || prev.clientId || null,
        rate, bankId, bankName, paymentMethod,
        sale.cartons ?? prev.cartons ?? null, sale.trays ?? prev.trays ?? null, sale.looseEggs ?? prev.looseEggs ?? null,
        isGift, isLooseSale,
      ]
    );
    await alignSequence('Sale');
    return res.rows[0];
  } else {
    const res = await pool.query(
      `INSERT INTO public."Sale" ("saleDate", "flockId", "itemsSold", attachment, head, "totalAmount", notes, "cashPayment", "onlinePayment", "partyName", "vehicleNumber", "challanNo", "clientId", rate, "bankId", "bankName", "paymentMethod", cartons, trays, "looseEggs", "isGift", "isLooseSale", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5::"Sale_Head",$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,NOW(),NOW())
       RETURNING *`,
      [
        dateIso, fid, itemsSold, sale.attachment || null, head, totalAmount, notes,
        cashPayment, onlinePayment, partyName, vehicleNumber, challanNo, clientId,
        rate, bankId, bankName, paymentMethod,
        sale.cartons ?? null, sale.trays ?? null, sale.looseEggs ?? null,
        isGift, isLooseSale,
      ]
    );
    return res.rows[0];
  }
}

export async function deleteSale(idOrClient: number | string) {
  const num = safePgInt(idOrClient);
  if (num > 0) {
    await pool.query('DELETE FROM public."Sale" WHERE id = $1 OR "clientId" = $2', [num, String(idOrClient)]);
  } else {
    await pool.query('DELETE FROM public."Sale" WHERE "clientId" = $1', [String(idOrClient)]);
  }
}

// ==========================================
// STOCKS
// ==========================================
const VALID_STOCK_HEADS = new Set(['FEED', 'MEDICINE', 'VACCINE', 'OTHER', 'EQUIPMENT']);

export async function fetchAllStocks() {
  const res = await pool.query('SELECT * FROM public."Stock" ORDER BY date DESC, id DESC');
  return res.rows.map((r: any) => {
    const fid = Number(r.flockId) || 8;
    const qty = Number(r.quantity || 0);
    const amt = r.amountPaid !== null && r.amountPaid !== undefined ? Number(r.amountPaid) : 0;
    const dIso = r.date ? new Date(r.date).toISOString() : new Date().toISOString();
    return {
      id: r.id,
      clientId: r.clientId || undefined,
      trackingId: r.id,
      date: dIso,
      rawDate: dIso.slice(0, 10),
      Type: r.Type || '13',
      type: r.Type || '13',
      feedType: r.head === 'FEED' ? `Layer Feed ${r.Type || '13'}` : r.Type || r.head,
      head: r.head || 'FEED',
      quantity: qty,
      bags: qty,
      notes: r.notes || '',
      attachment: r.attachment || null,
      amountPaid: amt,
      amount: amt,
      costPerBag: qty > 0 ? Math.round(amt / qty) : 0,
      paymentType: r.paymentType || 'CASH',
      expenseId: r.expenseId || 0,
      challanNo: r.challanNo || '0',
      flockId: fid,
      flock: { id: fid, flockName: flockNameForId(fid) },
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : dIso,
      updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : dIso,
    };
  });
}

export async function upsertStock(
  stock: any,
  explicitId?: number | string,
  options?: { createOnly?: boolean }
) {
  const clientId =
    stock.clientId ||
    (explicitId !== undefined && safePgInt(explicitId) === 0 ? String(explicitId) : null) ||
    (stock.id !== undefined && safePgInt(stock.id) === 0 ? String(stock.id) : null);

  let targetId = explicitId !== undefined ? safePgInt(explicitId) : safePgInt(stock.trackingId ?? stock.id);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let prev: any = {};
    if (!targetId && (clientId || explicitId)) {
      const key = String(clientId || explicitId);
      const found = await client.query('SELECT * FROM public."Stock" WHERE "clientId" = $1 LIMIT 1', [key]);
      if (found.rows[0]) {
        const existing = found.rows[0];
        if (options?.createOnly) {
          const rawHead = String(stock.head || existing.head || 'FEED').toUpperCase().trim();
          const reqHead = VALID_STOCK_HEADS.has(rawHead) ? rawHead : 'OTHER';
          const reqQty = Math.round(Number(stock.quantity ?? stock.bags ?? existing.quantity ?? 0));
          const reqFid = flockIdFromInput(stock.flockId ?? existing.flockId, stock.flockName);
          if (
            !explicitId &&
            clientId &&
            String(existing.head) === reqHead &&
            Number(existing.flockId) === reqFid &&
            Math.round(Number(existing.quantity || 0)) === reqQty
          ) {
            await client.query('ROLLBACK');
            return { ...existing, __deduplicated: true };
          }
          throw new CreateOnlyConflictError(
            'Forbidden: Only Super Administrators can modify existing stock records.'
          );
        }
        prev = existing;
        targetId = prev.id;
      }
    } else if (targetId > 0) {
      const found = await client.query('SELECT * FROM public."Stock" WHERE id = $1 LIMIT 1', [targetId]);
      if (found.rows[0]) {
        if (options?.createOnly) {
          throw new CreateOnlyConflictError(
            'Forbidden: Only Super Administrators can modify existing stock records.'
          );
        }
        prev = found.rows[0];
      }
    }

    const rawHead = String(stock.head || prev.head || 'FEED').toUpperCase().trim();
    const head = VALID_STOCK_HEADS.has(rawHead) ? rawHead : 'OTHER';
    const fid =
      stock.flockId !== undefined || stock.flockName
        ? flockIdFromInput(stock.flockId, stock.flockName)
        : Number(prev.flockId) || 8;
    const rawDate = stock.date ?? prev.date;
    const dateIso = rawDate ? new Date(rawDate).toISOString() : new Date().toISOString();
    const qty = Math.round(Number(stock.quantity ?? stock.bags ?? prev.quantity ?? 0));
    const amt =
      stock.amountPaid !== undefined
        ? Number(stock.amountPaid)
        : stock.amount !== undefined
        ? Number(stock.amount)
        : Number(prev.amountPaid ?? 0);
    const stockType = String(stock.Type ?? stock.type ?? prev.Type ?? '13');
    const challanNo = String(stock.challanNo ?? prev.challanNo ?? '0');
    const paymentType = String(stock.paymentType ?? prev.paymentType ?? 'CASH');
    const stockNotes = stock.notes !== undefined ? String(stock.notes) : String(prev.notes ?? '');
    const expenseHead = normalizeExpenseHead(head);
    const unitNoun = head === 'FEED' ? 'bags' : 'units';
    const syncNotes =
      stockNotes.trim() ||
      `Stock Intake: ${qty} ${unitNoun} of ${stockType} (${head}) via ${paymentType}`;

    // Resolve or create linked Expense record
    let linkedExpenseId = Number(stock.expenseId ?? prev.expenseId ?? 0);
    if (!linkedExpenseId && prev.id) {
      const matchedExp = await client.query(
        `SELECT id FROM public."Expense"
         WHERE head::text = $1
           AND "flockId" = $2
           AND expense_date::date = $3::date
           AND ROUND(expense_cost::numeric, 2) = ROUND($4::numeric, 2)
           AND COALESCE(NULLIF(TRIM("challanNo"), ''), '0') = $5
         ORDER BY id DESC
         LIMIT 1`,
        [
          String(prev.head || 'FEED'),
          Number(prev.flockId) || 8,
          prev.date,
          Number(prev.amountPaid || 0),
          String(prev.challanNo || '').trim() || '0',
        ]
      );
      if (matchedExp.rows[0]) {
        linkedExpenseId = Number(matchedExp.rows[0].id);
      }
    }

    const skipExpenseSync = Boolean(stock.skipExpenseSync) && !linkedExpenseId && !prev.id;

    let expenseRow: any = null;
    if (!skipExpenseSync) {
      if (linkedExpenseId > 0) {
        const updExp = await client.query(
          `UPDATE public."Expense"
           SET expense_date = $1,
               expense_cost = $2,
               head = $3::"ExpenseHead",
               notes = $4,
               attachment = COALESCE($5, attachment),
               "challanNo" = $6,
               "flockId" = $7,
               "updatedAt" = NOW()
           WHERE id = $8
           RETURNING *`,
          [dateIso, amt, expenseHead, syncNotes, stock.attachment || null, challanNo, fid, linkedExpenseId]
        );
        expenseRow = updExp.rows[0] || null;
      }

      if (!expenseRow) {
        const expClientId = stock.expenseClientId || `exp-stk-${Date.now()}`;
        const insExp = await client.query(
          `INSERT INTO public."Expense" (expense_date, expense_cost, head, notes, attachment, "challanNo", "flockId", "clientId", "createdAt", "updatedAt")
           VALUES ($1,$2,$3::"ExpenseHead",$4,$5,$6,$7,$8,NOW(),NOW())
           RETURNING *`,
          [dateIso, amt, expenseHead, syncNotes, stock.attachment || null, challanNo, fid, expClientId]
        );
        expenseRow = insExp.rows[0];
        linkedExpenseId = Number(expenseRow.id);
      }
    }

    let savedStockRow: any;
    if (targetId > 0) {
      const res = await client.query(
        `INSERT INTO public."Stock" (id, date, "Type", head, quantity, notes, attachment, "amountPaid", "paymentType", "expenseId", "challanNo", "flockId", "clientId", "createdAt", "updatedAt")
         VALUES ($1,$2,$3,$4::"StockHead",$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW(),NOW())
         ON CONFLICT (id) DO UPDATE SET
           date = EXCLUDED.date,
           "Type" = EXCLUDED."Type",
           head = EXCLUDED.head,
           quantity = EXCLUDED.quantity,
           notes = EXCLUDED.notes,
           attachment = COALESCE(EXCLUDED.attachment, public."Stock".attachment),
           "amountPaid" = EXCLUDED."amountPaid",
           "paymentType" = EXCLUDED."paymentType",
           "expenseId" = EXCLUDED."expenseId",
           "challanNo" = EXCLUDED."challanNo",
           "flockId" = EXCLUDED."flockId",
           "clientId" = COALESCE(EXCLUDED."clientId", public."Stock"."clientId"),
           "updatedAt" = NOW()
         RETURNING *`,
        [
          targetId,
          dateIso,
          stockType,
          head,
          qty,
          stockNotes,
          stock.attachment || null,
          amt,
          paymentType,
          linkedExpenseId,
          challanNo,
          fid,
          clientId || prev.clientId || null,
        ]
      );
      savedStockRow = res.rows[0];
    } else {
      const res = await client.query(
        `INSERT INTO public."Stock" (date, "Type", head, quantity, notes, attachment, "amountPaid", "paymentType", "expenseId", "challanNo", "flockId", "clientId", "createdAt", "updatedAt")
         VALUES ($1,$2,$3::"StockHead",$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW(),NOW())
         RETURNING *`,
        [
          dateIso,
          stockType,
          head,
          qty,
          stockNotes,
          stock.attachment || null,
          amt,
          paymentType,
          linkedExpenseId,
          challanNo,
          fid,
          clientId,
        ]
      );
      savedStockRow = res.rows[0];
    }

    await client.query('COMMIT');
    if (targetId > 0) {
      await alignSequence('Stock');
    }

    const formattedExpense = expenseRow ? formatExpenseRow(expenseRow, savedStockRow) : undefined;
    return {
      ...savedStockRow,
      expenseId: linkedExpenseId || undefined,
      syncedExpense: formattedExpense,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteStock(idOrClient: number | string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const num = safePgInt(idOrClient);
    const foundRes =
      num > 0
        ? await client.query('SELECT * FROM public."Stock" WHERE id = $1 OR "clientId" = $2', [
            num,
            String(idOrClient),
          ])
        : await client.query('SELECT * FROM public."Stock" WHERE "clientId" = $1', [String(idOrClient)]);

    let deletedExpenseId: number | null = null;
    let deletedExpenseClientId: string | null = null;

    for (const s of foundRes.rows) {
      const expId = Number(s.expenseId || 0);
      if (expId > 0) {
        const delExp = await client.query(
          'DELETE FROM public."Expense" WHERE id = $1 RETURNING id, "clientId"',
          [expId]
        );
        if (delExp.rows[0]) {
          deletedExpenseId = Number(delExp.rows[0].id);
          deletedExpenseClientId = delExp.rows[0].clientId || null;
        }
      } else {
        const matchedExp = await client.query(
          `SELECT id, "clientId" FROM public."Expense"
           WHERE head::text = $1
             AND "flockId" = $2
             AND expense_date::date = $3::date
             AND ROUND(expense_cost::numeric, 2) = ROUND($4::numeric, 2)
             AND COALESCE(NULLIF(TRIM("challanNo"), ''), '0') = $5
           ORDER BY id DESC
           LIMIT 1`,
          [
            String(s.head || 'FEED'),
            Number(s.flockId) || 8,
            s.date,
            Number(s.amountPaid || 0),
            String(s.challanNo || '').trim() || '0',
          ]
        );
        if (matchedExp.rows[0]) {
          const delExp = await client.query(
            'DELETE FROM public."Expense" WHERE id = $1 RETURNING id, "clientId"',
            [matchedExp.rows[0].id]
          );
          if (delExp.rows[0]) {
            deletedExpenseId = Number(delExp.rows[0].id);
            deletedExpenseClientId = delExp.rows[0].clientId || null;
          }
        }
      }
    }

    if (num > 0) {
      await client.query('DELETE FROM public."Stock" WHERE id = $1 OR "clientId" = $2', [
        num,
        String(idOrClient),
      ]);
    } else {
      await client.query('DELETE FROM public."Stock" WHERE "clientId" = $1', [String(idOrClient)]);
    }

    await client.query('COMMIT');
    return {
      deletedExpenseId,
      deletedExpenseClientId,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// ==========================================
// DAILY CONSUMPTION
// ==========================================
export async function fetchAllConsumptions() {
  const res = await pool.query('SELECT * FROM public."DailyConsumption" ORDER BY date DESC, id DESC');
  return res.rows.map((r: any) => {
    const fid = Number(r.flockId) || 8;
    const feedKg = Number(r.feedQuantity || 0);
    const bags = r.bags !== null && r.bags !== undefined ? Number(r.bags) : Math.round(feedKg / 50);
    const water = Number(r.waterIntake || 0);
    const dIso = r.date ? new Date(r.date).toISOString() : new Date().toISOString();
    return {
      id: r.id,
      clientId: r.clientId || undefined,
      trackingId: r.id,
      date: dIso,
      flockId: fid,
      flock: { id: fid, flockName: flockNameForId(fid) },
      feedType: r.feedType || 'Layer Feed 13',
      feedConsumed: bags,
      bags,
      feedQuantityKg: feedKg,
      gramsPerBird: Number(r.gramsPerBird || 0),
      waterConsumed: water,
      waterConsumption: water,
      waterIntakeLiters: water,
      challanNo: r.challanNo || '',
      notes: r.notes || '',
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : dIso,
      updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : dIso,
    };
  });
}

export async function upsertConsumption(
  c: any,
  explicitId?: number | string,
  options?: { createOnly?: boolean }
) {
  const clientId =
    c.clientId ||
    (explicitId !== undefined && safePgInt(explicitId) === 0 ? String(explicitId) : null) ||
    (c.id !== undefined && safePgInt(c.id) === 0 ? String(c.id) : null);

  let targetId = explicitId !== undefined ? safePgInt(explicitId) : safePgInt(c.trackingId ?? c.id);

  let prev: any = {};
  if (!targetId && (clientId || explicitId)) {
    const key = String(clientId || explicitId);
    const found = await pool.query('SELECT * FROM public."DailyConsumption" WHERE "clientId" = $1 LIMIT 1', [key]);
    if (found.rows[0]) {
      const existing = found.rows[0];
      if (options?.createOnly) {
        const reqFid = flockIdFromInput(c.flockId ?? existing.flockId, c.flockName);
        const reqBags = Math.round(
          Number(c.bags ?? c.feedConsumed ?? (c.feedQuantityKg !== undefined ? Number(c.feedQuantityKg) / 50 : existing.bags ?? 0))
        );
        if (!explicitId && clientId && Number(existing.flockId) === reqFid && Number(existing.bags || 0) === reqBags) {
          return { ...existing, __deduplicated: true };
        }
        throw new CreateOnlyConflictError(
          'Forbidden: Only Super Administrators can modify existing consumption records.'
        );
      }
      prev = existing;
      targetId = prev.id;
    }
  } else if (targetId > 0) {
    const found = await pool.query('SELECT * FROM public."DailyConsumption" WHERE id = $1 LIMIT 1', [targetId]);
    if (found.rows[0]) {
      if (options?.createOnly) {
        throw new CreateOnlyConflictError(
          'Forbidden: Only Super Administrators can modify existing consumption records.'
        );
      }
      prev = found.rows[0];
    }
  }

  const fid = flockIdFromInput(c.flockId ?? prev.flockId, c.flockName);
  const rawBags = Number(c.bags ?? c.feedConsumed ?? (c.feedQuantityKg !== undefined ? Number(c.feedQuantityKg) / 50 : prev.bags ?? 0));
  const bags = Math.round(rawBags);
  const feedKg = Number(c.feedQuantityKg ?? c.feedQuantity ?? (c.bags !== undefined || c.feedConsumed !== undefined ? rawBags * 50 : prev.feedQuantity ?? bags * 50));
  const water = Number(c.waterIntakeLiters ?? c.waterConsumed ?? c.waterConsumption ?? c.waterIntake ?? prev.waterIntake ?? 0);
  const rawDate = c.date ?? c.consumptionDate ?? prev.date;
  const dateIso = rawDate ? new Date(rawDate).toISOString() : new Date().toISOString();

  if (targetId > 0) {
    const res = await pool.query(
      `INSERT INTO public."DailyConsumption" (id, "clientId", date, "flockId", "feedQuantity", "waterIntake", "feedType", notes, bags, "gramsPerBird", "challanNo", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),NOW())
       ON CONFLICT (id) DO UPDATE SET
         date = EXCLUDED.date,
         "flockId" = EXCLUDED."flockId",
         "feedQuantity" = EXCLUDED."feedQuantity",
         "waterIntake" = EXCLUDED."waterIntake",
         "feedType" = EXCLUDED."feedType",
         notes = EXCLUDED.notes,
         bags = EXCLUDED.bags,
         "gramsPerBird" = EXCLUDED."gramsPerBird",
         "challanNo" = EXCLUDED."challanNo",
         "clientId" = COALESCE(EXCLUDED."clientId", public."DailyConsumption"."clientId"),
         "updatedAt" = NOW()
       RETURNING *`,
      [targetId, clientId || prev.clientId || null, dateIso, fid, feedKg, water, c.feedType ?? prev.feedType ?? 'Layer Feed 13', c.notes ?? prev.notes ?? '', bags, Number(c.gramsPerBird ?? prev.gramsPerBird ?? 0), c.challanNo ?? prev.challanNo ?? '']
    );
    await alignSequence('DailyConsumption');
    return res.rows[0];
  } else {
    const res = await pool.query(
      `INSERT INTO public."DailyConsumption" ("clientId", date, "flockId", "feedQuantity", "waterIntake", "feedType", notes, bags, "gramsPerBird", "challanNo", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW(),NOW())
       RETURNING *`,
      [clientId, dateIso, fid, feedKg, water, c.feedType || 'Layer Feed 13', c.notes || '', bags, Number(c.gramsPerBird || 0), c.challanNo || '']
    );
    return res.rows[0];
  }
}

export async function deleteConsumption(idOrClient: number | string) {
  const num = safePgInt(idOrClient);
  if (num > 0) {
    await pool.query('DELETE FROM public."DailyConsumption" WHERE id = $1 OR "clientId" = $2', [num, String(idOrClient)]);
  } else {
    await pool.query('DELETE FROM public."DailyConsumption" WHERE "clientId" = $1', [String(idOrClient)]);
  }
}

// ==========================================
// BIRD HEALTH (MORTALITY)
// ==========================================
export async function fetchAllBirdHealth() {
  const res = await pool.query('SELECT * FROM public."BirdHealth" ORDER BY date DESC, id DESC');
  return res.rows.map((r: any) => {
    const fid = Number(r.flockId) || 8;
    const dIso = r.date ? new Date(r.date).toISOString() : new Date().toISOString();
    return {
      id: r.id,
      clientId: r.clientId || undefined,
      date: dIso,
      flockId: fid,
      flock: { id: fid, flockName: flockNameForId(fid) },
      openingBirds: Number(r.openingBirds || 0),
      mortality: Number(r.mortality || 0),
      cull: Number(r.cull || 0),
      cause: r.cause || r.notes || 'Daily Mortality',
      symptoms: r.symptoms || r.notes || '',
      notes: r.notes || r.symptoms || '',
      recordedBy: r.recordedBy || 'Farm Admin',
      feedConsumed: Number(r.feedConsumed || 0),
      waterConsumption: Number(r.waterConsumption || 0),
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : dIso,
      updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : dIso,
    };
  });
}

export async function upsertBirdHealth(
  h: any,
  explicitId?: number | string,
  options?: { createOnly?: boolean }
) {
  const clientId =
    h.clientId ||
    (explicitId !== undefined && safePgInt(explicitId) === 0 ? String(explicitId) : null) ||
    (h.id !== undefined && safePgInt(h.id) === 0 ? String(h.id) : null);

  let targetId = explicitId !== undefined ? safePgInt(explicitId) : safePgInt(h.trackingId ?? h.id);

  let prev: any = {};
  if (!targetId && (clientId || explicitId)) {
    const key = String(clientId || explicitId);
    const found = await pool.query('SELECT * FROM public."BirdHealth" WHERE "clientId" = $1 LIMIT 1', [key]);
    if (found.rows[0]) {
      const existing = found.rows[0];
      if (options?.createOnly) {
        const reqFid = flockIdFromInput(h.flockId ?? existing.flockId, h.flockName);
        const reqMort = Number(h.mortality ?? h.count ?? existing.mortality ?? 0);
        if (!explicitId && clientId && Number(existing.flockId) === reqFid && Number(existing.mortality || 0) === reqMort) {
          return { ...existing, __deduplicated: true };
        }
        throw new CreateOnlyConflictError(
          'Forbidden: Only Super Administrators can modify existing bird health records.'
        );
      }
      prev = existing;
      targetId = prev.id;
    }
  } else if (targetId > 0) {
    const found = await pool.query('SELECT * FROM public."BirdHealth" WHERE id = $1 LIMIT 1', [targetId]);
    if (found.rows[0]) {
      if (options?.createOnly) {
        throw new CreateOnlyConflictError(
          'Forbidden: Only Super Administrators can modify existing bird health records.'
        );
      }
      prev = found.rows[0];
    }
  }

  const fid = flockIdFromInput(h.flockId ?? prev.flockId, h.flockName);
  const mort = Number(h.mortality ?? h.count ?? prev.mortality ?? 0);
  const cull = Number(h.cull ?? prev.cull ?? 0);
  const rawDate = h.date ?? prev.date;
  const dateIso = rawDate ? new Date(rawDate).toISOString() : new Date().toISOString();
  const cause = h.cause ?? h.notes ?? prev.cause ?? 'Daily Mortality';
  const symptoms = h.symptoms ?? h.notes ?? prev.symptoms ?? '';
  const recordedBy = h.recordedBy ?? prev.recordedBy ?? 'Farm Admin';

  if (targetId > 0) {
    const res = await pool.query(
      `INSERT INTO public."BirdHealth" (id, "clientId", date, "flockId", "openingBirds", mortality, cull, notes, cause, symptoms, "recordedBy", "feedConsumed", "waterConsumption", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW(),NOW())
       ON CONFLICT (id) DO UPDATE SET
         date = EXCLUDED.date,
         "flockId" = EXCLUDED."flockId",
         mortality = EXCLUDED.mortality,
         cull = EXCLUDED.cull,
         notes = EXCLUDED.notes,
         cause = EXCLUDED.cause,
         symptoms = EXCLUDED.symptoms,
         "recordedBy" = EXCLUDED."recordedBy",
         "clientId" = COALESCE(EXCLUDED."clientId", public."BirdHealth"."clientId"),
         "updatedAt" = NOW()
       RETURNING *`,
      [targetId, clientId || prev.clientId || null, dateIso, fid, Number(h.openingBirds ?? prev.openingBirds ?? 25000), mort, cull, symptoms || cause, cause, symptoms, recordedBy, Number(h.feedConsumed ?? prev.feedConsumed ?? 0), Number(h.waterConsumption ?? prev.waterConsumption ?? 0)]
    );
    await alignSequence('BirdHealth');
    return res.rows[0];
  } else {
    const res = await pool.query(
      `INSERT INTO public."BirdHealth" ("clientId", date, "flockId", "openingBirds", mortality, cull, notes, cause, symptoms, "recordedBy", "feedConsumed", "waterConsumption", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW(),NOW())
       RETURNING *`,
      [clientId, dateIso, fid, Number(h.openingBirds || 25000), mort, cull, symptoms || cause, cause, symptoms, recordedBy, Number(h.feedConsumed || 0), Number(h.waterConsumption || 0)]
    );
    return res.rows[0];
  }
}

export async function deleteBirdHealth(idOrClient: number | string) {
  const num = safePgInt(idOrClient);
  if (num > 0) {
    await pool.query('DELETE FROM public."BirdHealth" WHERE id = $1 OR "clientId" = $2', [num, String(idOrClient)]);
  } else {
    await pool.query('DELETE FROM public."BirdHealth" WHERE "clientId" = $1', [String(idOrClient)]);
  }
}

export async function reconcileFlockBirdHealth(
  flockId: number,
  targetMortality: number,
  flockName?: string
) {
  const safeTarget = Math.max(0, Math.round(Number(targetMortality) || 0));
  const rowsRes = await pool.query(
    'SELECT id, "clientId", mortality, cause FROM public."BirdHealth" WHERE "flockId" = $1 ORDER BY id DESC',
    [flockId]
  );
  const currentSum = rowsRes.rows.reduce((s: number, r: any) => s + (Number(r.mortality) || 0), 0);
  const delta = safeTarget - currentSum;
  if (delta === 0) return;

  const nowIso = new Date().toISOString();
  const label = flockName || flockNameForId(flockId);

  if (delta > 0) {
    const clientId = `mort-sync-${flockId}-${Date.now()}`;
    await pool.query(
      `INSERT INTO public."BirdHealth" ("clientId", date, "flockId", "openingBirds", mortality, cull, notes, cause, symptoms, "recordedBy", "feedConsumed", "waterConsumption", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,0,$6,$7,$8,$9,0,0,NOW(),NOW())`,
      [
        clientId,
        nowIso,
        flockId,
        flockId === 8 ? 24786 : flockId === 9 ? 31739 : 25189,
        delta,
        `Synchronized with ${label} mortality (${currentSum} -> ${safeTarget})`,
        'Recorded in Flock Management',
        `Synchronized with ${label} mortality (${currentSum} -> ${safeTarget})`,
        'Farm Admin',
      ]
    );
    await alignSequence('BirdHealth');
  } else {
    let toRemove = Math.abs(delta);
    // Prefer reducing/removing prior sync rows first, then newest logs
    const orderedRows = [...rowsRes.rows].sort((a: any, b: any) => {
      const aSync = String(a.clientId || '').startsWith('mort-sync-') || String(a.clientId || '').startsWith('mort-flock-') ? 0 : 1;
      const bSync = String(b.clientId || '').startsWith('mort-sync-') || String(b.clientId || '').startsWith('mort-flock-') ? 0 : 1;
      if (aSync !== bSync) return aSync - bSync;
      return b.id - a.id;
    });

    for (const row of orderedRows) {
      if (toRemove <= 0) break;
      const rowMort = Number(row.mortality) || 0;
      if (rowMort <= 0) {
        await pool.query('DELETE FROM public."BirdHealth" WHERE id = $1', [row.id]);
        continue;
      }
      if (rowMort <= toRemove) {
        await pool.query('DELETE FROM public."BirdHealth" WHERE id = $1', [row.id]);
        toRemove -= rowMort;
      } else {
        await pool.query(
          'UPDATE public."BirdHealth" SET mortality = $1, "updatedAt" = NOW() WHERE id = $2',
          [rowMort - toRemove, row.id]
        );
        toRemove = 0;
      }
    }
  }
}

export async function reconcileAllFlocksBirdHealth() {
  try {
    const flocksRes = await pool.query('SELECT id, "flockName", mortality FROM public."Flock"');
    for (const fl of flocksRes.rows) {
      if (fl.mortality !== null && fl.mortality !== undefined) {
        await reconcileFlockBirdHealth(Number(fl.id), Number(fl.mortality), fl.flockName);
      }
    }
  } catch (err) {
    console.warn('Reconcile flocks bird health warning:', err);
  }
}

// ==========================================
// VACCINE SCHEDULES
// ==========================================
export async function fetchAllVaccines() {
  const res = await pool.query('SELECT * FROM public."VaccineSchedule" ORDER BY id DESC');
  return res.rows.map((r: any) => ({
    id: r.clientId || String(r.id),
    dbId: r.id,
    flockId: String(r.flockId),
    flockName: r.flockName || flockNameForId(Number(r.flockId)),
    vaccineName: r.vaccineName,
    scheduledWeek: Number(r.scheduledWeek || 0),
    scheduledDate: r.scheduledDate || '',
    administeredDate: r.administeredDate || undefined,
    status: r.status || 'Scheduled',
    method: r.method || 'Drinking Water',
    dosage: r.dosage || '',
    batchNumber: r.batchNumber || '',
    vetNotes: r.vetNotes || '',
  }));
}

export async function upsertVaccine(v: any, explicitId?: number | string) {
  const clientId =
    v.clientId ||
    (explicitId !== undefined && safePgInt(explicitId) === 0 ? String(explicitId) : null) ||
    (v.id !== undefined && safePgInt(v.id) === 0 ? String(v.id) : null);

  let targetId = explicitId !== undefined ? safePgInt(explicitId) : safePgInt(v.dbId ?? v.id);

  let prev: any = {};
  if (!targetId && (clientId || explicitId)) {
    const key = String(clientId || explicitId);
    const found = await pool.query('SELECT * FROM public."VaccineSchedule" WHERE "clientId" = $1 LIMIT 1', [key]);
    if (found.rows[0]) {
      prev = found.rows[0];
      targetId = prev.id;
    }
  } else if (targetId > 0) {
    const found = await pool.query('SELECT * FROM public."VaccineSchedule" WHERE id = $1 LIMIT 1', [targetId]);
    if (found.rows[0]) prev = found.rows[0];
  }

  const fid = flockIdFromInput(v.flockId ?? prev.flockId, v.flockName ?? prev.flockName);
  const flockName = v.flockName || prev.flockName || flockNameForId(fid);
  const vaccineName = String(v.vaccineName || prev.vaccineName || 'Routine Vaccine').trim();
  const scheduledWeek = Number(v.scheduledWeek ?? prev.scheduledWeek ?? 0);
  const scheduledDate = v.scheduledDate ?? prev.scheduledDate ?? null;
  const administeredDate = v.administeredDate !== undefined ? v.administeredDate : prev.administeredDate ?? null;
  const status = v.status || prev.status || 'Scheduled';
  const method = v.method || prev.method || 'Drinking Water';
  const dosage = v.dosage ?? prev.dosage ?? '';
  const batchNumber = v.batchNumber ?? prev.batchNumber ?? '';
  const vetNotes = v.vetNotes ?? v.notes ?? prev.vetNotes ?? '';

  if (targetId > 0) {
    const res = await pool.query(
      `INSERT INTO public."VaccineSchedule" (id, "clientId", "flockId", "flockName", "vaccineName", "scheduledWeek", "scheduledDate", "administeredDate", status, method, dosage, "batchNumber", "vetNotes", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW(),NOW())
       ON CONFLICT (id) DO UPDATE SET
         "flockId" = EXCLUDED."flockId",
         "flockName" = EXCLUDED."flockName",
         "vaccineName" = EXCLUDED."vaccineName",
         "scheduledWeek" = EXCLUDED."scheduledWeek",
         "scheduledDate" = EXCLUDED."scheduledDate",
         "administeredDate" = EXCLUDED."administeredDate",
         status = EXCLUDED.status,
         method = EXCLUDED.method,
         dosage = EXCLUDED.dosage,
         "batchNumber" = EXCLUDED."batchNumber",
         "vetNotes" = EXCLUDED."vetNotes",
         "updatedAt" = NOW()
       RETURNING *`,
      [targetId, clientId || prev.clientId || null, fid, flockName, vaccineName, scheduledWeek, scheduledDate, administeredDate, status, method, dosage, batchNumber, vetNotes]
    );
    await alignSequence('VaccineSchedule');
    return res.rows[0];
  } else {
    const res = await pool.query(
      `INSERT INTO public."VaccineSchedule" ("clientId", "flockId", "flockName", "vaccineName", "scheduledWeek", "scheduledDate", "administeredDate", status, method, dosage, "batchNumber", "vetNotes", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW(),NOW())
       RETURNING *`,
      [clientId, fid, flockName, vaccineName, scheduledWeek, scheduledDate, administeredDate, status, method, dosage, batchNumber, vetNotes]
    );
    return res.rows[0];
  }
}

export async function deleteVaccine(idOrClient: number | string) {
  const num = safePgInt(idOrClient);
  if (num > 0) {
    await pool.query('DELETE FROM public."VaccineSchedule" WHERE id = $1 OR "clientId" = $2', [num, String(idOrClient)]);
  } else {
    await pool.query('DELETE FROM public."VaccineSchedule" WHERE "clientId" = $1', [String(idOrClient)]);
  }
}

// ==========================================
// SALARIES & ADVANCES
// ==========================================
export async function fetchAllSalaries() {
  const res = await pool.query('SELECT * FROM public."Salary" ORDER BY id DESC');
  return res.rows.map((r: any) => {
    const fid = Number(r.flockId) || 9;
    return {
      id: r.clientId || String(r.id),
      dbId: r.id,
      recordType: r.recordType || 'salary',
      employeeName: r.employeeName,
      designation: r.designation || 'Farm Staff',
      flockId: String(fid),
      flockName: flockNameForId(fid),
      flock: { id: fid, flockName: flockNameForId(fid) },
      basicSalary: Number(r.basicSalary ?? r.salaryAmount ?? 0),
      salaryAmount: Number(r.salaryAmount || 0),
      netSalaryPaid: Number(r.salaryAmount || 0),
      advance: Number(r.advance || 0),
      advanceDeducted: Number(r.advance || 0),
      advanceAmount: Number(r.advance || 0),
      deduction: Number(r.deduction || 0),
      deductedAmount: Number(r.deduction || 0),
      remainingBalance: Number(r.remainingBalance || 0),
      total: Number(r.total || r.salaryAmount || 0),
      totalSalary: Number(r.total || r.salaryAmount || 0),
      remarks: r.remarks || '',
      paymentDate: r.date || (r.createdAt ? new Date(r.createdAt).toISOString().slice(0, 10) : ''),
      date: r.date || (r.createdAt ? new Date(r.createdAt).toISOString().slice(0, 10) : ''),
      month: r.month || '',
      challanNo: r.challanNo || '',
      paymentMethod: r.paymentMode || 'Cash',
      status: r.repaymentStatus || 'Paid',
      repaymentStatus: r.repaymentStatus || 'Pending',
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
    };
  });
}

export async function upsertSalary(s: any, explicitId?: number | string) {
  const clientId =
    s.clientId ||
    (explicitId !== undefined && safePgInt(explicitId) === 0 ? String(explicitId) : null) ||
    (s.id !== undefined && safePgInt(s.id) === 0 ? String(s.id) : null);
  let targetId = explicitId !== undefined ? safePgInt(explicitId) : safePgInt(s.dbId ?? s.id);

  let prev: any = {};
  if (!targetId && (clientId || explicitId)) {
    const key = String(clientId || explicitId);
    const found = await pool.query('SELECT * FROM public."Salary" WHERE "clientId" = $1 LIMIT 1', [key]);
    if (found.rows[0]) {
      prev = found.rows[0];
      targetId = prev.id;
    }
  } else if (targetId > 0) {
    const found = await pool.query('SELECT * FROM public."Salary" WHERE id = $1 LIMIT 1', [targetId]);
    if (found.rows[0]) prev = found.rows[0];
  }

  const fid = flockIdFromInput(s.flockId ?? prev.flockId, s.flockName);
  const recordType = s.recordType ?? prev.recordType ?? 'salary_disbursal';
  const employeeName = s.employeeName ?? prev.employeeName ?? 'Staff';
  const designation = s.designation ?? prev.designation ?? 'Farm Staff';
  const basicSalary = Number(s.basicSalary ?? s.salaryAmount ?? prev.basicSalary ?? 0);
  const salaryAmount = Number(s.salaryAmount ?? s.netSalaryPaid ?? prev.salaryAmount ?? 0);
  const advance = Number(s.advance ?? s.advanceAmount ?? s.advanceDeducted ?? prev.advance ?? 0);
  const deduction = Number(s.deduction ?? s.deductedAmount ?? s.penaltyDeduction ?? prev.deduction ?? 0);
  const remainingBalance = Number(s.remainingBalance ?? prev.remainingBalance ?? 0);
  const total = Number(s.total ?? s.totalSalary ?? prev.total ?? (salaryAmount || advance));
  const remarks = s.remarks ?? prev.remarks ?? '';
  const dateStr = s.date ?? s.paymentDate ?? prev.date ?? new Date().toISOString().slice(0, 10);
  const month = s.month ?? prev.month ?? '';
  const challanNo = s.challanNo ?? prev.challanNo ?? '';
  const paymentMode = s.paymentMethod ?? s.paymentMode ?? prev.paymentMode ?? 'Cash';
  const repaymentStatus = s.repaymentStatus ?? s.status ?? prev.repaymentStatus ?? 'Paid';

  if (targetId > 0) {
    const res = await pool.query(
      `INSERT INTO public."Salary" (id, "clientId", "recordType", "employeeName", designation, "basicSalary", "salaryAmount", advance, deduction, "remainingBalance", total, remarks, "flockId", date, month, "challanNo", "paymentMode", "repaymentStatus", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,NOW(),NOW())
       ON CONFLICT (id) DO UPDATE SET
         "recordType" = EXCLUDED."recordType",
         "employeeName" = EXCLUDED."employeeName",
         designation = EXCLUDED.designation,
         "basicSalary" = EXCLUDED."basicSalary",
         "salaryAmount" = EXCLUDED."salaryAmount",
         advance = EXCLUDED.advance,
         deduction = EXCLUDED.deduction,
         "remainingBalance" = EXCLUDED."remainingBalance",
         total = EXCLUDED.total,
         remarks = EXCLUDED.remarks,
         "flockId" = EXCLUDED."flockId",
         date = EXCLUDED.date,
         month = EXCLUDED.month,
         "challanNo" = EXCLUDED."challanNo",
         "paymentMode" = EXCLUDED."paymentMode",
         "repaymentStatus" = EXCLUDED."repaymentStatus",
         "clientId" = COALESCE(EXCLUDED."clientId", public."Salary"."clientId"),
         "updatedAt" = NOW()
       RETURNING *`,
      [targetId, clientId || prev.clientId || null, recordType, employeeName, designation, basicSalary, salaryAmount, advance, deduction, remainingBalance, total, remarks, fid, dateStr, month, challanNo, paymentMode, repaymentStatus]
    );
    await alignSequence('Salary');
    return res.rows[0];
  } else {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(
        `INSERT INTO public."Salary" ("clientId", "recordType", "employeeName", designation, "basicSalary", "salaryAmount", advance, deduction, "remainingBalance", total, remarks, "flockId", date, month, "challanNo", "paymentMode", "repaymentStatus", "createdAt", "updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,NOW(),NOW())
         RETURNING *`,
        [clientId, recordType, employeeName, designation, basicSalary, salaryAmount, advance, deduction, remainingBalance, total, remarks, fid, dateStr, month, challanNo, paymentMode, repaymentStatus]
      );

      let updatedWorker: any = undefined;
      if (advance > 0 && !prev.id) {
        const workerLookup = s.workerId
          ? await client.query('SELECT * FROM public."StaffWorker" WHERE id = $1 LIMIT 1', [String(s.workerId)])
          : await client.query('SELECT * FROM public."StaffWorker" WHERE LOWER(name) = LOWER($1) LIMIT 1', [employeeName]);
        const matchedWorker = workerLookup.rows[0];
        if (matchedWorker) {
          const currentAdv = Number(matchedWorker.advanceBalance || 0);
          const nextBalance =
            recordType === 'advance'
              ? currentAdv + advance
              : Math.max(0, currentAdv - advance);
          const updRes = await client.query(
            'UPDATE public."StaffWorker" SET "advanceBalance" = $1, "updatedAt" = NOW() WHERE id = $2 RETURNING *',
            [nextBalance, matchedWorker.id]
          );
          if (updRes.rows[0]) {
            const r = updRes.rows[0];
            updatedWorker = {
              id: r.id,
              name: r.name,
              role: r.role,
              farmAssigned: r.farmAssigned || '',
              flockId: String(r.flockId || 9),
              flockName: r.flockName || flockNameForId(Number(r.flockId || 9)),
              monthlySalary: Number(r.monthlySalary || 0),
              advanceBalance: Number(r.advanceBalance || 0),
              phone: r.phone || '',
              status: r.status || 'Active',
              joinedDate: r.joinedDate || '',
              checkInTime: r.checkInTime || '07:00 AM',
              checkOutTime: r.checkOutTime || '05:00 PM',
              shift: r.shift || 'Morning Shift (07:00 - 17:00)',
              shiftHours: Number(r.shiftHours || 10),
              attendanceStatus: r.attendanceStatus || 'Present',
              notes: r.notes || '',
            };
          }
        }
      }

      await client.query('COMMIT');
      return updatedWorker ? { ...res.rows[0], updatedWorker } : res.rows[0];
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}

export async function deleteSalary(idOrClient: number | string) {
  const num = safePgInt(idOrClient);
  if (num > 0) {
    await pool.query('DELETE FROM public."Salary" WHERE id = $1 OR "clientId" = $2', [num, String(idOrClient)]);
  } else {
    await pool.query('DELETE FROM public."Salary" WHERE "clientId" = $1', [String(idOrClient)]);
  }
}

// ==========================================
// STAFF WORKERS
// ==========================================
export async function fetchAllWorkers() {
  const res = await pool.query('SELECT * FROM public."StaffWorker" ORDER BY "createdAt" DESC, id ASC');
  return res.rows.map((r: any) => ({
    id: r.id,
    name: r.name,
    role: r.role,
    farmAssigned: r.farmAssigned || '',
    flockId: String(r.flockId || 9),
    flockName: r.flockName || flockNameForId(Number(r.flockId || 9)),
    monthlySalary: Number(r.monthlySalary || 0),
    advanceBalance: Number(r.advanceBalance || 0),
    phone: r.phone || '',
    status: r.status || 'Active',
    joinedDate: r.joinedDate || '',
    checkInTime: r.checkInTime || '07:00 AM',
    checkOutTime: r.checkOutTime || '05:00 PM',
    shift: r.shift || 'Morning Shift (07:00 - 17:00)',
    shiftHours: Number(r.shiftHours || 10),
    attendanceStatus: r.attendanceStatus || 'Present',
    notes: r.notes || '',
  }));
}

export async function upsertWorker(w: any) {
  const id = String(w.id || `w-${Date.now()}`);
  const prevRes = await pool.query('SELECT * FROM public."StaffWorker" WHERE id = $1 LIMIT 1', [id]);
  const prev = prevRes.rows[0] || {};
  const fid = flockIdFromInput(w.flockId ?? prev.flockId, w.flockName ?? prev.flockName);
  const res = await pool.query(
    `INSERT INTO public."StaffWorker" (id, name, role, "farmAssigned", "flockId", "flockName", "monthlySalary", "advanceBalance", phone, status, "joinedDate", "checkInTime", "checkOutTime", shift, "shiftHours", "attendanceStatus", notes, "createdAt", "updatedAt")
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,NOW(),NOW())
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name,
       role = EXCLUDED.role,
       "farmAssigned" = EXCLUDED."farmAssigned",
       "flockId" = EXCLUDED."flockId",
       "flockName" = EXCLUDED."flockName",
       "monthlySalary" = EXCLUDED."monthlySalary",
       "advanceBalance" = EXCLUDED."advanceBalance",
       phone = EXCLUDED.phone,
       status = EXCLUDED.status,
       "joinedDate" = EXCLUDED."joinedDate",
       "checkInTime" = EXCLUDED."checkInTime",
       "checkOutTime" = EXCLUDED."checkOutTime",
       shift = EXCLUDED.shift,
       "shiftHours" = EXCLUDED."shiftHours",
       "attendanceStatus" = EXCLUDED."attendanceStatus",
       notes = EXCLUDED.notes,
       "updatedAt" = NOW()
     RETURNING *`,
    [
      id,
      w.name ?? prev.name ?? 'Staff Member',
      w.role ?? prev.role ?? 'Farm Worker',
      w.farmAssigned ?? prev.farmAssigned ?? '',
      fid,
      w.flockName ?? prev.flockName ?? flockNameForId(fid),
      Number(w.monthlySalary ?? prev.monthlySalary ?? 0),
      Number(w.advanceBalance ?? prev.advanceBalance ?? 0),
      w.phone ?? prev.phone ?? '',
      w.status ?? prev.status ?? 'Active',
      w.joinedDate ?? prev.joinedDate ?? '',
      w.checkInTime ?? prev.checkInTime ?? '07:00 AM',
      w.checkOutTime ?? prev.checkOutTime ?? '05:00 PM',
      w.shift ?? prev.shift ?? 'Morning Shift (07:00 - 17:00)',
      Number(w.shiftHours ?? prev.shiftHours ?? 10),
      w.attendanceStatus ?? prev.attendanceStatus ?? 'Present',
      w.notes ?? prev.notes ?? '',
    ]
  );
  return res.rows[0];
}

export async function deleteWorker(id: string) {
  await pool.query('DELETE FROM public."StaffWorker" WHERE id = $1', [id]);
}

// ==========================================
// BANK ACCOUNTS
// ==========================================
export async function fetchAllBanks() {
  const res = await pool.query('SELECT * FROM public."BankAccount" ORDER BY "createdAt" ASC');
  return res.rows.map((r: any) => ({
    id: r.id,
    bankName: r.bankName,
    accountTitle: r.accountTitle,
    accountNumber: r.accountNumber || '',
    openingBalance: Number(r.openingBalance || 0),
    openingDate: r.openingDate || '',
    notes: r.notes || '',
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
  }));
}

export async function upsertBank(b: any) {
  const id = String(b.id || `bank-${Date.now()}`);
  const prevRes = await pool.query('SELECT * FROM public."BankAccount" WHERE id = $1 LIMIT 1', [id]);
  const prev = prevRes.rows[0] || {};
  const nowDate = new Date().toISOString().slice(0, 10);
  const res = await pool.query(
    `INSERT INTO public."BankAccount" (id, "bankName", "accountTitle", "accountNumber", "openingBalance", "openingDate", notes, "createdAt", "updatedAt")
     VALUES ($1,$2,$3,$4,$5,$6,$7,NOW(),NOW())
     ON CONFLICT (id) DO UPDATE SET
       "bankName" = EXCLUDED."bankName",
       "accountTitle" = EXCLUDED."accountTitle",
       "accountNumber" = EXCLUDED."accountNumber",
       "openingBalance" = EXCLUDED."openingBalance",
       "openingDate" = EXCLUDED."openingDate",
       notes = EXCLUDED.notes,
       "updatedAt" = NOW()
     RETURNING *`,
    [
      id,
      String(b.bankName ?? prev.bankName ?? 'Bank Account').trim(),
      String(b.accountTitle ?? prev.accountTitle ?? 'GreenOva Poultry Farm').trim(),
      String(b.accountNumber ?? prev.accountNumber ?? '').trim(),
      Number(b.openingBalance ?? prev.openingBalance ?? 0),
      b.openingDate ?? prev.openingDate ?? nowDate,
      b.notes ?? prev.notes ?? '',
    ]
  );
  return res.rows[0];
}

export async function deleteBank(id: string) {
  await pool.query('DELETE FROM public."BankAccount" WHERE id = $1', [id]);
}

// ==========================================
// USERS
// ==========================================
export async function fetchAllUsers() {
  const res = await pool.query(
    'SELECT id, name, email, status::text AS status, role, "isEmailVerified", "farmAssigned", "lastLogin", "createdAt" FROM public."user" ORDER BY id ASC'
  );
  return res.rows.map((u: any) => ({
    id: String(u.id),
    dbId: u.id,
    name: u.name,
    email: u.email,
    role: u.role || 'admin',
    farmAssigned: u.farmAssigned || 'All Farm Complexes',
    status: u.status === 'allowed' ? 'Active' : 'Inactive',
    rawStatus: u.status,
    isEmailVerified: Boolean(u.isEmailVerified),
    lastLogin: u.lastLogin || 'Never',
    createdAt: u.createdAt ? new Date(u.createdAt).toISOString() : undefined,
  }));
}

// ==========================================
// POWER CONSUMPTION (SOLAR, GRID & DIESEL)
// ==========================================
function normalizePowerRow(r: any) {
  const fid = Number(r.flockId ?? 8);
  const rawName = r.flockName === 'Main Complex' ? 'All Units' : r.flockName;
  const fName = rawName || (fid === 0 ? 'All Units' : flockNameForId(fid));
  const solarRate = Number(r.unitRatePkr ?? 35) || 35;
  const gridRate = Number(r.gridUnitRatePkr ?? 60) || 60;
  return {
    id: r.clientId || String(r.id),
    trackingId: Number(r.id) || undefined,
    flockId: String(fid),
    flockName: fName,
    date: String(r.date || new Date().toISOString()).split('T')[0],
    solarProducedUnits: Number(r.solarProducedUnits ?? 0),
    solarConsumedUnits: Number(r.solarConsumedUnits ?? 0),
    gridConsumedUnits: Number(r.gridConsumedUnits ?? 0),
    unitRatePkr: solarRate,
    solarUnitRatePkr: solarRate,
    gridUnitRatePkr: gridRate,
    dieselPurchasedLiters: Number(r.dieselPurchasedLiters ?? 0),
    dieselConsumedLiters: Number(r.dieselConsumedLiters ?? 0),
    dieselRatePerLiter: Number(r.dieselRatePerLiter ?? 0),
    dieselPurchaseCost: Number(r.dieselPurchaseCost ?? 0),
    referenceNo: r.referenceNo || '',
    notes: r.notes || '',
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
  };
}

export async function fetchAllPowerConsumptions() {
  const res = await pool.query(
    'SELECT * FROM public."PowerConsumption" ORDER BY date DESC, id DESC'
  );
  return res.rows.map(normalizePowerRow);
}

export async function upsertPowerConsumption(item: any, idParam?: number | string) {
  const rawLookup = idParam ?? item.id;
  const numericId = safePgInt(rawLookup);
  const clientId = item.clientId ? String(item.clientId) : (numericId === 0 && rawLookup ? String(rawLookup) : null);

  let prev: any = null;
  if (numericId > 0) {
    const r = await pool.query('SELECT * FROM public."PowerConsumption" WHERE id = $1 LIMIT 1', [numericId]);
    prev = r.rows[0] || null;
  }
  if (!prev && clientId) {
    const r = await pool.query('SELECT * FROM public."PowerConsumption" WHERE "clientId" = $1 LIMIT 1', [clientId]);
    prev = r.rows[0] || null;
  }

  const rawFlock = item.flockId ?? prev?.flockId;
  const rawFlockName = item.flockName ?? prev?.flockName;
  const isComplex =
    String(rawFlock) === '0' ||
    String(rawFlock).toLowerCase() === 'common' ||
    String(rawFlockName || '').toLowerCase().includes('complex') ||
    String(rawFlockName || '').toLowerCase() === 'all units';
  const fid = isComplex ? 0 : flockIdFromInput(rawFlock, rawFlockName);
  const fName = isComplex ? 'All Units' : (rawFlockName || flockNameForId(fid));

  const dateStr = String(item.date ?? prev?.date ?? new Date().toISOString().slice(0, 10)).split('T')[0];
  const solarProducedUnits = Math.max(0, Number(item.solarProducedUnits ?? prev?.solarProducedUnits ?? 0) || 0);
  const solarConsumedUnits = Math.max(0, Number(item.solarConsumedUnits ?? prev?.solarConsumedUnits ?? 0) || 0);
  const gridConsumedUnits = Math.max(0, Number(item.gridConsumedUnits ?? prev?.gridConsumedUnits ?? 0) || 0);
  const parsedSolarRate = Number(item.solarUnitRatePkr ?? item.unitRatePkr ?? prev?.unitRatePkr ?? 35);
  const unitRatePkr = Number.isFinite(parsedSolarRate) && parsedSolarRate > 0 ? parsedSolarRate : 35;
  const parsedGridRate = Number(item.gridUnitRatePkr ?? prev?.gridUnitRatePkr ?? 60);
  const gridUnitRatePkr = Number.isFinite(parsedGridRate) && parsedGridRate > 0 ? parsedGridRate : 60;

  const dieselPurchasedLiters = Math.max(0, Number(item.dieselPurchasedLiters ?? prev?.dieselPurchasedLiters ?? 0) || 0);
  const dieselConsumedLiters = Math.max(0, Number(item.dieselConsumedLiters ?? prev?.dieselConsumedLiters ?? 0) || 0);
  let dieselRatePerLiter = Math.max(0, Number(item.dieselRatePerLiter ?? prev?.dieselRatePerLiter ?? 0) || 0);
  let dieselPurchaseCost = Math.max(0, Number(item.dieselPurchaseCost ?? prev?.dieselPurchaseCost ?? 0) || 0);

  if (dieselPurchaseCost === 0 && dieselPurchasedLiters > 0 && dieselRatePerLiter > 0) {
    dieselPurchaseCost = Number((dieselPurchasedLiters * dieselRatePerLiter).toFixed(2));
  } else if (dieselRatePerLiter === 0 && dieselPurchasedLiters > 0 && dieselPurchaseCost > 0) {
    dieselRatePerLiter = Number((dieselPurchaseCost / dieselPurchasedLiters).toFixed(2));
  }

  const referenceNo = String(item.referenceNo ?? prev?.referenceNo ?? '').trim();
  const notes = String(item.notes ?? prev?.notes ?? '').trim();

  if (prev?.id || numericId > 0) {
    const targetId = prev?.id || numericId;
    const res = await pool.query(
      `INSERT INTO public."PowerConsumption" (
         id, "clientId", date, "flockId", "flockName",
         "solarProducedUnits", "solarConsumedUnits", "gridConsumedUnits", "unitRatePkr", "gridUnitRatePkr",
         "dieselPurchasedLiters", "dieselConsumedLiters", "dieselRatePerLiter", "dieselPurchaseCost",
         "referenceNo", notes, "createdAt", "updatedAt"
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW(),NOW())
       ON CONFLICT (id) DO UPDATE SET
         "clientId" = COALESCE(EXCLUDED."clientId", public."PowerConsumption"."clientId"),
         date = EXCLUDED.date,
         "flockId" = EXCLUDED."flockId",
         "flockName" = EXCLUDED."flockName",
         "solarProducedUnits" = EXCLUDED."solarProducedUnits",
         "solarConsumedUnits" = EXCLUDED."solarConsumedUnits",
         "gridConsumedUnits" = EXCLUDED."gridConsumedUnits",
         "unitRatePkr" = EXCLUDED."unitRatePkr",
         "gridUnitRatePkr" = EXCLUDED."gridUnitRatePkr",
         "dieselPurchasedLiters" = EXCLUDED."dieselPurchasedLiters",
         "dieselConsumedLiters" = EXCLUDED."dieselConsumedLiters",
         "dieselRatePerLiter" = EXCLUDED."dieselRatePerLiter",
         "dieselPurchaseCost" = EXCLUDED."dieselPurchaseCost",
         "referenceNo" = EXCLUDED."referenceNo",
         notes = EXCLUDED.notes,
         "updatedAt" = NOW()
       RETURNING *`,
      [
        targetId,
        clientId || prev?.clientId || null,
        dateStr,
        fid,
        fName,
        solarProducedUnits,
        solarConsumedUnits,
        gridConsumedUnits,
        unitRatePkr,
        gridUnitRatePkr,
        dieselPurchasedLiters,
        dieselConsumedLiters,
        dieselRatePerLiter,
        dieselPurchaseCost,
        referenceNo,
        notes,
      ]
    );
    await alignSequence('PowerConsumption');
    return normalizePowerRow(res.rows[0]);
  }

  const res = await pool.query(
    `INSERT INTO public."PowerConsumption" (
       "clientId", date, "flockId", "flockName",
       "solarProducedUnits", "solarConsumedUnits", "gridConsumedUnits", "unitRatePkr", "gridUnitRatePkr",
       "dieselPurchasedLiters", "dieselConsumedLiters", "dieselRatePerLiter", "dieselPurchaseCost",
       "referenceNo", notes, "createdAt", "updatedAt"
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NOW(),NOW())
     RETURNING *`,
    [
      clientId,
      dateStr,
      fid,
      fName,
      solarProducedUnits,
      solarConsumedUnits,
      gridConsumedUnits,
      unitRatePkr,
      gridUnitRatePkr,
      dieselPurchasedLiters,
      dieselConsumedLiters,
      dieselRatePerLiter,
      dieselPurchaseCost,
      referenceNo,
      notes,
    ]
  );
  return normalizePowerRow(res.rows[0]);
}

export async function deletePowerConsumption(idOrClient: number | string) {
  const num = safePgInt(idOrClient);
  if (num > 0) {
    await pool.query(
      'DELETE FROM public."PowerConsumption" WHERE id = $1 OR "clientId" = $2',
      [num, String(idOrClient)]
    );
  } else {
    await pool.query(
      'DELETE FROM public."PowerConsumption" WHERE "clientId" = $1',
      [String(idOrClient)]
    );
  }
}

// ==========================================
// FEED DISTRIBUTORS & FEED LEDGER
// ==========================================
function normalizeFeedDistributorRow(r: any) {
  const fid = Number(r.flockId ?? 10);
  return {
    id: r.id,
    name: r.name,
    accountCode: r.accountCode || '',
    accountTitle: r.accountTitle || '',
    contactPerson: r.contactPerson || '',
    phone: r.phone || '',
    address: r.address || '',
    flockId: String(fid),
    flockName: r.flockName || flockNameForId(fid),
    openingBalance: Number(r.openingBalance || 0),
    notes: r.notes || '',
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
  };
}

export async function fetchAllFeedDistributors() {
  const res = await pool.query('SELECT * FROM public."FeedDistributor" ORDER BY "createdAt" ASC, name ASC');
  return res.rows.map(normalizeFeedDistributorRow);
}

export async function upsertFeedDistributor(
  d: any,
  explicitId?: string,
  options?: { createOnly?: boolean }
) {
  const id = String(explicitId || d.id || `dist-${Date.now()}`);
  const prevRes = await pool.query('SELECT * FROM public."FeedDistributor" WHERE id = $1 LIMIT 1', [id]);
  const prev = prevRes.rows[0] || null;
  if (prev && options?.createOnly) {
    throw new CreateOnlyConflictError(
      'Forbidden: Only Super Administrators can modify existing feed distributor accounts.'
    );
  }
  const prevData = prev || {};
  const fid = flockIdFromInput(d.flockId ?? prevData.flockId ?? 10, d.flockName ?? prevData.flockName);
  const res = await pool.query(
    `INSERT INTO public."FeedDistributor" (
       id, name, "accountCode", "accountTitle", "contactPerson", phone, address, "flockId", "flockName", "openingBalance", notes, "createdAt", "updatedAt"
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),NOW())
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name,
       "accountCode" = EXCLUDED."accountCode",
       "accountTitle" = EXCLUDED."accountTitle",
       "contactPerson" = EXCLUDED."contactPerson",
       phone = EXCLUDED.phone,
       address = EXCLUDED.address,
       "flockId" = EXCLUDED."flockId",
       "flockName" = EXCLUDED."flockName",
       "openingBalance" = EXCLUDED."openingBalance",
       notes = EXCLUDED.notes,
       "updatedAt" = NOW()
     RETURNING *`,
    [
      id,
      String(d.name ?? prevData.name ?? 'Feed Distributor').trim(),
      String(d.accountCode ?? prevData.accountCode ?? '').trim(),
      String(d.accountTitle ?? prevData.accountTitle ?? '').trim(),
      String(d.contactPerson ?? prevData.contactPerson ?? '').trim(),
      String(d.phone ?? prevData.phone ?? '').trim(),
      String(d.address ?? prevData.address ?? '').trim(),
      fid,
      String(d.flockName ?? prevData.flockName ?? flockNameForId(fid)),
      Number(d.openingBalance ?? prevData.openingBalance ?? 0) || 0,
      String(d.notes ?? prevData.notes ?? '').trim(),
    ]
  );
  return normalizeFeedDistributorRow(res.rows[0]);
}

export async function deleteFeedDistributor(id: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM public."FeedLedger" WHERE "distributorId" = $1', [id]);
    await client.query('DELETE FROM public."FeedDistributor" WHERE id = $1', [id]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

function normalizeFeedLedgerRow(r: any) {
  const fid = Number(r.flockId ?? 10);
  return {
    id: r.clientId || String(r.id),
    trackingId: Number(r.id) || undefined,
    srNo: r.srNo !== null && r.srNo !== undefined ? Number(r.srNo) : undefined,
    distributorId: r.distributorId,
    distributorName: r.distributorName,
    flockId: String(fid),
    flockName: r.flockName || flockNameForId(fid),
    date: String(r.date || new Date().toISOString()).split('T')[0],
    voucherNo: r.voucherNo || '',
    vehicleNo: r.vehicleNo || '',
    entryType: r.entryType || 'credit_purchase',
    paymentBasis: r.paymentBasis || 'Credit',
    description: r.description || '',
    subParty: r.subParty || '',
    qty: Number(r.qty || 0),
    rate: Number(r.rate || 0),
    amount: Number(r.amount || 0),
    discount: Number(r.discount || 0),
    freight: Number(r.freight || 0),
    addition: Number(r.addition || 0),
    debit: Number(r.debit || 0),
    credit: Number(r.credit || 0),
    notes: r.notes || '',
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
  };
}

export async function fetchAllFeedLedger() {
  const res = await pool.query(
    'SELECT * FROM public."FeedLedger" ORDER BY date ASC, COALESCE("srNo", id) ASC, id ASC'
  );
  return res.rows.map(normalizeFeedLedgerRow);
}

export async function upsertFeedLedgerEntry(
  entry: any,
  explicitId?: number | string,
  options?: { createOnly?: boolean }
) {
  const rawLookup = explicitId ?? entry.trackingId ?? entry.id;
  const numericId = safePgInt(rawLookup);
  const clientId = entry.clientId
    ? String(entry.clientId)
    : numericId === 0 && rawLookup
    ? String(rawLookup)
    : `fl-${Date.now()}`;

  let prev: any = null;
  if (numericId > 0) {
    const r = await pool.query('SELECT * FROM public."FeedLedger" WHERE id = $1 LIMIT 1', [numericId]);
    prev = r.rows[0] || null;
  }
  if (!prev && clientId) {
    const r = await pool.query('SELECT * FROM public."FeedLedger" WHERE "clientId" = $1 LIMIT 1', [clientId]);
    prev = r.rows[0] || null;
  }

  if (prev && options?.createOnly) {
    throw new CreateOnlyConflictError(
      'Forbidden: Only Super Administrators can modify existing feed ledger entries.'
    );
  }

  const fid = flockIdFromInput(entry.flockId ?? prev?.flockId ?? 10, entry.flockName ?? prev?.flockName);
  const fName = String(entry.flockName ?? prev?.flockName ?? flockNameForId(fid));
  const dateStr = String(entry.date ?? prev?.date ?? new Date().toISOString().slice(0, 10)).split('T')[0];

  const distributorId = String(entry.distributorId ?? prev?.distributorId ?? 'dist-mukhtar-feeds');
  const distributorName = String(entry.distributorName ?? prev?.distributorName ?? 'Mukhtar Feeds').trim();
  const entryType = String(entry.entryType ?? prev?.entryType ?? 'credit_purchase');
  const paymentBasis = String(
    entry.paymentBasis ??
      prev?.paymentBasis ??
      (entryType === 'payment' ? 'Payment' : entryType === 'cash_purchase' || entryType === 'freight' ? 'Cash' : 'Credit')
  );

  const qty = Math.max(0, Number(entry.qty ?? prev?.qty ?? 0) || 0);
  const rate = Math.max(0, Number(entry.rate ?? prev?.rate ?? 0) || 0);
  const amount = Math.max(0, Number(entry.amount ?? prev?.amount ?? qty * rate) || 0);
  const discount = Math.max(0, Number(entry.discount ?? prev?.discount ?? 0) || 0);
  const freight = Math.max(0, Number(entry.freight ?? prev?.freight ?? 0) || 0);
  const addition = Math.max(0, Number(entry.addition ?? prev?.addition ?? 0) || 0);
  const debit = Math.max(0, Number(entry.debit ?? prev?.debit ?? 0) || 0);
  const credit = Math.max(0, Number(entry.credit ?? prev?.credit ?? 0) || 0);

  const voucherNo = String(entry.voucherNo ?? prev?.voucherNo ?? '').trim();
  const vehicleNo = String(entry.vehicleNo ?? prev?.vehicleNo ?? '').trim();
  const description = String(entry.description ?? prev?.description ?? '').trim();
  const subParty = String(entry.subParty ?? prev?.subParty ?? '').trim();
  const notes = String(entry.notes ?? prev?.notes ?? '').trim();

  if (prev?.id || numericId > 0) {
    const targetId = prev?.id || numericId;
    const res = await pool.query(
      `INSERT INTO public."FeedLedger" (
         id, "clientId", "srNo", "distributorId", "distributorName", "flockId", "flockName",
         date, "voucherNo", "vehicleNo", "entryType", "paymentBasis", description, "subParty",
         qty, rate, amount, discount, freight, addition, debit, credit, notes, "createdAt", "updatedAt"
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,NOW(),NOW())
       ON CONFLICT (id) DO UPDATE SET
         "distributorId" = EXCLUDED."distributorId",
         "distributorName" = EXCLUDED."distributorName",
         "flockId" = EXCLUDED."flockId",
         "flockName" = EXCLUDED."flockName",
         date = EXCLUDED.date,
         "voucherNo" = EXCLUDED."voucherNo",
         "vehicleNo" = EXCLUDED."vehicleNo",
         "entryType" = EXCLUDED."entryType",
         "paymentBasis" = EXCLUDED."paymentBasis",
         description = EXCLUDED.description,
         "subParty" = EXCLUDED."subParty",
         qty = EXCLUDED.qty,
         rate = EXCLUDED.rate,
         amount = EXCLUDED.amount,
         discount = EXCLUDED.discount,
         freight = EXCLUDED.freight,
         addition = EXCLUDED.addition,
         debit = EXCLUDED.debit,
         credit = EXCLUDED.credit,
         notes = EXCLUDED.notes,
         "updatedAt" = NOW()
       RETURNING *`,
      [
        targetId,
        prev?.clientId || clientId,
        entry.srNo ?? prev?.srNo ?? null,
        distributorId,
        distributorName,
        fid,
        fName,
        dateStr,
        voucherNo,
        vehicleNo,
        entryType,
        paymentBasis,
        description,
        subParty,
        qty,
        rate,
        amount,
        discount,
        freight,
        addition,
        debit,
        credit,
        notes,
      ]
    );
    await alignSequence('FeedLedger');
    return normalizeFeedLedgerRow(res.rows[0]);
  }

  const maxSrRes = await pool.query(
    'SELECT COALESCE(MAX("srNo"), COUNT(*))::int AS next_sr FROM public."FeedLedger" WHERE "distributorId" = $1',
    [distributorId]
  );
  const nextSr = (Number(maxSrRes.rows[0]?.next_sr) || 0) + 1;

  const res = await pool.query(
    `INSERT INTO public."FeedLedger" (
       "clientId", "srNo", "distributorId", "distributorName", "flockId", "flockName",
       date, "voucherNo", "vehicleNo", "entryType", "paymentBasis", description, "subParty",
       qty, rate, amount, discount, freight, addition, debit, credit, notes, "createdAt", "updatedAt"
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,NOW(),NOW())
     RETURNING *`,
    [
      clientId,
      entry.srNo ?? nextSr,
      distributorId,
      distributorName,
      fid,
      fName,
      dateStr,
      voucherNo,
      vehicleNo,
      entryType,
      paymentBasis,
      description,
      subParty,
      qty,
      rate,
      amount,
      discount,
      freight,
      addition,
      debit,
      credit,
      notes,
    ]
  );
  return normalizeFeedLedgerRow(res.rows[0]);
}

export async function deleteFeedLedgerEntry(idOrClient: number | string) {
  const num = safePgInt(idOrClient);
  if (num > 0) {
    await pool.query(
      'DELETE FROM public."FeedLedger" WHERE id = $1 OR "clientId" = $2',
      [num, String(idOrClient)]
    );
  } else {
    await pool.query(
      'DELETE FROM public."FeedLedger" WHERE "clientId" = $1',
      [String(idOrClient)]
    );
  }
}

// ==========================================
// PARTNERS & PARTNER LEDGER
// ==========================================
function normalizePartnerRow(r: any) {
  return {
    id: r.id,
    name: r.name,
    phone: r.phone || '',
    email: r.email || '',
    sharePercent: Number(r.sharePercent || 0),
    initialInvestment: Number(r.initialInvestment || 0),
    openingDate: String(r.openingDate || new Date().toISOString().slice(0, 10)).split('T')[0],
    status: (r.status === 'Inactive' ? 'Inactive' : 'Active') as 'Active' | 'Inactive',
    notes: r.notes || '',
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
  };
}

export async function fetchAllPartners() {
  const res = await pool.query('SELECT * FROM public."Partner" ORDER BY "createdAt" ASC, name ASC');
  return res.rows.map(normalizePartnerRow);
}

export async function upsertPartner(
  p: any,
  explicitId?: string,
  options?: { createOnly?: boolean }
) {
  const id = String(explicitId || p.id || `partner-${Date.now()}`);
  const prevRes = await pool.query('SELECT * FROM public."Partner" WHERE id = $1 LIMIT 1', [id]);
  const prev = prevRes.rows[0] || null;
  if (prev && options?.createOnly) {
    throw new CreateOnlyConflictError(
      'Forbidden: Only Super Administrators can modify existing partner profiles.'
    );
  }
  const prevData = prev || {};
  const openingDate = String(p.openingDate ?? prevData.openingDate ?? new Date().toISOString().slice(0, 10)).split('T')[0];

  const res = await pool.query(
    `INSERT INTO public."Partner" (
       id, name, phone, email, "sharePercent", "initialInvestment", "openingDate", status, notes, "createdAt", "updatedAt"
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW(),NOW())
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name,
       phone = EXCLUDED.phone,
       email = EXCLUDED.email,
       "sharePercent" = EXCLUDED."sharePercent",
       "initialInvestment" = EXCLUDED."initialInvestment",
       "openingDate" = EXCLUDED."openingDate",
       status = EXCLUDED.status,
       notes = EXCLUDED.notes,
       "updatedAt" = NOW()
     RETURNING *`,
    [
      id,
      String(p.name ?? prevData.name ?? 'Partner').trim(),
      String(p.phone ?? prevData.phone ?? '').trim(),
      String(p.email ?? prevData.email ?? '').trim(),
      Math.max(0, Number(p.sharePercent ?? prevData.sharePercent ?? 0) || 0),
      Math.max(0, Number(p.initialInvestment ?? prevData.initialInvestment ?? 0) || 0),
      openingDate,
      p.status === 'Inactive' ? 'Inactive' : 'Active',
      String(p.notes ?? prevData.notes ?? '').trim(),
    ]
  );
  return normalizePartnerRow(res.rows[0]);
}

export async function deletePartner(id: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM public."PartnerLedger" WHERE "partnerId" = $1', [id]);
    await client.query('DELETE FROM public."Partner" WHERE id = $1', [id]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

function normalizePartnerLedgerRow(r: any) {
  return {
    id: r.clientId || String(r.id),
    trackingId: Number(r.id) || undefined,
    partnerId: r.partnerId,
    partnerName: r.partnerName,
    date: String(r.date || new Date().toISOString().slice(0, 10)).split('T')[0],
    entryType: r.entryType === 'cash_out' ? 'cash_out' : 'cash_in',
    amount: Number(r.amount || 0),
    paymentMode: r.paymentMode || 'Cash',
    bankName: r.bankName || '',
    voucherNo: r.voucherNo || '',
    description: r.description || '',
    notes: r.notes || '',
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
  };
}

export async function fetchAllPartnerLedger() {
  const res = await pool.query(
    'SELECT * FROM public."PartnerLedger" ORDER BY date ASC, id ASC'
  );
  return res.rows.map(normalizePartnerLedgerRow);
}

export async function upsertPartnerLedgerEntry(
  entry: any,
  explicitId?: number | string,
  options?: { createOnly?: boolean }
) {
  const rawLookup = explicitId ?? entry.trackingId ?? entry.id;
  const numericId = safePgInt(rawLookup);
  const clientId = entry.clientId
    ? String(entry.clientId)
    : numericId === 0 && rawLookup
    ? String(rawLookup)
    : `pl-${Date.now()}`;

  let prev: any = null;
  if (numericId > 0) {
    const r = await pool.query('SELECT * FROM public."PartnerLedger" WHERE id = $1 LIMIT 1', [numericId]);
    prev = r.rows[0] || null;
  }
  if (!prev && clientId) {
    const r = await pool.query('SELECT * FROM public."PartnerLedger" WHERE "clientId" = $1 LIMIT 1', [clientId]);
    prev = r.rows[0] || null;
  }

  if (prev && options?.createOnly) {
    throw new CreateOnlyConflictError(
      'Forbidden: Only Super Administrators can modify existing partner ledger entries.'
    );
  }

  const partnerId = String(entry.partnerId ?? prev?.partnerId ?? '').trim();
  const partnerName = String(entry.partnerName ?? prev?.partnerName ?? '').trim();
  const dateStr = String(entry.date ?? prev?.date ?? new Date().toISOString().slice(0, 10)).split('T')[0];
  const entryType = (entry.entryType ?? prev?.entryType) === 'cash_out' ? 'cash_out' : 'cash_in';
  const amount = Math.max(0, Number(entry.amount ?? prev?.amount ?? 0) || 0);
  const paymentMode = String(entry.paymentMode ?? prev?.paymentMode ?? 'Cash').trim();
  const bankName = String(entry.bankName ?? prev?.bankName ?? '').trim();
  const voucherNo = String(entry.voucherNo ?? prev?.voucherNo ?? '').trim();
  const description = String(entry.description ?? prev?.description ?? '').trim();
  const notes = String(entry.notes ?? prev?.notes ?? '').trim();

  if (prev?.id || numericId > 0) {
    const targetId = prev?.id || numericId;
    const res = await pool.query(
      `INSERT INTO public."PartnerLedger" (
         id, "clientId", "partnerId", "partnerName", date, "entryType", amount, "paymentMode", "bankName", "voucherNo", description, notes, "createdAt", "updatedAt"
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW(),NOW())
       ON CONFLICT (id) DO UPDATE SET
         "partnerId" = EXCLUDED."partnerId",
         "partnerName" = EXCLUDED."partnerName",
         date = EXCLUDED.date,
         "entryType" = EXCLUDED."entryType",
         amount = EXCLUDED.amount,
         "paymentMode" = EXCLUDED."paymentMode",
         "bankName" = EXCLUDED."bankName",
         "voucherNo" = EXCLUDED."voucherNo",
         description = EXCLUDED.description,
         notes = EXCLUDED.notes,
         "updatedAt" = NOW()
       RETURNING *`,
      [
        targetId,
        prev?.clientId || clientId,
        partnerId,
        partnerName,
        dateStr,
        entryType,
        amount,
        paymentMode,
        bankName,
        voucherNo,
        description,
        notes,
      ]
    );
    await alignSequence('PartnerLedger');
    return normalizePartnerLedgerRow(res.rows[0]);
  }

  const res = await pool.query(
    `INSERT INTO public."PartnerLedger" (
       "clientId", "partnerId", "partnerName", date, "entryType", amount, "paymentMode", "bankName", "voucherNo", description, notes, "createdAt", "updatedAt"
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),NOW())
     RETURNING *`,
    [
      clientId,
      partnerId,
      partnerName,
      dateStr,
      entryType,
      amount,
      paymentMode,
      bankName,
      voucherNo,
      description,
      notes,
    ]
  );
  return normalizePartnerLedgerRow(res.rows[0]);
}

export async function deletePartnerLedgerEntry(idOrClient: number | string) {
  const num = safePgInt(idOrClient);
  if (num > 0) {
    await pool.query(
      'DELETE FROM public."PartnerLedger" WHERE id = $1 OR "clientId" = $2',
      [num, String(idOrClient)]
    );
  } else {
    await pool.query(
      'DELETE FROM public."PartnerLedger" WHERE "clientId" = $1',
      [String(idOrClient)]
    );
  }
}


