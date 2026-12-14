const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const config = require('../config');
const db = require('../db');

function getConfiguredProvider() {
  if (config.RESEND_API_KEY && config.RESEND_API_KEY.trim()) {
    return 'resend';
  }
  if (config.SMTP_HOST && config.SMTP_HOST.trim() && config.SMTP_USER && config.SMTP_PASS) {
    return 'smtp';
  }
  if (config.SMTP_HOST && config.SMTP_HOST.trim() && config.NODE_ENV === 'test') {
    return 'smtp';
  }
  return 'none';
}

function fmtMoney(n) {
  return `$${Number(n || 0).toFixed(2)}`;
}

function buildStudentEmailContent({ registration, student, settings }) {
  const subject = `GBR Registration Confirmation (${registration.registration_ref}) — ${registration.registration_month}`;
  const html = `
    <div style="font-family: Arial, sans-serif; color: #49343A; background: #FFFBFA; padding: 24px; max-width: 620px; margin: auto; border: 1px solid #F2C6D5; border-radius: 10px;">
      <div style="background: #F8DDE6; padding: 18px 20px; border-radius: 8px; margin-bottom: 18px;">
        <h2 style="margin: 0; font-family: Georgia, serif; color: #49343A;">GBR</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #49343A;">On and Off Campus Makeup Lessons</p>
      </div>
      <p>Hello ${escapeHtml(student.full_name)},</p>
      <p>Thank you for registering with <strong>GBR — On and Off Campus Makeup Lessons</strong> for <strong>${escapeHtml(registration.registration_month)}</strong>. Lessons commence on <strong>${escapeHtml(registration.commencement_date)}</strong>.</p>
      <div style="background: #FFFFFF; border: 1px solid #E9CFD8; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Registration Reference:</strong> ${escapeHtml(registration.registration_ref)}</p>
        <p style="margin: 4px 0;"><strong>Campus Selection:</strong> ${escapeHtml(registration.campus_option)}</p>
        <p style="margin: 4px 0;"><strong>Package:</strong> ${escapeHtml(registration.package_name)}</p>
        <p style="margin: 4px 0;"><strong>One-on-One Add-On:</strong> ${registration.one_on_one_addon ? `Yes (${fmtMoney(registration.addon_price)})` : 'No'}</p>
      </div>
      <div style="background: #FFFFFF; border: 1px solid #E9CFD8; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Total Package Price:</strong> ${fmtMoney(registration.total_package_price)}</p>
        <p style="margin: 4px 0;"><strong>Required 50% Deposit:</strong> ${fmtMoney(registration.deposit_required)}</p>
        <p style="margin: 4px 0;"><strong>EcoCash Transaction Fee:</strong> ${fmtMoney(registration.ecocash_fee)}</p>
        <p style="margin: 4px 0;"><strong>Total Deposit Payment (incl. fee):</strong> ${fmtMoney(registration.total_deposit_payable)}</p>
        <p style="margin: 4px 0;"><strong>Verified Paid to Date:</strong> ${fmtMoney(registration.deposit_paid + (registration.balance_paid || 0))}</p>
        <p style="margin: 4px 0;"><strong>Outstanding Balance:</strong> ${fmtMoney(registration.outstanding_balance)}</p>
        <p style="margin: 4px 0;"><strong>Payment Status:</strong> ${escapeHtml(registration.payment_status)}</p>
      </div>
      <p>Your GBR-branded PDF registration confirmation and receipt is attached to this email.</p>
      <p style="font-size: 13px; color: #6E5F63;">Questions? Contact us on WhatsApp: ${escapeHtml(settings?.whatsapp_number || '+263 777 731 764')} or reply to ${escapeHtml(settings?.admin_email || config.ADMIN_EMAIL)}.</p>
    </div>
  `;
  const text = [
    `GBR — On and Off Campus Makeup Lessons`,
    `Hello ${student.full_name},`,
    `Registration Reference: ${registration.registration_ref}`,
    `Month: ${registration.registration_month} (Commencing ${registration.commencement_date})`,
    `Campus: ${registration.campus_option}`,
    `Package: ${registration.package_name}`,
    `One-on-One Add-On: ${registration.one_on_one_addon ? 'Yes' : 'No'}`,
    `Total Package: ${fmtMoney(registration.total_package_price)}`,
    `Required 50% Deposit: ${fmtMoney(registration.deposit_required)}`,
    `EcoCash Fee: ${fmtMoney(registration.ecocash_fee)}`,
    `Total Deposit Payment: ${fmtMoney(registration.total_deposit_payable)}`,
    `Payment Status: ${registration.payment_status}`,
    `Your GBR PDF registration document is attached.`,
  ].join('\n');

  return { subject, html, text };
}

