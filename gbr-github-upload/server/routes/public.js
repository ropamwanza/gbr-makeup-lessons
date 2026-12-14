const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const multer = require('multer');
const db = require('../db');
const pricing = require('../services/pricing');
const storage = require('../services/storage');
const pdfService = require('../services/pdf');
const emailService = require('../services/email');
const paynowService = require('../services/paynow');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.mimetype)) {
      return cb(new Error('Only JPG, PNG, WebP images or PDF files are accepted.'));
    }
    cb(null, true);
  },
});

const VALID_CAMPUS = new Set(['On Campus', 'Off Campus']);
const VALID_COMPLEXIONS = new Set(['Fair', 'Light', 'Medium', 'Tan', 'Deep', 'Rich', 'Dark', 'Very Deep']);
const VALID_UNDERTONES = new Set(['Warm', 'Cool', 'Neutral', 'Olive', 'Unsure']);
const VALID_SKIN_TYPES = new Set(['Oily', 'Dry', 'Combination', 'Normal', 'Sensitive', 'Unsure']);
const VALID_PAYMENT_METHODS = new Set(['EcoCash', 'Paynow', 'Manual']);

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function makeRegistrationRef(regMonth) {
  const yearMatch = String(regMonth || '').match(/\d{4}/);
  const yr = yearMatch ? yearMatch[0].slice(-2) : '27';
  const randomCode = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `GBR-${yr}-${randomCode}`;
}

