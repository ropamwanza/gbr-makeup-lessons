const { DatabaseSync } = require('node:sqlite');
const { Pool } = require('pg');
const config = require('../config');

let pgPool = null;
let sqliteDb = null;

const isPostgres = Boolean(config.DATABASE_URL && config.DATABASE_URL.trim());

function toPgPlaceholders(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

function normalizeRow(row) {
  if (!row) return null;
  const out = { ...row };
  const boolCols = [
    'must_change_password',
    'includes_kit',
    'is_addon',
    'is_active',
    'registrations_open',
    'ecocash_fee_confirmed',
    'has_received_kit',
    'override_charge_kit_again',
    'one_on_one_addon',
    'is_returning_student',
    'returning_kit_discount_applied',
    'returning_claim_unverified',
  ];
  for (const col of boolCols) {
    if (col in out && out[col] !== null && out[col] !== undefined) {
      out[col] = Boolean(out[col] === true || out[col] === 1 || out[col] === 'true');
    }
  }
  const numCols = [
    'price_usd',
    'returning_price_usd',
    'base_package_price',
    'addon_price',
    'total_package_price',
    'deposit_required',
    'ecocash_fee',
    'total_deposit_payable',
    'deposit_paid',
    'balance_paid',
    'outstanding_balance',
    'expected_net_amount',
    'transaction_fee',
    'expected_total_paid',
    'actual_amount_received',
  ];
  for (const col of numCols) {
    if (col in out && out[col] !== null && out[col] !== undefined) {
      out[col] = Number(out[col]);
    }
  }
  for (const jsonCol of ['ecocash_fee_brackets_json', 'faqs_json']) {
    if (jsonCol in out && typeof out[jsonCol] === 'string') {
      try {
        out[jsonCol] = JSON.parse(out[jsonCol]);
      } catch {
        out[jsonCol] = [];
      }
    }
  }
  return out;
}

async function initDb() {
  if (isPostgres) {
    pgPool = new Pool({
      connectionString: config.DATABASE_URL,
      ssl: config.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false },
    });
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS admin_users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
        last_login_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS packages (
        code TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        subtitle TEXT NOT NULL,
        description TEXT NOT NULL,
        price_usd NUMERIC(10, 2) NOT NULL,
        returning_price_usd NUMERIC(10, 2),
        includes_kit BOOLEAN NOT NULL DEFAULT FALSE,
        in_class_products_note TEXT,
        is_addon BOOLEAN NOT NULL DEFAULT FALSE,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS site_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        business_name TEXT NOT NULL,
        tagline TEXT NOT NULL,
        registration_month TEXT NOT NULL,
        commencement_date TEXT NOT NULL,
        registrations_open BOOLEAN NOT NULL DEFAULT TRUE,
        on_campus_details TEXT NOT NULL,
        off_campus_details TEXT NOT NULL,
        whatsapp_number TEXT NOT NULL,
        whatsapp_link TEXT NOT NULL,
        admin_email TEXT NOT NULL,
        ecocash_merchant_name TEXT NOT NULL,
        ecocash_number TEXT NOT NULL,
        ecocash_merchant_code TEXT NOT NULL DEFAULT '',
        ecocash_instructions TEXT NOT NULL,
        payment_balance_instructions TEXT NOT NULL,
        announcement_banner TEXT NOT NULL DEFAULT '',
        ecocash_fee_method TEXT NOT NULL DEFAULT 'gross_up_percentage',
        ecocash_fee_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
        ecocash_fee_source_note TEXT NOT NULL,
        ecocash_fee_brackets_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        faqs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS students (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        phone TEXT NOT NULL,
        has_received_kit BOOLEAN NOT NULL DEFAULT FALSE,
        kit_received_at TEXT,
        override_charge_kit_again BOOLEAN NOT NULL DEFAULT FALSE,
        skin_complexion TEXT NOT NULL,
        skin_undertone TEXT NOT NULL,
        skin_type TEXT NOT NULL,
        skin_photo_path TEXT,
        notes TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS registrations (
        id TEXT PRIMARY KEY,
        registration_ref TEXT UNIQUE NOT NULL,
        access_token TEXT NOT NULL,
        idempotency_key TEXT UNIQUE,
        student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        registration_month TEXT NOT NULL,
        commencement_date TEXT NOT NULL,
        campus_option TEXT NOT NULL CHECK (campus_option IN ('On Campus', 'Off Campus')),
        package_code TEXT NOT NULL REFERENCES packages(code),
        package_name TEXT NOT NULL,
        one_on_one_addon BOOLEAN NOT NULL DEFAULT FALSE,
        is_returning_student BOOLEAN NOT NULL DEFAULT FALSE,
        returning_kit_discount_applied BOOLEAN NOT NULL DEFAULT FALSE,
        returning_claim_unverified BOOLEAN NOT NULL DEFAULT FALSE,
        base_package_price NUMERIC(10, 2) NOT NULL,
        addon_price NUMERIC(10, 2) NOT NULL DEFAULT 0,
        total_package_price NUMERIC(10, 2) NOT NULL,
        deposit_required NUMERIC(10, 2) NOT NULL,
        ecocash_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
        total_deposit_payable NUMERIC(10, 2) NOT NULL,
        deposit_paid NUMERIC(10, 2) NOT NULL DEFAULT 0,
        balance_paid NUMERIC(10, 2) NOT NULL DEFAULT 0,
        outstanding_balance NUMERIC(10, 2) NOT NULL,
        payment_method TEXT NOT NULL DEFAULT 'EcoCash',
        payment_status TEXT NOT NULL,
        skin_complexion TEXT NOT NULL,
        skin_undertone TEXT NOT NULL,
        skin_type TEXT NOT NULL,
        skin_photo_path TEXT,
        notes TEXT DEFAULT '',
        pdf_path TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY,
        registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
        payment_reference TEXT UNIQUE NOT NULL,
        payment_type TEXT NOT NULL DEFAULT 'deposit',
        payment_method TEXT NOT NULL,
        expected_net_amount NUMERIC(10, 2) NOT NULL,
        transaction_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
        expected_total_paid NUMERIC(10, 2) NOT NULL,
        actual_amount_received NUMERIC(10, 2),
        proof_file_path TEXT,
        sender_phone TEXT,
        external_reference TEXT,
        paynow_poll_url TEXT,
        status TEXT NOT NULL DEFAULT 'Awaiting Proof',
        rejection_reason TEXT,
        reconciliation_notes TEXT,
        verified_by TEXT,
        verified_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS email_logs (
        id TEXT PRIMARY KEY,
        registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
        recipient_type TEXT NOT NULL CHECK (recipient_type IN ('student', 'admin')),
        recipient_email TEXT NOT NULL,
        subject TEXT NOT NULL,
        provider TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'not_configured')),
        provider_message_id TEXT,
        error_message TEXT,
        sent_at TEXT,
        created_at TEXT NOT NULL
      );
    `);
    return;
  }

  sqliteDb = new DatabaseSync(config.SQLITE_PATH);
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      must_change_password INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS packages (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      description TEXT NOT NULL,
      price_usd REAL NOT NULL,
      returning_price_usd REAL,
      includes_kit INTEGER NOT NULL DEFAULT 0,
      in_class_products_note TEXT,
      is_addon INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      business_name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      registration_month TEXT NOT NULL,
      commencement_date TEXT NOT NULL,
      registrations_open INTEGER NOT NULL DEFAULT 1,
      on_campus_details TEXT NOT NULL,
      off_campus_details TEXT NOT NULL,
      whatsapp_number TEXT NOT NULL,
      whatsapp_link TEXT NOT NULL,
      admin_email TEXT NOT NULL,
      ecocash_merchant_name TEXT NOT NULL,
      ecocash_number TEXT NOT NULL,
      ecocash_merchant_code TEXT NOT NULL DEFAULT '',
      ecocash_instructions TEXT NOT NULL,
      payment_balance_instructions TEXT NOT NULL,
      announcement_banner TEXT NOT NULL DEFAULT '',
      ecocash_fee_method TEXT NOT NULL DEFAULT 'gross_up_percentage',
      ecocash_fee_confirmed INTEGER NOT NULL DEFAULT 0,
      ecocash_fee_source_note TEXT NOT NULL,
      ecocash_fee_brackets_json TEXT NOT NULL,
      faqs_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT NOT NULL,
      has_received_kit INTEGER NOT NULL DEFAULT 0,
      kit_received_at TEXT,
      override_charge_kit_again INTEGER NOT NULL DEFAULT 0,
      skin_complexion TEXT NOT NULL,
      skin_undertone TEXT NOT NULL,
      skin_type TEXT NOT NULL,
      skin_photo_path TEXT,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS registrations (
      id TEXT PRIMARY KEY,
      registration_ref TEXT UNIQUE NOT NULL,
      access_token TEXT NOT NULL,
      idempotency_key TEXT UNIQUE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      registration_month TEXT NOT NULL,
      commencement_date TEXT NOT NULL,
      campus_option TEXT NOT NULL CHECK (campus_option IN ('On Campus', 'Off Campus')),
      package_code TEXT NOT NULL REFERENCES packages(code),
      package_name TEXT NOT NULL,
      one_on_one_addon INTEGER NOT NULL DEFAULT 0,
      is_returning_student INTEGER NOT NULL DEFAULT 0,
      returning_kit_discount_applied INTEGER NOT NULL DEFAULT 0,
      returning_claim_unverified INTEGER NOT NULL DEFAULT 0,
      base_package_price REAL NOT NULL,
      addon_price REAL NOT NULL DEFAULT 0,
      total_package_price REAL NOT NULL,
      deposit_required REAL NOT NULL,
      ecocash_fee REAL NOT NULL DEFAULT 0,
      total_deposit_payable REAL NOT NULL,
      deposit_paid REAL NOT NULL DEFAULT 0,
      balance_paid REAL NOT NULL DEFAULT 0,
      outstanding_balance REAL NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'EcoCash',
      payment_status TEXT NOT NULL,
      skin_complexion TEXT NOT NULL,
      skin_undertone TEXT NOT NULL,
      skin_type TEXT NOT NULL,
      skin_photo_path TEXT,
      notes TEXT DEFAULT '',
      pdf_path TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
      payment_reference TEXT UNIQUE NOT NULL,
      payment_type TEXT NOT NULL DEFAULT 'deposit',
      payment_method TEXT NOT NULL,
      expected_net_amount REAL NOT NULL,
      transaction_fee REAL NOT NULL DEFAULT 0,
      expected_total_paid REAL NOT NULL,
      actual_amount_received REAL,
      proof_file_path TEXT,
      sender_phone TEXT,
      external_reference TEXT,
      paynow_poll_url TEXT,
      status TEXT NOT NULL DEFAULT 'Awaiting Proof',
      rejection_reason TEXT,
      reconciliation_notes TEXT,
      verified_by TEXT,
      verified_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id TEXT PRIMARY KEY,
      registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
      recipient_type TEXT NOT NULL CHECK (recipient_type IN ('student', 'admin')),
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      provider TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'not_configured')),
      provider_message_id TEXT,
      error_message TEXT,
      sent_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_students_email ON students(email);
    CREATE INDEX IF NOT EXISTS idx_registrations_ref ON registrations(registration_ref);
    CREATE INDEX IF NOT EXISTS idx_registrations_student_id ON registrations(student_id);
    CREATE INDEX IF NOT EXISTS idx_payments_reg_id ON payments(registration_id);
    CREATE INDEX IF NOT EXISTS idx_email_logs_reg_id ON email_logs(registration_id);
  `);
}

function bindParamsForSqlite(params) {
  return params.map((p) => {
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (p === undefined) return null;
    if (p !== null && typeof p === 'object' && !(p instanceof Date)) {
      return JSON.stringify(p);
    }
    if (p instanceof Date) return p.toISOString();
    return p;
  });
}

function bindParamsForPg(params) {
  return params.map((p) => {
    if (p === undefined) return null;
    if (p !== null && typeof p === 'object' && !(p instanceof Date)) {
      return JSON.stringify(p);
    }
    return p;
  });
}

async function queryAll(sql, params = []) {
  if (isPostgres) {
    const res = await pgPool.query(toPgPlaceholders(sql), bindParamsForPg(params));
    return res.rows.map(normalizeRow);
  }
  const stmt = sqliteDb.prepare(sql);
  const rows = stmt.all(...bindParamsForSqlite(params));
  return rows.map(normalizeRow);
}

async function queryOne(sql, params = []) {
  const rows = await queryAll(sql, params);
  return rows[0] || null;
}

async function execute(sql, params = []) {
  if (isPostgres) {
    const res = await pgPool.query(toPgPlaceholders(sql), bindParamsForPg(params));
    return { rowCount: res.rowCount };
  }
  const stmt = sqliteDb.prepare(sql);
  const info = stmt.run(...bindParamsForSqlite(params));
  return { rowCount: info.changes };
}

async function closeDb() {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
}

module.exports = {
  isPostgres,
  initDb,
  queryAll,
  queryOne,
  execute,
  closeDb,
};
