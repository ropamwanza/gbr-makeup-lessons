const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const config = require('../config');

const COLORS = {
  babyPink: '#F8DDE6',
  blushPink: '#F2C6D5',
  ivory: '#FFFBFA',
  dustyRose: '#C77D95',
  deepBrown: '#49343A',
  softGrey: '#6E5F63',
  border: '#E9CFD8',
  verifiedBg: '#EAF4EC',
  verifiedText: '#2A5B36',
  pendingBg: '#FFF4E2',
  pendingText: '#7D4E1D',
  awaitingBg: '#FCEBF0',
  awaitingText: '#7C3950',
};

function fmtMoney(val) {
  const num = Number(val || 0);
  return `$${num.toFixed(2)}`;
}

function fmtDate(iso) {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return String(iso);
  }
}

function getStatusBadgeStyle(paymentStatus) {
  if (paymentStatus === 'Fully Paid' || paymentStatus === 'Deposit Verified') {
    return { bg: COLORS.verifiedBg, text: COLORS.verifiedText, title: paymentStatus.toUpperCase() };
  }
  if (paymentStatus === 'Payment Pending Verification') {
    return {
      bg: COLORS.pendingBg,
      text: COLORS.pendingText,
      title: 'PAYMENT PENDING VERIFICATION',
    };
  }
  return {
    bg: COLORS.awaitingBg,
    text: COLORS.awaitingText,
    title: 'REGISTRATION CONFIRMATION — AWAITING PAYMENT',
  };
}