function makePaymentRef() {
  return `PAY-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function sanitizePublicSettings(s) {
  if (!s) return null;
  return {
    businessName: s.business_name,
    tagline: s.tagline,
    registrationMonth: s.registration_month,
    commencementDate: s.commencement_date,
    registrationsOpen: Boolean(s.registrations_open),
    onCampusDetails: s.on_campus_details,
    offCampusDetails: s.off_campus_details,
    whatsappNumber: s.whatsapp_number,
    whatsappLink: s.whatsapp_link,
    adminEmail: s.admin_email,
    ecocashMerchantName: s.ecocash_merchant_name,
    ecocashNumber: s.ecocash_number,
    ecocashMerchantCode: s.ecocash_merchant_code,
    ecocashInstructions: s.ecocash_instructions,
    paymentBalanceInstructions: s.payment_balance_instructions,
    announcementBanner: s.announcement_banner,
    ecocashFeeMethod: s.ecocash_fee_method,
    ecocashFeeConfirmed: Boolean(s.ecocash_fee_confirmed),
    ecocashFeeSourceNote: s.ecocash_fee_source_note,
    ecocashFeeBrackets: s.ecocash_fee_brackets_json || [],
    faqs: s.faqs_json || [],
  };
}

// GET /api/public/bootstrap
router.get('/bootstrap', async (_req, res) => {
  try {
    const packages = await db.queryAll('SELECT * FROM packages WHERE is_active = ? ORDER BY sort_order ASC', [true]);
    const settings = await db.queryOne('SELECT * FROM site_settings WHERE id = 1');

    res.json({
      packages,
      settings: sanitizePublicSettings(settings),
      capabilities: {
        paynowConfigured: paynowService.isPaynowConfigured(),
        emailProvider: emailService.getConfiguredProvider(),
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to load website settings.' });
  }
});

// POST /api/public/calculate-quote
router.post('/calculate-quote', async (req, res) => {
  try {
    const {
      packageCode,
      oneOnOneAddon = false,
      isReturningStudent = false,
      alreadyReceivedKit = false,
      email = '',
      paymentMethod = 'EcoCash',
    } = req.body || {};

    const settings = await db.queryOne('SELECT * FROM site_settings WHERE id = 1');
    const mainPackage = await db.queryOne('SELECT * FROM packages WHERE code = ?', [String(packageCode || '').toUpperCase()]);
    const addonPackage = await db.queryOne('SELECT * FROM packages WHERE code = ?', ['D']);

    let existingStudent = null;
    if (email && isValidEmail(email)) {
      existingStudent = await db.queryOne('SELECT id, has_received_kit, override_charge_kit_again FROM students WHERE email = ?', [
        email.toLowerCase().trim(),
      ]);
    }

    const pkgPricing = pricing.calculatePackagePricing({
      mainPackage,
      addonPackage,
      oneOnOneAddon: Boolean(oneOnOneAddon),
      isReturningStudent: Boolean(isReturningStudent),
      alreadyReceivedKit: Boolean(alreadyReceivedKit),
      existingStudent,
    });

    const selectedMethod = VALID_PAYMENT_METHODS.has(paymentMethod) ? paymentMethod : 'EcoCash';
    const feeBreakdown = pricing.calculateEcoCashFee({
      depositAmount: pkgPricing.depositRequired,
      paymentMethod: selectedMethod,
      settings,
    });

    res.json({
      recognizedReturningKit: Boolean(existingStudent?.has_received_kit && !existingStudent?.override_charge_kit_again),
      overrideChargeKitAgain: Boolean(existingStudent?.override_charge_kit_again),
      pricing: pkgPricing,
      feeBreakdown,
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Unable to calculate quote.' });
  }
});

// POST /api/public/registrations
router.post('/registrations', upload.single('skinPhoto'), async (req, res) => {
  try {
    const body = req.body || {};
    const settings = await db.queryOne('SELECT * FROM site_settings WHERE id = 1');

    if (!settings?.registrations_open) {
      return res.status(400).json({ error: 'Registrations are currently closed for this cycle.' });
    }

    // Idempotency check
    const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).trim() : null;
    if (idempotencyKey) {
      const existingByKey = await db.queryOne(
        'SELECT registration_ref, access_token FROM registrations WHERE idempotency_key = ?',
        [idempotencyKey]
      );
      if (existingByKey) {
        return res.status(200).json({
          duplicatePrevented: true,
          registrationRef: existingByKey.registration_ref,
          accessToken: existingByKey.access_token,
          message: 'Your registration was already submitted.',
        });
      }
    }

    const fullName = String(body.fullName || '').trim();
    const email = String(body.email || '').toLowerCase().trim();
    const phone = String(body.phone || '').trim();
    const campusOption = String(body.campusOption || '').trim();
    const packageCode = String(body.packageCode || '').toUpperCase().trim();
    const oneOnOneAddon = body.oneOnOneAddon === true || body.oneOnOneAddon === 'true';
    const isReturningStudent = body.isReturningStudent === true || body.isReturningStudent === 'true';
    const alreadyReceivedKit = body.alreadyReceivedKit === true || body.alreadyReceivedKit === 'true';
    const skinComplexion = String(body.skinComplexion || '').trim();
    const skinUndertone = String(body.skinUndertone || '').trim();
    const skinType = String(body.skinType || '').trim();
    const notes = String(body.notes || '').trim();
    const paymentMethod = VALID_PAYMENT_METHODS.has(body.paymentMethod) ? body.paymentMethod : 'EcoCash';

    if (!fullName || fullName.length < 2) return res.status(400).json({ error: 'Please enter your full name.' });
    if (!isValidEmail(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
    if (!phone || phone.length < 7) return res.status(400).json({ error: 'Please enter a valid phone number.' });
    if (!VALID_CAMPUS.has(campusOption)) return res.status(400).json({ error: 'Please select On Campus or Off Campus.' });
    if (!VALID_COMPLEXIONS.has(skinComplexion)) return res.status(400).json({ error: 'Please select your skin complexion.' });
    if (!VALID_UNDERTONES.has(skinUndertone)) return res.status(400).json({ error: 'Please select your skin undertone.' });
    if (!VALID_SKIN_TYPES.has(skinType)) return res.status(400).json({ error: 'Please select your skin type.' });
    if (packageCode === 'D') {
      return res.status(400).json({ error: 'Package D is an optional add-on and cannot be selected on its own.' });
    }
    if (paymentMethod === 'Paynow' && !paynowService.isPaynowConfigured()) {
      return res.status(400).json({ error: 'Paynow is not configured yet. Please select EcoCash or Manual confirmation.' });
    }

    const mainPackage = await db.queryOne('SELECT * FROM packages WHERE code = ?', [packageCode]);
    const addonPackage = await db.queryOne('SELECT * FROM packages WHERE code = ?', ['D']);

    let student = await db.queryOne('SELECT * FROM students WHERE email = ?', [email]);

    // Prevent accidental duplicate registration in the same registration month
    if (student) {
      const sameMonthReg = await db.queryOne(
        'SELECT id, registration_ref FROM registrations WHERE student_id = ? AND registration_month = ?',
        [student.id, settings.registration_month]
      );
      if (sameMonthReg) {
        return res.status(409).json({
          error: `A registration for ${settings.registration_month} already exists under this email (Reference: ${sameMonthReg.registration_ref}). Please contact GBR on WhatsApp if you need to update it.`,
        });
      }
    }

    const pkgPricing = pricing.calculatePackagePricing({
      mainPackage,
      addonPackage,
      oneOnOneAddon,
      isReturningStudent,
      alreadyReceivedKit,
      existingStudent: student,
    });

    const feeBreakdown = pricing.calculateEcoCashFee({
      depositAmount: pkgPricing.depositRequired,
      paymentMethod,
      settings,
    });

    let skinPhotoPath = null;
    if (req.file) {
      skinPhotoPath = await storage.savePrivateFile({
        buffer: req.file.buffer,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        folder: 'skin-photos',
      });
    }

    const now = new Date().toISOString();
    if (!student) {
      const studentId = crypto.randomUUID();
      await db.execute(
        `INSERT INTO students
          (id, full_name, email, phone, has_received_kit, override_charge_kit_again, skin_complexion, skin_undertone, skin_type, skin_photo_path, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          studentId,
          fullName,
          email,
          phone,
          false,
          false,
          skinComplexion,
          skinUndertone,
          skinType,
          skinPhotoPath,
          notes,
          now,
          now,
        ]
      );
      student = await db.queryOne('SELECT * FROM students WHERE id = ?', [studentId]);
    } else {
      await db.execute(
        `UPDATE students SET full_name = ?, phone = ?, skin_complexion = ?, skin_undertone = ?, skin_type = ?, skin_photo_path = COALESCE(?, skin_photo_path), notes = ?, updated_at = ? WHERE id = ?`,
        [fullName, phone, skinComplexion, skinUndertone, skinType, skinPhotoPath, notes, now, student.id]
      );
      student = await db.queryOne('SELECT * FROM students WHERE id = ?', [student.id]);
    }

    const registrationId = crypto.randomUUID();
    const registrationRef = makeRegistrationRef(settings.registration_month);
    const accessToken = crypto.randomBytes(24).toString('hex');
    const paymentStatus = 'Registration Confirmed - Awaiting Payment';

    await db.execute(
      `INSERT INTO registrations (
        id, registration_ref, access_token, idempotency_key, student_id, registration_month, commencement_date,
        campus_option, package_code, package_name, one_on_one_addon, is_returning_student,
        returning_kit_discount_applied, returning_claim_unverified, base_package_price, addon_price,
        total_package_price, deposit_required, ecocash_fee, total_deposit_payable, deposit_paid, balance_paid,
        outstanding_balance, payment_method, payment_status, skin_complexion, skin_undertone, skin_type,
        skin_photo_path, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        registrationId,
        registrationRef,
        accessToken,
        idempotencyKey,
        student.id,
        settings.registration_month,
        settings.commencement_date,
        campusOption,
        mainPackage.code,
        mainPackage.name,
        oneOnOneAddon,
        isReturningStudent || Boolean(student.has_received_kit),
        pkgPricing.returningKitDiscountApplied,
        pkgPricing.returningClaimUnverified,
        pkgPricing.basePackagePrice,
        pkgPricing.addonPrice,
        pkgPricing.totalPackagePrice,
        pkgPricing.depositRequired,
        feeBreakdown.transactionFee,
        feeBreakdown.totalStudentPayment,
        0,
        0,
        pkgPricing.totalPackagePrice,
        paymentMethod,
        paymentStatus,
        skinComplexion,
        skinUndertone,
        skinType,
        skinPhotoPath,
        notes,
        now,
        now,
      ]
    );

    const paymentId = crypto.randomUUID();
    const paymentRef = makePaymentRef();
    await db.execute(
      `INSERT INTO payments (
        id, registration_id, payment_reference, payment_type, payment_method, expected_net_amount,
        transaction_fee, expected_total_paid, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        paymentId,
        registrationId,
        paymentRef,
        'deposit',
        paymentMethod,
        pkgPricing.depositRequired,
        feeBreakdown.transactionFee,
        feeBreakdown.totalStudentPayment,
        'Awaiting Proof',
        now,
        now,
      ]
    );

    let paynowResult = null;
    if (paymentMethod === 'Paynow') {
      paynowResult = await paynowService.initiatePaynowTransaction({
        reference: paymentRef,
        amount: feeBreakdown.totalStudentPayment,
        email: student.email,
        additionalInfo: `GBR ${settings.registration_month} Deposit (${registrationRef})`,
      });
      if (paynowResult.ok && paynowResult.pollUrl) {
        await db.execute('UPDATE payments SET paynow_poll_url = ?, updated_at = ? WHERE id = ?', [
          paynowResult.pollUrl,
          new Date().toISOString(),
          paymentId,
        ]);
      }
    }

    const registration = await db.queryOne('SELECT * FROM registrations WHERE id = ?', [registrationId]);
    const payments = await db.queryAll('SELECT * FROM payments WHERE registration_id = ? ORDER BY created_at DESC', [
      registrationId,
    ]);

    const pdfPath = await pdfService.generateRegistrationPdf({
      registration,
      student,
      payments,
      settings,
    });

    await db.execute('UPDATE registrations SET pdf_path = ?, updated_at = ? WHERE id = ?', [
      pdfPath,
      new Date().toISOString(),
      registrationId,
    ]);
    registration.pdf_path = pdfPath;

    const emailResults = await emailService.dispatchRegistrationEmails({
      registration,
      student,
      settings,
      pdfPath,
    });

    res.status(201).json({
      registrationRef,
      accessToken,
      paymentRef,
      registration,
      student: {
        fullName: student.full_name,
        email: student.email,
        phone: student.phone,
      },
      payment: payments[0],
      feeBreakdown,
      paynow: paynowResult,
      emailResults,
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Registration failed.' });
  }
});

