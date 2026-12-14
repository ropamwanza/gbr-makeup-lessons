const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SMTPServer } = require('smtp-server');

process.env.NODE_ENV = 'test';

const config = require('../server/config');
const db = require('../server/db');
const { seedDatabase } = require('../server/db/seed');
const { createApp } = require('../server/index');

async function runTests() {
  const receivedEmails = [];

  // 1. Start real local SMTP server to verify actual email + PDF attachment delivery
  const smtpServer = new SMTPServer({
    authOptional: true,
    onData(stream, _session, callback) {
      let raw = '';
      stream.on('data', (chunk) => {
        raw += chunk.toString('utf8');
      });
      stream.on('end', () => {
        receivedEmails.push(raw);
        callback();
      });
    },
  });

  await new Promise((resolve) => smtpServer.listen(0, '127.0.0.1', resolve));
  const smtpPort = smtpServer.server.address().port;
  config.SMTP_HOST = '127.0.0.1';
  config.SMTP_PORT = smtpPort;
  config.SMTP_SECURE = false;
  config.SMTP_USER = '';
  config.SMTP_PASS = '';
  config.RESEND_API_KEY = '';

  await db.initDb();
  await seedDatabase();

  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const testEmail = 'test.student.e2e@example.com';

  async function cleanupTestStudent() {
    const studentRow = await db.queryOne('SELECT id, skin_photo_path FROM students WHERE email = ?', [testEmail]);
    if (studentRow) {
      const regs = await db.queryAll('SELECT id, pdf_path FROM registrations WHERE student_id = ?', [studentRow.id]);
      for (const r of regs) {
        if (r.pdf_path && fs.existsSync(r.pdf_path)) fs.unlinkSync(r.pdf_path);
        const pays = await db.queryAll('SELECT proof_file_path FROM payments WHERE registration_id = ?', [r.id]);
        for (const p of pays) {
          if (p.proof_file_path?.startsWith('local://')) {
            const abs = path.join(config.UPLOAD_DIR, p.proof_file_path.replace('local://', ''));
            if (fs.existsSync(abs)) fs.unlinkSync(abs);
          }
        }
      }
      if (studentRow.skin_photo_path?.startsWith('local://')) {
        const abs = path.join(config.UPLOAD_DIR, studentRow.skin_photo_path.replace('local://', ''));
        if (fs.existsSync(abs)) fs.unlinkSync(abs);
      }
      await db.execute('DELETE FROM students WHERE id = ?', [studentRow.id]);
    }
  }

  await cleanupTestStudent();

  try {
    console.log('1. Testing bootstrap & packages...');
    const bootRes = await fetch(`${baseUrl}/api/public/bootstrap`);
    assert.equal(bootRes.status, 200);
    const boot = await bootRes.json();
    assert.equal(boot.packages.length, 4);
    assert.equal(boot.settings.commencementDate, '16 January 2027');

    console.log('2. Testing pricing, returning discount, add-on & EcoCash fee calculations...');
    const q1 = await (
      await fetch(`${baseUrl}/api/public/calculate-quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packageCode: 'A', oneOnOneAddon: true, paymentMethod: 'EcoCash' }),
      })
    ).json();
    assert.equal(q1.pricing.totalPackagePrice, 50);
    assert.equal(q1.pricing.depositRequired, 25);
    assert.equal(q1.feeBreakdown.expectedNetReceived, 25);
    assert.ok(q1.feeBreakdown.transactionFee > 0);
    assert.equal(
      Number((q1.feeBreakdown.depositRequired + q1.feeBreakdown.transactionFee).toFixed(2)),
      q1.feeBreakdown.totalStudentPayment
    );

    const q2 = await (
      await fetch(`${baseUrl}/api/public/calculate-quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packageCode: 'B', oneOnOneAddon: false, paymentMethod: 'EcoCash' }),
      })
    ).json();
    assert.equal(q2.pricing.totalPackagePrice, 30);
    assert.equal(q2.pricing.depositRequired, 15);

    const q3 = await (
      await fetch(`${baseUrl}/api/public/calculate-quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packageCode: 'C', oneOnOneAddon: true, paymentMethod: 'Manual' }),
      })
    ).json();
    assert.equal(q3.pricing.totalPackagePrice, 35);
    assert.equal(q3.pricing.depositRequired, 17.5);
    assert.equal(q3.feeBreakdown.transactionFee, 0); // No EcoCash fee on non-EcoCash

    // Package D standalone must fail
    const badPkgRes = await fetch(`${baseUrl}/api/public/calculate-quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageCode: 'D' }),
    });
    assert.equal(badPkgRes.status, 400);

    console.log('3. Testing full student registration, PDF generation, and SMTP email delivery...');
    const pngStub = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    const regFd = new FormData();
    regFd.append('fullName', 'Tatenda Moyo');
    regFd.append('email', testEmail);
    regFd.append('phone', '+263771234567');
    regFd.append('campusOption', 'On Campus');
    regFd.append('packageCode', 'A');
    regFd.append('oneOnOneAddon', 'false');
    regFd.append('isReturningStudent', 'false');
    regFd.append('skinComplexion', 'Rich');
    regFd.append('skinUndertone', 'Warm');
    regFd.append('skinType', 'Combination');
    regFd.append('paymentMethod', 'EcoCash');
    regFd.append('idempotencyKey', 'e2e-idem-key-1');
    regFd.append('skinPhoto', new Blob([pngStub], { type: 'image/png' }), 'skin.png');

    const regRes = await fetch(`${baseUrl}/api/public/registrations`, { method: 'POST', body: regFd });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.ok(regData.registrationRef.startsWith('GBR-'));
    assert.equal(regData.registration.deposit_required, 20);
    assert.equal(regData.registration.payment_status, 'Registration Confirmed - Awaiting Payment');
    assert.equal(regData.emailResults.length, 2);
    assert.equal(regData.emailResults[0].status, 'sent');
    assert.equal(regData.emailResults[1].status, 'sent');
    assert.equal(receivedEmails.length, 2);
    assert.ok(receivedEmails[0].includes('Content-Type: application/pdf'));
    assert.ok(receivedEmails[1].includes(config.ADMIN_EMAIL));

    // Duplicate idempotency key check
    const dupFd = new FormData();
    dupFd.append('idempotencyKey', 'e2e-idem-key-1');
    const dupRes = await fetch(`${baseUrl}/api/public/registrations`, { method: 'POST', body: dupFd });
    assert.equal(dupRes.status, 200);
    const dupData = await dupRes.json();
    assert.equal(dupData.duplicatePrevented, true);

    // Scoped PDF access check
    const unauthPdf = await fetch(`${baseUrl}/api/public/registrations/${regData.registrationRef}/pdf`);
    assert.equal(unauthPdf.status, 403);

    const authPdf = await fetch(
      `${baseUrl}/api/public/registrations/${regData.registrationRef}/pdf?token=${regData.accessToken}`
    );
    assert.equal(authPdf.status, 200);
    const pdfBuf = Buffer.from(await authPdf.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');

    console.log('4. Testing proof upload (Pending Verification, NOT auto-paid)...');
    const proofFd = new FormData();
    proofFd.append('token', regData.accessToken);
    proofFd.append('senderPhone', '0771234567');
    proofFd.append('externalReference', 'MP270116.TEST.99');
    proofFd.append('proofFile', new Blob([pngStub], { type: 'image/png' }), 'ecocash-proof.png');

    const proofRes = await fetch(`${baseUrl}/api/public/registrations/${regData.registrationRef}/proof`, {
      method: 'POST',
      body: proofFd,
    });
    assert.equal(proofRes.status, 200);
    const proofData = await proofRes.json();
    assert.equal(proofData.paymentStatus, 'Payment Pending Verification');

    console.log('5. Testing Admin login, payment verification/reconciliation, and returning-student detection...');
    const badLogin = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'other@example.com', password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: config.ADMIN_EMAIL, password: config.ADMIN_INITIAL_PASSWORD }),
    });
    assert.equal(loginRes.status, 200);
    const { token: adminToken } = await loginRes.json();

    const adminRegs = await (
      await fetch(`${baseUrl}/api/admin/registrations?q=${encodeURIComponent(regData.registrationRef)}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();
    assert.equal(adminRegs.registrations.length, 1);
    const regRecord = adminRegs.registrations[0];
    const paymentId = regRecord.payments[0].id;

    // Verify deposit with exact net $20.00
    const verifyRes = await fetch(`${baseUrl}/api/admin/payments/${paymentId}/verify`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ actualAmountReceived: 20, reconciliationNotes: 'Verified in EcoCash' }),
    });
    assert.equal(verifyRes.status, 200);
    const verifyData = await verifyRes.json();
    assert.equal(verifyData.registration.payment_status, 'Deposit Verified');
    assert.equal(verifyData.registration.deposit_paid, 20);
    assert.equal(verifyData.registration.outstanding_balance, 20);

    // Returning student with Package A should now automatically recognize kit and charge $25!
    const qReturn = await (
      await fetch(`${baseUrl}/api/public/calculate-quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packageCode: 'A', email: testEmail, paymentMethod: 'EcoCash' }),
      })
    ).json();
    assert.equal(qReturn.recognizedReturningKit, true);
    assert.equal(qReturn.pricing.basePackagePrice, 25);
    assert.equal(qReturn.pricing.depositRequired, 12.5);

    // Record remaining balance
    const balRes = await fetch(`${baseUrl}/api/admin/registrations/${regRecord.id}/record-payment`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ amount: 20, paymentType: 'balance', paymentMethod: 'EcoCash' }),
    });
    assert.equal(balRes.status, 200);
    const balData = await balRes.json();
    assert.equal(balData.registration.payment_status, 'Fully Paid');
    assert.equal(balData.registration.outstanding_balance, 0);

    // CSV Export check
    const csvRes = await fetch(`${baseUrl}/api/admin/export/students.csv`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes(regData.registrationRef));

    console.log('6. Cleaning up test records and test files...');
    await cleanupTestStudent();

    console.log('ALL E2E TESTS PASSED AND TEST DATA CLEANED UP.');
  } finally {
    await cleanupTestStudent();
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => smtpServer.close(resolve));
    await db.closeDb();
  }
}

runTests().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  process.exit(1);
});