async function generateRegistrationPdf({ registration, student, payments = [], settings }) {
  const fileName = `${registration.registration_ref}.pdf`;
  const filePath = path.join(config.PDF_DIR, fileName);

  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 44,
      info: {
        Title: `GBR Registration & Receipt — ${registration.registration_ref}`,
        Author: 'GBR — On and Off Campus Makeup Lessons',
        Subject: `Monthly Makeup Lessons Registration (${registration.registration_month})`,
      },
    });

    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    const pageWidth = doc.page.width;
    const contentWidth = pageWidth - 88;
    const leftX = 44;

    // Ivory full page backdrop
    doc.rect(0, 0, pageWidth, doc.page.height).fill(COLORS.ivory);

    // Top soft baby pink header banner
    doc.rect(0, 0, pageWidth, 118).fill(COLORS.babyPink);
    doc.rect(0, 115, pageWidth, 3).fill(COLORS.dustyRose);

    // Monogram emblem circle
    doc.save();
    doc.circle(leftX + 26, 58, 24).fill(COLORS.ivory).strokeColor(COLORS.dustyRose).lineWidth(1.5).stroke();
    doc
      .fillColor(COLORS.deepBrown)
      .font('Times-Bold')
      .fontSize(15)
      .text('GBR', leftX + 2, 51, { width: 48, align: 'center' });
    doc.restore();

    // Brand Title & Tagline
    doc
      .fillColor(COLORS.deepBrown)
      .font('Times-Bold')
      .fontSize(24)
      .text('GBR', leftX + 64, 32);

    doc
      .fillColor(COLORS.deepBrown)
      .font('Helvetica')
      .fontSize(10.5)
      .text('On and Off Campus Makeup Lessons', leftX + 64, 60);

    doc
      .fillColor(COLORS.softGrey)
      .font('Helvetica')
      .fontSize(8.5)
      .text('Official Monthly Registration Confirmation & Payment Receipt', leftX + 64, 77);

    // Right-hand Reference Box
    const refBoxW = 190;
    const refBoxX = pageWidth - 44 - refBoxW;
    doc.roundedRect(refBoxX, 28, refBoxW, 64, 6).fill(COLORS.ivory).strokeColor(COLORS.blushPink).lineWidth(1).stroke();
    doc
      .fillColor(COLORS.softGrey)
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text('REGISTRATION REFERENCE', refBoxX + 12, 37);
    doc
      .fillColor(COLORS.deepBrown)
      .font('Helvetica-Bold')
      .fontSize(12)
      .text(registration.registration_ref, refBoxX + 12, 50);
    doc
      .fillColor(COLORS.softGrey)
      .font('Helvetica')
      .fontSize(8)
      .text(`Issued: ${fmtDate(registration.created_at)}`, refBoxX + 12, 70);

    let y = 136;

    // Status Banner (clearly distinguishes Registration Confirmation, Pending Verification, Deposit Verified, Fully Paid)
    const badge = getStatusBadgeStyle(registration.payment_status);
    doc.roundedRect(leftX, y, contentWidth, 32, 6).fill(badge.bg).strokeColor(COLORS.border).lineWidth(0.75).stroke();
    doc
      .fillColor(badge.text)
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(`STATUS: ${badge.title}`, leftX + 14, y + 11, { width: contentWidth - 28 });

    y += 46;

    // Two-column section: Student Details & Class Registration Details
    const colGap = 16;
    const colW = (contentWidth - colGap) / 2;

    const drawCard = (x, topY, w, h, title, rows) => {
      doc.roundedRect(x, topY, w, h, 8).fill('#FFFFFF').strokeColor(COLORS.border).lineWidth(0.9).stroke();
      doc.rect(x, topY, w, 24).fill(COLORS.babyPink);
      doc
        .fillColor(COLORS.deepBrown)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text(title, x + 12, topY + 8);

      let rowY = topY + 34;
      for (const [label, value] of rows) {
        doc
          .fillColor(COLORS.softGrey)
          .font('Helvetica')
          .fontSize(8)
          .text(label, x + 12, rowY, { width: 92 });
        doc
          .fillColor(COLORS.deepBrown)
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .text(String(value || '-'), x + 106, rowY, { width: w - 118 });
        rowY += 20;
      }
    };

    const studentRows = [
      ['Full Name', student.full_name],
      ['Email Address', student.email],
      ['Phone Number', student.phone],
      ['Returning Student', registration.is_returning_student ? 'Yes' : 'No'],
      ['Skin Profile', `${registration.skin_complexion} / ${registration.skin_undertone} / ${registration.skin_type}`],
    ];

    const addonText = registration.one_on_one_addon
      ? `Yes (+${fmtMoney(registration.addon_price)})`
      : 'No';

    const regRows = [
      ['Campus Selection', registration.campus_option],
      ['Selected Package', registration.package_name],
      ['One-on-One Add-On', addonText],
      ['Registration Month', registration.registration_month],
      ['Lessons Commence', registration.commencement_date],
    ];

    const cardHeight = 142;
    drawCard(leftX, y, colW, cardHeight, 'STUDENT DETAILS', studentRows);
    drawCard(leftX + colW + colGap, y, colW, cardHeight, 'LESSON & PACKAGE DETAILS', regRows);

    y += cardHeight + 18;

    // Payment & EcoCash Fee Breakdown Table
    const tableHeight = 198;
    doc.roundedRect(leftX, y, contentWidth, tableHeight, 8).fill('#FFFFFF').strokeColor(COLORS.border).lineWidth(0.9).stroke();
    doc.rect(leftX, y, contentWidth, 26).fill(COLORS.babyPink);
    doc
      .fillColor(COLORS.deepBrown)
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text('PAYMENT & DEPOSIT BREAKDOWN', leftX + 14, y + 8);

    const breakdownRows = [
      [
        'Base Package Price',
        registration.returning_kit_discount_applied
          ? `${fmtMoney(registration.base_package_price)} (Returning student rate applied — kit already received)`
          : fmtMoney(registration.base_package_price),
      ],
      [
        'One-On-One Lesson Add-On (Package D)',
        registration.one_on_one_addon ? fmtMoney(registration.addon_price) : '$0.00 (Not selected)',
      ],
      ['Total Monthly Package Price', fmtMoney(registration.total_package_price), true],
      ['Required 50% Deposit (Net to GBR)', fmtMoney(registration.deposit_required)],
      [
        registration.payment_method === 'EcoCash'
          ? 'EcoCash Transaction Fee (charged so GBR nets full deposit)'
          : 'Transaction Fee',
        fmtMoney(registration.ecocash_fee),
      ],
      ['Total Student Deposit Payment (Deposit + Fee)', fmtMoney(registration.total_deposit_payable), true],
      ['Verified Deposit Paid to Date', fmtMoney(registration.deposit_paid)],
      ['Verified Balance Paid to Date', fmtMoney(registration.balance_paid || 0)],
      ['Outstanding Balance Remaining', fmtMoney(registration.outstanding_balance), true],
    ];

    let rowY = y + 36;
    for (const [label, val, bold] of breakdownRows) {
      if (bold) {
        doc.rect(leftX + 10, rowY - 3, contentWidth - 20, 17).fill('#FDF5F7');
      }
      doc
        .fillColor(bold ? COLORS.deepBrown : COLORS.softGrey)
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(8.5)
        .text(label, leftX + 14, rowY, { width: 320 });
      doc
        .fillColor(COLORS.deepBrown)
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(8.5)
        .text(val, leftX + 335, rowY, { width: contentWidth - 350, align: 'right' });
      rowY += 18;
    }

    y += tableHeight + 14;

    // Payment Method & Verification Notice
    const latestPayment = payments[0] || null;
    doc.roundedRect(leftX, y, contentWidth, 68, 8).fill('#FFFFFF').strokeColor(COLORS.border).lineWidth(0.8).stroke();
    doc
      .fillColor(COLORS.deepBrown)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('PAYMENT STATUS & VERIFICATION NOTES', leftX + 14, y + 10);

    doc
      .fillColor(COLORS.softGrey)
      .font('Helvetica')
      .fontSize(8.3)
      .text(
        `Payment Method: ${registration.payment_method}   |   Payment Status: ${registration.payment_status}` +
          (latestPayment ? `   |   Payment Ref: ${latestPayment.payment_reference}` : ''),
        leftX + 14,
        y + 26,
        { width: contentWidth - 28 }
      );

    let verificationExplanation =
      'Only verified payments approved by GBR administration are recorded as Deposit Paid. Unverified proof uploads remain marked as Payment Pending Verification.';
    if (registration.payment_status === 'Deposit Verified') {
      verificationExplanation =
        'Your 50% deposit has been verified and your monthly place is secured. The remaining 50% balance is payable according to GBR arrangements.';
    } else if (registration.payment_status === 'Fully Paid') {
      verificationExplanation =
        'Your monthly package fees have been verified and paid in full. Thank you for registering with GBR.';
    }

    doc
      .fillColor(COLORS.deepBrown)
      .font('Helvetica')
      .fontSize(8.2)
      .text(verificationExplanation, leftX + 14, y + 41, { width: contentWidth - 28 });

    y += 82;

    // Campus & Skin Matching Disclaimer
    doc
      .fillColor(COLORS.softGrey)
      .font('Helvetica')
      .fontSize(7.8)
      .text(
        'Note: Skin profile information (and any uploaded natural-light photograph) is used strictly for preliminary product guidance and does not guarantee an exact foundation shade match.',
        leftX,
        y,
        { width: contentWidth }
      );

    // Bottom Footer
    const footerY = doc.page.height - 62;
    doc.rect(0, footerY, pageWidth, 62).fill(COLORS.babyPink);
    doc
      .fillColor(COLORS.deepBrown)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('GBR — On and Off Campus Makeup Lessons', leftX, footerY + 14, {
        width: contentWidth,
        align: 'center',
      });
    doc
      .fillColor(COLORS.softGrey)
      .font('Helvetica')
      .fontSize(8.5)
      .text(
        `WhatsApp: ${settings?.whatsapp_number || '+263 777 731 764'}   •   Email: ${
          settings?.admin_email || config.ADMIN_EMAIL
        }`,
        leftX,
        footerY + 31,
        { width: contentWidth, align: 'center' }
      );

    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });

  return filePath;
}

module.exports = {
  generateRegistrationPdf,
};