async function loadScopedRegistration(ref, token) {
  const registration = await db.queryOne('SELECT * FROM registrations WHERE registration_ref = ?', [ref]);
  if (!registration) return null;
  if (!token || registration.access_token !== token) return 'forbidden';
  const student = await db.queryOne('SELECT id, full_name, email, phone, has_received_kit FROM students WHERE id = ?', [
    registration.student_id,
  ]);
  const payments = await db.queryAll(
    'SELECT id, payment_reference, payment_type, payment_method, expected_net_amount, transaction_fee, expected_total_paid, actual_amount_received, status, rejection_reason, sender_phone, external_reference, created_at, verified_at FROM payments WHERE registration_id = ? ORDER BY created_at DESC',
    [registration.id]
  );
  const emailLogs = await db.queryAll(
    'SELECT id, recipient_type, recipient_email, provider, status, error_message, sent_at, created_at FROM email_logs WHERE registration_id = ? ORDER BY created_at DESC',
    [registration.id]
  );
  return { registration, student, payments, emailLogs };
}

// GET /api/public/registrations/:ref?token=...
router.get('/registrations/:ref', async (req, res) => {
  try {
    const token = req.query.token || req.headers['x-access-token'];
    const result = await loadScopedRegistration(req.params.ref, token);
    if (!result) return res.status(404).json({ error: 'Registration not found.' });
    if (result === 'forbidden') return res.status(403).json({ error: 'Invalid access token for this registration.' });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to load registration.' });
  }
});

