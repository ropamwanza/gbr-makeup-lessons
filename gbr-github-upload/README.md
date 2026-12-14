# GBR — On and Off Campus Makeup Lessons

Full-stack registration, deposit & EcoCash fee calculation, GBR-branded PDF receipt generation, email delivery, and private administrator dashboard for **GBR — On and Off Campus Makeup Lessons**.

## Quick Start (Local Development)

1. Navigate to the project folder:
   ```powershell
   cd C:\Users\mwanz\.gemini\antigravity\scratch\gbr-makeup-lessons
   ```
2. Build the React frontend:
   ```powershell
   npm run build
   ```
3. Start the server:
   ```powershell
   npm run dev
   ```
4. Open `http://localhost:5000` in your browser.

## Initial Administrator Account & Password Change

- **Admin Login URL:** `/admin/login`
- **Admin Email:** `mwanzaropafadzo@gmail.com`
- **Initial Password:** Set in `.env` (`ADMIN_INITIAL_PASSWORD`, currently `GBR@Admin2027!ChangeMe`)

> **Important:** Log in immediately and change your password in **Admin Dashboard → Security**. There is no public admin registration endpoint.

## Required External Credentials for Production

Update `.env` (see `.env.example`) before deploying live:

1. **Email Delivery (Required for automated student & admin PDF emails):**
   - **Option A — Resend:** Supply `RESEND_API_KEY` and a verified `EMAIL_FROM` sender domain.
   - **Option B — SMTP:** Supply `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `EMAIL_FROM`.
   - Until configured, registrations still save and generate downloadable PDFs, and the UI/dashboard honestly reports email delivery as not configured. Failed deliveries are logged and can be retried in the Admin Dashboard.
2. **Supabase PostgreSQL & Private Storage (Recommended for production):**
   - Run `supabase/schema.sql` in your Supabase SQL Editor.
   - Create a private Storage bucket named `gbr-private-uploads`.
   - Supply `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `.env`.
   - When `DATABASE_URL` is blank, the app uses a real local SQLite database (`data/gbr.db`) and private local storage (`data/uploads`, `data/pdfs`).
3. **EcoCash Merchant Details & Fee Schedule:**
   - Log in to **Admin Dashboard → Class, EcoCash & Site Settings**.
   - Enter your live **EcoCash Number / Merchant Code** and verify/confirm the **EcoCash Transaction Fee Brackets** and calculation method (`Gross-up %`, `Additive %`, or `Fixed Bracket`) against your live EcoCash merchant tariff.
4. **Paynow Zimbabwe (Optional):**
   - Supply `PAYNOW_INTEGRATION_ID`, `PAYNOW_INTEGRATION_KEY`, `PAYNOW_RESULT_URL`, and `PAYNOW_RETURN_URL` in `.env` to enable online Paynow checkout alongside EcoCash and manual confirmation.