function buildAdminEmailContent({ registration, student }) {
  const subject = `[GBR Admin] Registration ${registration.registration_ref} — ${student.full_name} (${registration.payment_status})`;
  const html = `
    <div style="font-family: Arial, sans-serif; color: #49343A; padding: 20px; max-width: 640px;">
      <h2 style="color: #49343A; font-family: Georgia, serif;">New / Updated GBR Student Registration</h2>
      <p><strong>Reference:</strong> ${escapeHtml(registration.registration_ref)}</p>
      <p><strong>Student:</strong> ${escapeHtml(student.full_name)} (${escapeHtml(student.email)}, ${escapeHtml(student.phone)})</p>
      <p><strong>Campus Selection:</strong> ${escapeHtml(registration.campus_option)}</p>
      <p><strong>Package:</strong> ${escapeHtml(registration.package_name)} | One-on-One: ${registration.one_on_one_addon ? 'Yes' : 'No'}</p>
      <p><strong>Returning Student:</strong> ${registration.is_returning_student ? 'Yes' : 'No'}${registration.returning_kit_discount_applied ? ' (Kit discount applied)' : ''}</p>
      <p><strong>Skin Profile:</strong> ${escapeHtml(registration.skin_complexion)} / ${escapeHtml(registration.skin_undertone)} / ${escapeHtml(registration.skin_type)}</p>
      <p><strong>Total Price:</strong> ${fmtMoney(registration.total_package_price)} | <strong>Deposit Required:</strong> ${fmtMoney(registration.deposit_required)} | <strong>EcoCash Fee:</strong> ${fmtMoney(registration.ecocash_fee)} | <strong>Total Student Payment:</strong> ${fmtMoney(registration.total_deposit_payable)}</p>
      <p><strong>Payment Method:</strong> ${escapeHtml(registration.payment_method)} | <strong>Status:</strong> ${escapeHtml(registration.payment_status)}</p>
      ${registration.notes ? `<p><strong>Notes:</strong> ${escapeHtml(registration.notes)}</p>` : ''}
      <p>The GBR-branded PDF registration document is attached.</p>
    </div>
  `;
  const text = `GBR Admin Notification\nRef: ${registration.registration_ref}\nStudent: ${student.full_name} (${student.email}, ${student.phone})\nCampus: ${registration.campus_option}\nPackage: ${registration.package_name}\nStatus: ${registration.payment_status}`;
  return { subject, html, text };
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function sendViaProvider({ to, subject, html, text, attachmentPath, attachmentName }) {
  const provider = getConfiguredProvider();
  if (provider === 'none') {
    return {
      status: 'not_configured',
      provider: 'none',
      messageId: null,
      error: 'Email service is not configured. Supply RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS in .env.',
    };
  }

  const fileBuffer = fs.readFileSync(attachmentPath);

  if (provider === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: config.EMAIL_FROM,
        to: [to],
        subject,
        html,
        text,
        attachments: [
          {
            filename: attachmentName,
            content: fileBuffer.toString('base64'),
          },
        ],
      }),
    });

    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body?.message || body?.error || `Resend returned HTTP ${res.status}`);
    }
    return {
      status: 'sent',
      provider: 'resend',
      messageId: body.id || null,
      error: null,
    };
  }

  // SMTP via Nodemailer
  const transportConfig = {
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE,
  };
  if (config.SMTP_USER && config.SMTP_PASS) {
    transportConfig.auth = {
      user: config.SMTP_USER,
      pass: config.SMTP_PASS,
    };
  } else {
    transportConfig.tls = { rejectUnauthorized: false };
  }

  const transporter = nodemailer.createTransport(transportConfig);
  const info = await transporter.sendMail({
    from: config.EMAIL_FROM,
    to,
    subject,
    text,
    html,
    attachments: [
      {
        filename: attachmentName,
        content: fileBuffer,
        contentType: 'application/pdf',
      },
    ],
  });

  return {
    status: 'sent',
    provider: 'smtp',
    messageId: info.messageId || null,
    error: null,
  };
}

async function logEmailResult({ registrationId, recipientType, recipientEmail, subject, result }) {
  const now = new Date().toISOString();
  await db.execute(
    `INSERT INTO email_logs
      (id, registration_id, recipient_type, recipient_email, subject, provider, status, provider_message_id, error_message, sent_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      registrationId,
      recipientType,
      recipientEmail,
      subject,
      result.provider,
      result.status,
      result.messageId,
      result.error,
      result.status === 'sent' ? now : null,
      now,
    ]
  );
}

async function dispatchRegistrationEmails({ registration, student, settings, pdfPath }) {
  const adminEmail = (settings?.admin_email || config.ADMIN_EMAIL).trim();
  const attachmentName = path.basename(pdfPath);

  const studentMsg = buildStudentEmailContent({ registration, student, settings });
  const adminMsg = buildAdminEmailContent({ registration, student });

  const targets = [
    { recipientType: 'student', to: student.email, ...studentMsg },
    { recipientType: 'admin', to: adminEmail, ...adminMsg },
  ];

  const results = [];
  for (const target of targets) {
    let result;
    try {
      result = await sendViaProvider({
        to: target.to,
        subject: target.subject,
        html: target.html,
        text: target.text,
        attachmentPath: pdfPath,
        attachmentName,
      });
    } catch (err) {
      result = {
        status: 'failed',
        provider: getConfiguredProvider(),
        messageId: null,
        error: err.message || 'Email delivery failed',
      };
    }

    await logEmailResult({
      registrationId: registration.id,
      recipientType: target.recipientType,
      recipientEmail: target.to,
      subject: target.subject,
      result,
    });
    results.push({ recipientType: target.recipientType, to: target.to, ...result });
  }

  return results;
}

async function retrySingleEmail({ emailLog, registration, student, settings, pdfPath }) {
  const attachmentName = path.basename(pdfPath);
  const msg =
    emailLog.recipient_type === 'admin'
      ? buildAdminEmailContent({ registration, student })
      : buildStudentEmailContent({ registration, student, settings });

  let result;
  try {
    result = await sendViaProvider({
      to: emailLog.recipient_email,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      attachmentPath: pdfPath,
      attachmentName,
    });
  } catch (err) {
    result = {
      status: 'failed',
      provider: getConfiguredProvider(),
      messageId: null,
      error: err.message || 'Email retry failed',
    };
  }

  await logEmailResult({
    registrationId: registration.id,
    recipientType: emailLog.recipient_type,
    recipientEmail: emailLog.recipient_email,
    subject: msg.subject,
    result,
  });

  return result;
}

module.exports = {
  getConfiguredProvider,
  dispatchRegistrationEmails,
  retrySingleEmail,
};