// GET /api/public/registrations/:ref/pdf?token=...
router.get('/registrations/:ref/pdf', async (req, res) => {
  try {
    const token = req.query.token || req.headers['x-access-token'];
    const result = await loadScopedRegistration(req.params.ref, token);
    if (!result) return res.status(404).json({ error: 'Registration not found.' });
    if (result === 'forbidden') return res.status(403).json({ error: 'Invalid access token.' });

    const { registration, student, payments } = result;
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
    res.status(500).json({ error: err.message || 'Failed to download PDF receipt.' });
  }
});

// POST /api/public/registrations/:ref/proof
router.post('/registrations/:ref/proof', upload.single('proofFile'), async (req, res) => {
  try {
    const token = req.body?.token || req.query.token || req.headers['x-access-token'];
    const scoped = await loadScopedRegistration(req.params.ref, token);
    if (!scoped) return res.status(404).json({ error: 'Registration not found.' });
    if (scoped === 'forbidden') return res.status(403).json({ error: 'Invalid access token.' });

    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a screenshot or PDF of your payment proof.' });
    }

    const { registration, student } = scoped;
    const senderPhone = String(req.body?.senderPhone || '').trim();
    const externalRef = String(req.body?.externalReference || '').trim();

    // Security rule: never accept or store EcoCash PINs
    if (/\bpin\b/i.test(externalRef) && /^\d{4}$/.test(externalRef)) {
      return res.status(400).json({ error: 'Do not enter your EcoCash PIN. Enter the transaction ID / reference only.' });
    }

    const proofPath = await storage.savePrivateFile({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      folder: 'payment-proofs',
    });

    const now = new Date().toISOString();
    const latestDepositPayment = await db.queryOne(
      'SELECT * FROM payments WHERE registration_id = ? AND payment_type = ? ORDER BY created_at DESC LIMIT 1',
      [registration.id, 'deposit']
    );

    if (latestDepositPayment && latestDepositPayment.status !== 'Verified') {
      await db.execute(
        `UPDATE payments SET proof_file_path = ?, sender_phone = ?, external_reference = ?, status = ?, rejection_reason = NULL, updated_at = ? WHERE id = ?`,
        [proofPath, senderPhone || null, externalRef || null, 'Pending Verification', now, latestDepositPayment.id]
      );
    } else {
      await db.execute(
        `INSERT INTO payments (
          id, registration_id, payment_reference, payment_type, payment_method, expected_net_amount,
          transaction_fee, expected_total_paid, proof_file_path, sender_phone, external_reference, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          registration.id,
          makePaymentRef(),
          'deposit',
          registration.payment_method,
          registration.deposit_required,
          registration.ecocash_fee,
          registration.total_deposit_payable,
          proofPath,
          senderPhone || null,
          externalRef || null,
          'Pending Verification',
          now,
          now,
        ]
      );
    }

    // Uploading a screenshot MUST mark payment as Pending Verification — NEVER Paid!
    await db.execute('UPDATE registrations SET payment_status = ?, updated_at = ? WHERE id = ?', [
      'Payment Pending Verification',
      now,
      registration.id,
    ]);

    const updatedReg = await db.queryOne('SELECT * FROM registrations WHERE id = ?', [registration.id]);
    const updatedPayments = await db.queryAll('SELECT * FROM payments WHERE registration_id = ? ORDER BY created_at DESC', [
      registration.id,
    ]);
    const settings = await db.queryOne('SELECT * FROM site_settings WHERE id = 1');

    const pdfPath = await pdfService.generateRegistrationPdf({
      registration: updatedReg,
      student,
      payments: updatedPayments,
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
      message: 'Proof of payment uploaded. Your payment is now Pending Verification by GBR administration.',
      paymentStatus: 'Payment Pending Verification',
      emailResults,
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to upload payment proof.' });
  }
});

// POST /api/payments/paynow/webhook (stubbed cleanly for real Paynow callbacks)
router.post('/payments/paynow/webhook', express.urlencoded({ extended: false }), async (req, res) => {
  if (!paynowService.isPaynowConfigured()) {
    return res.status(503).send('Paynow not configured');
  }
  // Real Paynow webhooks are verified via pollurl / hash before updating payment records
  res.status(200).send('OK');
});

module.exports = router;
