const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const config = require('../config');
const db = require('../db');
const auth = require('../middleware/auth');
const pricing = require('../services/pricing');
const storage = require('../services/storage');
const pdfService = require('../services/pdf');
const emailService = require('../services/email');

const router = express.Router();

// POST /api/admin/login (public login endpoint for the single admin account only)
router.post('/login', async (req, res) => {
  try {
    const ip = req.ip || req.connection?.remoteAddress || 'unknown';
    const limit = auth.checkLoginRateLimit(ip);
    if (!limit.allowed) {
      return res.status(429).json({
        error: `Too many login attempts. Please try again in ${limit.retryAfterSec} seconds.`,
      });
    }

    const email = String(req.body?.email || '').toLowerCase().trim();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    if (email !== config.ADMIN_EMAIL) {
      auth.recordFailedLogin(ip);
      return res.status(401).json({ error: 'Invalid administrator credentials.' });
    }

    const admin = await db.queryOne('SELECT * FROM admin_users WHERE email = ?', [email]);
    if (!admin) {
      auth.recordFailedLogin(ip);
      return res.status(401).json({ error: 'Invalid administrator credentials.' });
    }

    const ok = await bcrypt.compare(password, admin.password_hash);
    if (!ok) {
      auth.recordFailedLogin(ip);
      return res.status(401).json({ error: 'Invalid administrator credentials.' });
    }

    auth.clearLoginAttempts(ip);
    const now = new Date().toISOString();
    await db.execute('UPDATE admin_users SET last_login_at = ?, updated_at = ? WHERE id = ?', [now, now, admin.id]);

    const token = auth.signAdminToken(admin);
    res.json({
      token,
      admin: {
        email: admin.email,
        mustChangePassword: Boolean(admin.must_change_password),
        lastLoginAt: now,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Login failed.' });
  }
});

// Protect all routes below with requireAdmin
router.use(auth.requireAdmin);

router.get('/me', async (req, res) => {
  res.json({
    admin: {
      email: req.admin.email,
      mustChangePassword: Boolean(req.admin.must_change_password),
    },
  });
});

router.post('/change-password', async (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (newPassword.length < 10) {
      return res.status(400).json({ error: 'New password must be at least 10 characters long.' });
    }

    const admin = await db.queryOne('SELECT * FROM admin_users WHERE id = ?', [req.admin.id]);
    const valid = await bcrypt.compare(currentPassword, admin.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const newHash = await bcrypt.hash(newPassword, 12);
    const now = new Date().toISOString();
    await db.execute(
      'UPDATE admin_users SET password_hash = ?, must_change_password = ?, updated_at = ? WHERE id = ?',
      [newHash, false, now, admin.id]
    );

    res.json({ message: 'Administrator password updated successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to update password.' });
  }
});

// GET /api/admin/dashboard
router.get('/dashboard', async (_req, res) => {
  try {
    const settings = await db.queryOne('SELECT * FROM site_settings WHERE id = 1');
    const students = await db.queryAll('SELECT * FROM students');
    const registrations = await db.queryAll('SELECT * FROM registrations ORDER BY created_at DESC');
    const payments = await db.queryAll('SELECT * FROM payments ORDER BY created_at DESC');
    const emailLogs = await db.queryAll('SELECT * FROM email_logs ORDER BY created_at DESC LIMIT 100');
    const packages = await db.queryAll('SELECT * FROM packages ORDER BY sort_order ASC');

    const confirmedStatuses = new Set(['Deposit Verified', 'Fully Paid']);
    const confirmedRegistrations = registrations.filter((r) => confirmedStatuses.has(r.payment_status));
    const pendingPayments = payments.filter((p) => p.status === 'Pending Verification');

    const verifiedDepositsTotal = pricing.round2(
      registrations.reduce((sum, r) => sum + Number(r.deposit_paid || 0), 0)
    );
    const totalMoneyReceived = pricing.round2(
      registrations.reduce((sum, r) => sum + Number(r.deposit_paid || 0) + Number(r.balance_paid || 0), 0)
    );
    const outstandingBalancesTotal = pricing.round2(
      registrations.reduce((sum, r) => sum + Number(r.outstanding_balance || 0), 0)
    );

    const newThisMonth = registrations.filter(
      (r) => r.registration_month === settings?.registration_month
    ).length;

    const failedEmails = emailLogs.filter((e) => e.status === 'failed' || e.status === 'not_configured').length;

    res.json({
      overview: {
        totalRegisteredStudents: students.length,
        totalRegistrations: registrations.length,
        newRegistrations: newThisMonth,
        confirmedStudents: confirmedRegistrations.length,
        pendingPayments: pendingPayments.length,
        verifiedDepositsTotal,
        outstandingBalancesTotal,
        totalMoneyReceived,
        failedEmails,
        ecocashFeeConfirmed: Boolean(settings?.ecocash_fee_confirmed),
      },
      settings,
      packages,
      emailProvider: emailService.getConfiguredProvider(),
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to load dashboard overview.' });
  }
});

// GET /api/admin/registrations
router.get('/registrations', async (req, res) => {
  try {
    const q = String(req.query.q || '').toLowerCase().trim();
    const statusFilter = String(req.query.status || '').trim();
    const campusFilter = String(req.query.campus || '').trim();
    const monthFilter = String(req.query.month || '').trim();
    const returningOnly = req.query.returningOnly === 'true';

    const rows = await db.queryAll(
      `SELECT r.*, s.full_name, s.email, s.phone, s.has_received_kit, s.override_charge_kit_again
       FROM registrations r
       JOIN students s ON s.id = r.student_id
       ORDER BY r.created_at DESC`
    );

    const payments = await db.queryAll('SELECT * FROM payments ORDER BY created_at DESC');
    const emailLogs = await db.queryAll('SELECT * FROM email_logs ORDER BY created_at DESC');

    const paymentsByReg = new Map();
    for (const p of payments) {
      if (!paymentsByReg.has(p.registration_id)) paymentsByReg.set(p.registration_id, []);
      paymentsByReg.get(p.registration_id).push(p);
    }

    const emailsByReg = new Map();
    for (const e of emailLogs) {
      if (!emailsByReg.has(e.registration_id)) emailsByReg.set(e.registration_id, []);
      emailsByReg.get(e.registration_id).push(e);
    }

    const filtered = rows
      .filter((r) => {
        if (q) {
          const hay = `${r.full_name} ${r.email} ${r.phone} ${r.registration_ref}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (statusFilter && r.payment_status !== statusFilter) return false;
        if (campusFilter && r.campus_option !== campusFilter) return false;
        if (monthFilter && r.registration_month !== monthFilter) return false;
        if (returningOnly && !r.is_returning_student) return false;
        return true;
      })
      .map((r) => ({
        ...r,
        payments: paymentsByReg.get(r.id) || [],
        emailLogs: emailsByReg.get(r.id) || [],
      }));

    res.json({ registrations: filtered });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to load student registrations.' });
  }
});

// GET /api/admin/registrations/:id/pdf
router.get('/registrations/:id/pdf', async (req, res) => {
  try {
    const registration = await db.queryOne('SELECT * FROM registrations WHERE id = ?', [req.params.id]);
    if (!registration) return res.status(404).json({ error: 'Registration not found.' });
    const student = await db.queryOne('SELECT * FROM students WHERE id = ?', [registration.student_id]);
    const payments = await db.queryAll('SELECT * FROM payments WHERE registration_id = ? ORDER BY created_at DESC', [
      registration.id,
    ]);
    const settings = await db.queryOne('SELECT * FROM site_settings WHERE id = 1');

    let pdfPath = registration.pdf_path;
    if (!pdfPath || !fs.existsSync(pdfPath)) {
      pdfPath = await pdfService.generateRegistrationPdf({ registration, student, payments, settings });
      await db.execute('UPDATE registrations SET pdf_path = ? WHERE id = ?', [pdfPath, registration.id]);
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${registration.registration_ref}.pdf"`);
    fs.createReadStream(pdfPath).pipe(res);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to download PDF.' });
  }
});

// POST /api/admin/registrations/:id/regenerate-pdf
router.post('/registrations/:id/regenerate-pdf', async (req, res) => {
  try {
    const registration = await db.queryOne('SELECT * FROM registrations WHERE id = ?', [req.params.id]);
    if (!registration) return res.status(404).json({ error: 'Registration not found.' });
    const student = await db.queryOne('SELECT * FROM students WHERE id = ?', [registration.student_id]);
    const payments = await db.queryAll('SELECT * FROM payments WHERE registration_id = ? ORDER BY created_at DESC', [
      registration.id,
    ]);
    const settings = await db.queryOne('SELECT * FROM site_settings WHERE id = 1');

    const pdfPath = await pdfService.generateRegistrationPdf({ registration, student, payments, settings });
    await db.execute('UPDATE registrations SET pdf_path = ?, updated_at = ? WHERE id = ?', [
      pdfPath,
      new Date().toISOString(),
      registration.id,
    ]);

    res.json({ message: 'PDF receipt regenerated.', pdfPath });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to regenerate PDF.' });
  }
});

// GET /api/admin/files/view?path=...
router.get('/files/view', async (req, res) => {
  try {
    const filePath = String(req.query.path || '');
    if (!filePath) return res.status(400).json({ error: 'File path is required.' });
    const file = await storage.readPrivateFile(filePath);
    if (!file) return res.status(404).json({ error: 'File not found.' });
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${file.filename}"`);
    res.send(file.buffer);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Unable to load file.' });
  }
});

// PATCH /api/admin/students/:id
router.patch('/students/:id', async (req, res) => {
  try {
    const student = await db.queryOne('SELECT * FROM students WHERE id = ?', [req.params.id]);
    if (!student) return res.status(404).json({ error: 'Student not found.' });

    const hasReceivedKit =
      req.body.hasReceivedKit !== undefined ? Boolean(req.body.hasReceivedKit) : student.has_received_kit;
    const overrideChargeKitAgain =
      req.body.overrideChargeKitAgain !== undefined
        ? Boolean(req.body.overrideChargeKitAgain)
        : student.override_charge_kit_again;

    const now = new Date().toISOString();
    await db.execute(
      'UPDATE students SET has_received_kit = ?, kit_received_at = ?, override_charge_kit_again = ?, updated_at = ? WHERE id = ?',
      [hasReceivedKit, hasReceivedKit ? student.kit_received_at || now : null, overrideChargeKitAgain, now, student.id]
    );

    res.json({ message: 'Student kit status updated.' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to update student.' });
  }
});

// POST /api/admin/payments/:id/verify
router.post('/payments/:id/verify', async (req, res) => {
  try {
    const payment = await db.queryOne('SELECT * FROM payments WHERE id = ?', [req.params.id]);
    if (!payment) return res.status(404).json({ error: 'Payment record not found.' });

    const registration = await db.queryOne('SELECT * FROM registrations WHERE id = ?', [payment.registration_id]);
    const student = await db.queryOne('SELECT * FROM students WHERE id = ?', [registration.student_id]);
    const settings = await db.queryOne('SELECT * FROM site_settings WHERE id = 1');

    const actualNetReceived = pricing.round2(
      req.body.actualAmountReceived !== undefined && req.body.actualAmountReceived !== ''
        ? Number(req.body.actualAmountReceived)
        : payment.expected_net_amount
    );

    if (Number.isNaN(actualNetReceived) || actualNetReceived <= 0) {
      return res.status(400).json({ error: 'Please enter a valid net amount received.' });
    }

    if (actualNetReceived < payment.expected_net_amount && !req.body.allowPartialReconciliation) {
      return res.status(400).json({
        error: `Reconciliation mismatch: Expected net deposit is $${payment.expected_net_amount.toFixed(
          2
        )}, but entered net received is $${actualNetReceived.toFixed(
          2
        )}. Confirm partial reconciliation or verify full amount received.`,
      });
    }

    const now = new Date().toISOString();
    await db.execute(
      `UPDATE payments SET status = ?, actual_amount_received = ?, reconciliation_notes = ?, rejection_reason = NULL, verified_by = ?, verified_at = ?, updated_at = ? WHERE id = ?`,
      [
        'Verified',
        actualNetReceived,
        String(req.body.reconciliationNotes || '').trim(),
        req.admin.email,
        now,
        now,
        payment.id,
      ]
    );

    // Recalculate verified totals from all verified payments on this registration
    const allPayments = await db.queryAll('SELECT * FROM payments WHERE registration_id = ? ORDER BY created_at DESC', [
      registration.id,
    ]);
    let depositPaid = 0;
    let balancePaid = 0;
    for (const p of allPayments) {
      if (p.status === 'Verified') {
        const amt = Number(p.actual_amount_received ?? p.expected_net_amount);
        if (p.payment_type === 'deposit') depositPaid = pricing.round2(depositPaid + amt);
        else balancePaid = pricing.round2(balancePaid + amt);
      }
    }

    const totalPaid = pricing.round2(depositPaid + balancePaid);
    const outstanding = Math.max(0, pricing.round2(registration.total_package_price - totalPaid));
    const newRegStatus =
      outstanding <= 0
        ? 'Fully Paid'
        : depositPaid >= registration.deposit_required
        ? 'Deposit Verified'
        : 'Payment Pending Verification';

    await db.execute(
      `UPDATE registrations SET deposit_paid = ?, balance_paid = ?, outstanding_balance = ?, payment_status = ?, returning_claim_unverified = ?, updated_at = ? WHERE id = ?`,
      [depositPaid, balancePaid, outstanding, newRegStatus, false, now, registration.id]
    );

    // If Package A (first month with kit) is verified, mark student as having received their kit
    const pkg = await db.queryOne('SELECT * FROM packages WHERE code = ?', [registration.package_code]);
    if (pkg?.includes_kit && !registration.returning_kit_discount_applied) {
      await db.execute(
        'UPDATE students SET has_received_kit = ?, kit_received_at = COALESCE(kit_received_at, ?), override_charge_kit_again = ?, updated_at = ? WHERE id = ?',
        [true, now, false, now, student.id]
      );
    }

    const updatedReg = await db.queryOne('SELECT * FROM registrations WHERE id = ?', [registration.id]);
    const pdfPath = await pdfService.generateRegistrationPdf({
      registration: updatedReg,
      student,
      payments: allPayments,
      settings,
    });
    await db.execute('UPDATE registrations SET pdf_path = ? WHERE id = ?', [pdfPath, registration.id]);

    const emailResults = await emailService.dispatchRegistrationEmails({
      registration: updatedReg,
      student,
      settings,
      pdfPath,
    });

    res.json({
      message: `Payment verified (${newRegStatus}). Updated PDF receipt generated.`,
      registration: updatedReg,
      emailResults,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to verify payment.' });
  }
});

// POST /api/admin/payments/:id/reject
router.post('/payments/:id/reject', async (req, res) => {
  try {
    const payment = await db.queryOne('SELECT * FROM payments WHERE id = ?', [req.params.id]);
    if (!payment) return res.status(404).json({ error: 'Payment record not found.' });

    const reason = String(req.body?.rejectionReason || 'Proof could not be verified. Please re-upload a clear receipt.').trim();
    const now = new Date().toISOString();

    await db.execute(
      'UPDATE payments SET status = ?, rejection_reason = ?, verified_by = ?, verified_at = ?, updated_at = ? WHERE id = ?',
      ['Rejected', reason, req.admin.email, now, now, payment.id]
    );

    const registration = await db.queryOne('SELECT * FROM registrations WHERE id = ?', [payment.registration_id]);
    const student = await db.queryOne('SELECT * FROM students WHERE id = ?', [registration.student_id]);
    const settings = await db.queryOne('SELECT * FROM site_settings WHERE id = 1');

    const newStatus =
      registration.deposit_paid >= registration.deposit_required
        ? 'Deposit Verified'
        : 'Registration Confirmed - Awaiting Payment';

    await db.execute('UPDATE registrations SET payment_status = ?, updated_at = ? WHERE id = ?', [
      newStatus,
      now,
      registration.id,
    ]);

    const updatedReg = await db.queryOne('SELECT * FROM registrations WHERE id = ?', [registration.id]);
    const allPayments = await db.queryAll('SELECT * FROM payments WHERE registration_id = ? ORDER BY created_at DESC', [
      registration.id,
    ]);
    const pdfPath = await pdfService.generateRegistrationPdf({
      registration: updatedReg,
      student,
      payments: allPayments,
      settings,
    });
    await db.execute('UPDATE registrations SET pdf_path = ? WHERE id = ?', [pdfPath, registration.id]);

    res.json({ message: 'Payment marked as Rejected.', registration: updatedReg });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to reject payment.' });
  }
});

// POST /api/admin/registrations/:id/record-payment
router.post('/registrations/:id/record-payment', async (req, res) => {
  try {
    const registration = await db.queryOne('SELECT * FROM registrations WHERE id = ?', [req.params.id]);
    if (!registration) return res.status(404).json({ error: 'Registration not found.' });

    const student = await db.queryOne('SELECT * FROM students WHERE id = ?', [registration.student_id]);
    const settings = await db.queryOne('SELECT * FROM site_settings WHERE id = 1');

    const amount = pricing.round2(Number(req.body?.amount || 0));
    const paymentType = req.body?.paymentType === 'deposit' ? 'deposit' : 'balance';
    const paymentMethod = String(req.body?.paymentMethod || 'EcoCash').trim();
    const externalReference = String(req.body?.externalReference || '').trim();
    const notes = String(req.body?.notes || 'Recorded by administrator').trim();

    if (Number.isNaN(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Please enter a positive payment amount.' });
    }

    const feeInfo = pricing.calculateEcoCashFee({
      depositAmount: amount,
      paymentMethod,
      settings,
    });

    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO payments (
        id, registration_id, payment_reference, payment_type, payment_method, expected_net_amount,
        transaction_fee, expected_total_paid, actual_amount_received, external_reference,
        status, reconciliation_notes, verified_by, verified_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        registration.id,
        `PAY-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        paymentType,
        paymentMethod,
        amount,
        feeInfo.transactionFee,
        feeInfo.totalStudentPayment,
        amount,
        externalReference || null,
        'Verified',
        notes,
        req.admin.email,
        now,
        now,
        now,
      ]
    );

    const allPayments = await db.queryAll('SELECT * FROM payments WHERE registration_id = ? ORDER BY created_at DESC', [
      registration.id,
    ]);
    let depositPaid = 0;
    let balancePaid = 0;
    for (const p of allPayments) {
      if (p.status === 'Verified') {
        const amt = Number(p.actual_amount_received ?? p.expected_net_amount);
        if (p.payment_type === 'deposit') depositPaid = pricing.round2(depositPaid + amt);
        else balancePaid = pricing.round2(balancePaid + amt);
      }
    }

    const totalPaid = pricing.round2(depositPaid + balancePaid);
    const outstanding = Math.max(0, pricing.round2(registration.total_package_price - totalPaid));
    const newStatus =
      outstanding <= 0
        ? 'Fully Paid'
        : depositPaid >= registration.deposit_required
        ? 'Deposit Verified'
        : 'Payment Pending Verification';

    await db.execute(
      'UPDATE registrations SET deposit_paid = ?, balance_paid = ?, outstanding_balance = ?, payment_status = ?, updated_at = ? WHERE id = ?',
      [depositPaid, balancePaid, outstanding, newStatus, now, registration.id]
    );

    const updatedReg = await db.queryOne('SELECT * FROM registrations WHERE id = ?', [registration.id]);
    const pdfPath = await pdfService.generateRegistrationPdf({
      registration: updatedReg,
      student,
      payments: allPayments,
      settings,
    });
    await db.execute('UPDATE registrations SET pdf_path = ? WHERE id = ?', [pdfPath, registration.id]);

    const emailResults = await emailService.dispatchRegistrationEmails({
      registration: updatedReg,
      student,
      settings,
      pdfPath,
    });

    res.json({
      message: `Payment of $${amount.toFixed(2)} recorded and verified.`,
      registration: updatedReg,
      emailResults,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to record payment.' });
  }
});

// POST /api/admin/email-logs/:id/retry
router.post('/email-logs/:id/retry', async (req, res) => {
  try {
    const emailLog = await db.queryOne('SELECT * FROM email_logs WHERE id = ?', [req.params.id]);
    if (!emailLog) return res.status(404).json({ error: 'Email log not found.' });

    const registration = await db.queryOne('SELECT * FROM registrations WHERE id = ?', [emailLog.registration_id]);
    const student = await db.queryOne('SELECT * FROM students WHERE id = ?', [registration.student_id]);
    const payments = await db.queryAll('SELECT * FROM payments WHERE registration_id = ? ORDER BY created_at DESC', [
      registration.id,
    ]);
    const settings = await db.queryOne('SELECT * FROM site_settings WHERE id = 1');

    let pdfPath = registration.pdf_path;
    if (!pdfPath || !fs.existsSync(pdfPath)) {
      pdfPath = await pdfService.generateRegistrationPdf({ registration, student, payments, settings });
      await db.execute('UPDATE registrations SET pdf_path = ? WHERE id = ?', [pdfPath, registration.id]);
    }

    const result = await emailService.retrySingleEmail({ emailLog, registration, student, settings, pdfPath });
    res.json({ result });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Retry failed.' });
  }
});

// PUT /api/admin/packages/:code
router.put('/packages/:code', async (req, res) => {
  try {
    const code = String(req.params.code || '').toUpperCase();
    const pkg = await db.queryOne('SELECT * FROM packages WHERE code = ?', [code]);
    if (!pkg) return res.status(404).json({ error: 'Package not found.' });

    const {
      name = pkg.name,
      subtitle = pkg.subtitle,
      description = pkg.description,
      price_usd = pkg.price_usd,
      returning_price_usd = pkg.returning_price_usd,
      in_class_products_note = pkg.in_class_products_note,
      is_active = pkg.is_active,
    } = req.body || {};

    await db.execute(
      `UPDATE packages SET name = ?, subtitle = ?, description = ?, price_usd = ?, returning_price_usd = ?, in_class_products_note = ?, is_active = ?, updated_at = ? WHERE code = ?`,
      [
        name,
        subtitle,
        description,
        Number(price_usd),
        returning_price_usd !== null && returning_price_usd !== '' ? Number(returning_price_usd) : null,
        in_class_products_note,
        Boolean(is_active),
        new Date().toISOString(),
        code,
      ]
    );

    const updated = await db.queryOne('SELECT * FROM packages WHERE code = ?', [code]);
    res.json({ package: updated });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to update package.' });
  }
});

// PUT /api/admin/settings
router.put('/settings', async (req, res) => {
  try {
    const current = await db.queryOne('SELECT * FROM site_settings WHERE id = 1');
    const b = req.body || {};
    const now = new Date().toISOString();

    await db.execute(
      `UPDATE site_settings SET
        registration_month = ?,
        commencement_date = ?,
        registrations_open = ?,
        on_campus_details = ?,
        off_campus_details = ?,
        whatsapp_number = ?,
        whatsapp_link = ?,
        ecocash_merchant_name = ?,
        ecocash_number = ?,
        ecocash_merchant_code = ?,
        ecocash_instructions = ?,
        payment_balance_instructions = ?,
        announcement_banner = ?,
        ecocash_fee_method = ?,
        ecocash_fee_confirmed = ?,
        ecocash_fee_source_note = ?,
        ecocash_fee_brackets_json = ?,
        faqs_json = ?,
        updated_at = ?
      WHERE id = 1`,
      [
        b.registration_month ?? current.registration_month,
        b.commencement_date ?? current.commencement_date,
        b.registrations_open !== undefined ? Boolean(b.registrations_open) : current.registrations_open,
        b.on_campus_details ?? current.on_campus_details,
        b.off_campus_details ?? current.off_campus_details,
        b.whatsapp_number ?? current.whatsapp_number,
        b.whatsapp_link ?? current.whatsapp_link,
        b.ecocash_merchant_name ?? current.ecocash_merchant_name,
        b.ecocash_number ?? current.ecocash_number,
        b.ecocash_merchant_code ?? current.ecocash_merchant_code,
        b.ecocash_instructions ?? current.ecocash_instructions,
        b.payment_balance_instructions ?? current.payment_balance_instructions,
        b.announcement_banner ?? current.announcement_banner,
        b.ecocash_fee_method ?? current.ecocash_fee_method,
        b.ecocash_fee_confirmed !== undefined ? Boolean(b.ecocash_fee_confirmed) : current.ecocash_fee_confirmed,
        b.ecocash_fee_source_note ?? current.ecocash_fee_source_note,
        b.ecocash_fee_brackets_json ?? current.ecocash_fee_brackets_json,
        b.faqs_json ?? current.faqs_json,
        now,
      ]
    );

    const updated = await db.queryOne('SELECT * FROM site_settings WHERE id = 1');
    res.json({ settings: updated });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to update settings.' });
  }
});

// GET /api/admin/export/students.csv
router.get('/export/students.csv', async (_req, res) => {
  try {
    const rows = await db.queryAll(
      `SELECT r.registration_ref, r.registration_month, r.commencement_date, s.full_name, s.email, s.phone,
              r.campus_option, r.package_code, r.package_name, r.one_on_one_addon, r.is_returning_student,
              r.returning_kit_discount_applied, r.total_package_price, r.deposit_required, r.ecocash_fee,
              r.total_deposit_payable, r.deposit_paid, r.balance_paid, r.outstanding_balance,
              r.payment_method, r.payment_status, r.skin_complexion, r.skin_undertone, r.skin_type, r.created_at
       FROM registrations r
       JOIN students s ON s.id = r.student_id
       ORDER BY r.created_at DESC`
    );

    const headers = [
      'Registration Ref',
      'Month',
      'Commencement Date',
      'Full Name',
      'Email',
      'Phone',
      'Campus',
      'Package Code',
      'Package Name',
      'One-on-One Add-On',
      'Returning Student',
      'Kit Discount Applied',
      'Total Package USD',
      'Deposit Required USD',
      'EcoCash Fee USD',
      'Total Deposit Payable USD',
      'Deposit Paid USD',
      'Balance Paid USD',
      'Outstanding Balance USD',
      'Payment Method',
      'Payment Status',
      'Skin Complexion',
      'Skin Undertone',
      'Skin Type',
      'Registered At',
    ];

    const csvEscape = (v) => {
      const str = String(v ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const lines = [headers.join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.registration_ref,
          r.registration_month,
          r.commencement_date,
          r.full_name,
          r.email,
          r.phone,
          r.campus_option,
          r.package_code,
          r.package_name,
          r.one_on_one_addon ? 'Yes' : 'No',
          r.is_returning_student ? 'Yes' : 'No',
          r.returning_kit_discount_applied ? 'Yes' : 'No',
          r.total_package_price,
          r.deposit_required,
          r.ecocash_fee,
          r.total_deposit_payable,
          r.deposit_paid,
          r.balance_paid,
          r.outstanding_balance,
          r.payment_method,
          r.payment_status,
          r.skin_complexion,
          r.skin_undertone,
          r.skin_type,
          r.created_at,
        ]
          .map(csvEscape)
          .join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="gbr-student-registrations.csv"');
    res.send(lines.join('\n'));
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to export CSV.' });
  }
});

module.exports = router;
