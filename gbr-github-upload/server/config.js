const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const ROOT_DIR = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const PDF_DIR = path.join(DATA_DIR, 'pdfs');

for (const dir of [DATA_DIR, UPLOAD_DIR, PDF_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

module.exports = {
  PORT: Number(process.env.PORT) || 5000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  APP_BASE_URL: process.env.APP_BASE_URL || `http://localhost:${Number(process.env.PORT) || 5000}`,
  JWT_SECRET:
    process.env.JWT_SECRET ||
    (process.env.NODE_ENV === 'production'
      ? crypto.randomBytes(32).toString('hex')
      : 'gbr-dev-fallback-secret-change-in-production'),
  ADMIN_EMAIL: (process.env.ADMIN_EMAIL || 'mwanzaropafadzo@gmail.com').toLowerCase().trim(),
  ADMIN_INITIAL_PASSWORD: process.env.ADMIN_INITIAL_PASSWORD || 'GBR@Admin2027!ChangeMe',
  DATABASE_URL: process.env.DATABASE_URL || '',
  SUPABASE_URL: process.env.SUPABASE_URL || '',
  SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY || '',
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  SUPABASE_STORAGE_BUCKET: process.env.SUPABASE_STORAGE_BUCKET || 'gbr-private-uploads',
  RESEND_API_KEY: process.env.RESEND_API_KEY || '',
  EMAIL_FROM: process.env.EMAIL_FROM || 'GBR Makeup Lessons <mwanzaropafadzo@gmail.com>',
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: Number(process.env.SMTP_PORT) || 587,
  SMTP_SECURE: String(process.env.SMTP_SECURE).toLowerCase() === 'true',
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  PAYNOW_INTEGRATION_ID: process.env.PAYNOW_INTEGRATION_ID || '',
  PAYNOW_INTEGRATION_KEY: process.env.PAYNOW_INTEGRATION_KEY || '',
  PAYNOW_RESULT_URL: process.env.PAYNOW_RESULT_URL || '',
  PAYNOW_RETURN_URL: process.env.PAYNOW_RETURN_URL || '',
  ROOT_DIR,
  DATA_DIR,
  UPLOAD_DIR,
  PDF_DIR,
  SQLITE_PATH: path.join(DATA_DIR, 'gbr.db'),
};
