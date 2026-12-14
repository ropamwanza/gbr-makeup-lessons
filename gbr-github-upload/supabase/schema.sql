-- GBR — On and Off Campus Makeup Lessons
-- Supabase / PostgreSQL Schema with Row Level Security (RLS)
-- Run this script in the Supabase SQL Editor when deploying with Supabase PostgreSQL.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Single Administrator Account (No public admin registration allowed)
CREATE TABLE IF NOT EXISTS admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Packages Configuration (A, B, C, and optional D Add-On)
CREATE TABLE IF NOT EXISTS packages (
  code TEXT PRIMARY KEY, -- 'A', 'B', 'C', 'D'
  name TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  description TEXT NOT NULL,
  price_usd NUMERIC(10, 2) NOT NULL,
  returning_price_usd NUMERIC(10, 2), -- Used for Package A returning students ($25)
  includes_kit BOOLEAN NOT NULL DEFAULT FALSE,
  in_class_products_note TEXT,
  is_addon BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Website & Class Settings (single row id = 1)
CREATE TABLE IF NOT EXISTS site_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  business_name TEXT NOT NULL DEFAULT 'GBR',
  tagline TEXT NOT NULL DEFAULT 'On and Off Campus Makeup Lessons',
  registration_month TEXT NOT NULL DEFAULT 'January 2027',
  commencement_date TEXT NOT NULL DEFAULT '16 January 2027',
  registrations_open BOOLEAN NOT NULL DEFAULT TRUE,
  on_campus_details TEXT NOT NULL DEFAULT 'On-campus group sessions held at the designated campus venue. Exact room and session reminders are shared with confirmed students prior to commencement.',
  off_campus_details TEXT NOT NULL DEFAULT 'Off-campus sessions held at the designated GBR off-campus studio location. Exact address and arrival details are shared with confirmed students prior to commencement.',
  whatsapp_number TEXT NOT NULL DEFAULT '+263 777 731 764',
  whatsapp_link TEXT NOT NULL DEFAULT 'https://wa.me/263777731764',
  admin_email TEXT NOT NULL DEFAULT 'mwanzaropafadzo@gmail.com',
  ecocash_merchant_name TEXT NOT NULL DEFAULT 'GBR Makeup Lessons',
  ecocash_number TEXT NOT NULL DEFAULT 'Configure EcoCash Number in Admin Settings',
  ecocash_merchant_code TEXT NOT NULL DEFAULT '',
  ecocash_instructions TEXT NOT NULL DEFAULT 'Dial *151# or open your EcoCash app, select Pay Merchant / Send Money, enter the exact Total Student Payment (including the EcoCash transaction fee) shown below, and include your Registration Reference. Never share your EcoCash PIN with anyone.',
  payment_balance_instructions TEXT NOT NULL DEFAULT 'The remaining 50% balance is payable according to GBR''s monthly payment arrangements prior to or during classes.',
  announcement_banner TEXT NOT NULL DEFAULT '',
  ecocash_fee_method TEXT NOT NULL DEFAULT 'gross_up_percentage', -- 'additive_percentage' | 'gross_up_percentage' | 'fixed_bracket' | 'manual_unconfigured'
  ecocash_fee_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  ecocash_fee_source_note TEXT NOT NULL DEFAULT 'Pre-loaded reference from EcoCash Zimbabwe USD Merchant tariffs (ecocash.co.zw): $0-$5.00 Free; $5.01-$200.00 2.0% EcoCash + 2.0% IMTT (4.0%); $200.01-$1,000.00 2.1% EcoCash + 2.0% IMTT (4.1%). Administrator must verify and confirm against live EcoCash merchant terms.',
  ecocash_fee_brackets_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  faqs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Students Table (tracks returning status and kit receipt cleanly)
CREATE TABLE IF NOT EXISTS students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT NOT NULL,
  has_received_kit BOOLEAN NOT NULL DEFAULT FALSE,
  kit_received_at TIMESTAMPTZ,
  override_charge_kit_again BOOLEAN NOT NULL DEFAULT FALSE,
  skin_complexion TEXT NOT NULL,
  skin_undertone TEXT NOT NULL,
  skin_type TEXT NOT NULL,
  skin_photo_path TEXT,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Monthly Registrations Table
CREATE TABLE IF NOT EXISTS registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_ref TEXT UNIQUE NOT NULL,
  access_token TEXT NOT NULL, -- Scoped secret token so only the student (with link) or admin can download receipt/upload proof
  idempotency_key TEXT UNIQUE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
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
  payment_status TEXT NOT NULL DEFAULT 'Registration Confirmed - Awaiting Payment',
  skin_complexion TEXT NOT NULL,
  skin_undertone TEXT NOT NULL,
  skin_type TEXT NOT NULL,
  skin_photo_path TEXT,
  notes TEXT DEFAULT '',
  pdf_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Payments & EcoCash Reconciliation Table
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  payment_reference TEXT UNIQUE NOT NULL,
  payment_type TEXT NOT NULL DEFAULT 'deposit', -- 'deposit' | 'balance' | 'additional'
  payment_method TEXT NOT NULL, -- 'EcoCash' | 'Paynow' | 'Manual'
  expected_net_amount NUMERIC(10, 2) NOT NULL,
  transaction_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
  expected_total_paid NUMERIC(10, 2) NOT NULL,
  actual_amount_received NUMERIC(10, 2),
  proof_file_path TEXT,
  sender_phone TEXT,
  external_reference TEXT,
  paynow_poll_url TEXT,
  status TEXT NOT NULL DEFAULT 'Awaiting Proof', -- 'Awaiting Proof' | 'Pending Verification' | 'Verified' | 'Rejected'
  rejection_reason TEXT,
  reconciliation_notes TEXT,
  verified_by TEXT,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Email Delivery Logs (tracks both student & admin emails + retry capability)
CREATE TABLE IF NOT EXISTS email_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  recipient_type TEXT NOT NULL CHECK (recipient_type IN ('student', 'admin')),
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  provider TEXT NOT NULL, -- 'resend' | 'smtp' | 'none'
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'not_configured')),
  provider_message_id TEXT,
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast searching in Admin Dashboard
CREATE INDEX IF NOT EXISTS idx_students_email ON students(email);
CREATE INDEX IF NOT EXISTS idx_registrations_ref ON registrations(registration_ref);
CREATE INDEX IF NOT EXISTS idx_registrations_student_id ON registrations(student_id);
CREATE INDEX IF NOT EXISTS idx_payments_reg_id ON payments(registration_id);
CREATE INDEX IF NOT EXISTS idx_email_logs_reg_id ON email_logs(registration_id);

-- Row Level Security (RLS): Restrict all direct public/anon access.
-- Backend uses SUPABASE_SERVICE_ROLE_KEY so students cannot access other students' records.
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY;

-- Public read-only access ONLY to non-sensitive catalog & settings tables if queried directly
CREATE POLICY "Public read packages" ON packages FOR SELECT USING (true);
CREATE POLICY "Public read site_settings" ON site_settings FOR SELECT USING (true);
