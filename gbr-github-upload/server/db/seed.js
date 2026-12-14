const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../config');
const db = require('./index');

const DEFAULT_ECOCASH_BRACKETS = [
  {
    id: 'tier-1',
    label: 'Up to $5.00 (Zero-rated)',
    minAmount: 0,
    maxAmount: 5,
    percentageRate: 0,
    fixedFee: 0,
    notes: 'EcoCash USD tariff: $0.00 - $5.00 is free (0% EcoCash fee, 0% IMTT).',
  },
  {
    id: 'tier-2',
    label: '$5.01 to $200.00 (Standard Merchant + IMTT)',
    minAmount: 5.01,
    maxAmount: 200,
    percentageRate: 4.0,
    fixedFee: 0,
    notes: 'EcoCash USD Merchant tariff (ecocash.co.zw): 2.0% EcoCash service fee + 2.0% statutory IMTT = 4.0%.',
  },
  {
    id: 'tier-3',
    label: '$200.01 to $1,000.00 (Upper Merchant + IMTT)',
    minAmount: 200.01,
    maxAmount: 1000,
    percentageRate: 4.1,
    fixedFee: 0,
    notes: 'EcoCash USD Merchant tariff (ecocash.co.zw): 2.1% EcoCash service fee + 2.0% statutory IMTT = 4.1%.',
  },
];

const DEFAULT_FAQS = [
  {
    id: 'faq-1',
    question: 'Am I booking individual class dates or a monthly lesson registration?',
    answer:
      'You are registering for the monthly makeup lessons programme. You do not need to select Saturday, Sunday, or individual time slots during registration. Once registered, GBR shares the schedule arrangements for your On Campus or Off Campus option.',
  },
  {
    id: 'faq-2',
    question: 'When do lessons commence?',
    answer:
      'Lessons officially commence on 16 January 2027 (or the current commencement date displayed on the registration page).',
  },
  {
    id: 'faq-3',
    question: 'How does the 50% deposit work?',
    answer:
      'A 50% deposit of your total monthly package secures your place. If you select the $10 One-On-One Lesson Add-On, it is added to your package price before calculating the 50% deposit. The remaining 50% balance is payable according to GBR arrangements.',
  },
  {
    id: 'faq-4',
    question: 'Why does EcoCash show a transaction fee?',
    answer:
      'EcoCash applies transaction charges and statutory IMTT tax on transfers above $5.00. To ensure GBR receives your exact required 50% deposit net of fees, the applicable EcoCash charge is transparently calculated and added to your total payment before you send.',
  },
  {
    id: 'faq-5',
    question: 'What is the difference between Package A and Package B?',
    answer:
      'Package A ($40 first month) includes a personal take-home makeup kit, and subsequent months are $25 once you have received your kit. Package B ($30/month) provides makeup products and tools for use during in-person classes only — they are not a take-home kit.',
  },
  {
    id: 'faq-6',
    question: 'How does returning-student pricing work for Package A?',
    answer:
      'Returning students who have already received their GBR makeup kit are automatically recognised by email or returning status and charged the $25 monthly rate instead of $40.',
  },
];

const DEFAULT_PACKAGES = [
  {
    code: 'A',
    name: 'Package A — Lessons + Makeup Kit',
    subtitle: 'Includes a personal take-home makeup kit',
    description:
      'Monthly makeup lessons paired with your own personal makeup kit in your first month. Returning students who have already received their kit pay $25/month for subsequent months.',
    price_usd: 40,
    returning_price_usd: 25,
    includes_kit: true,
    in_class_products_note: 'Includes a personal makeup kit provided as part of your first month.',
    is_addon: false,
    is_active: true,
    sort_order: 1,
  },
  {
    code: 'B',
    name: 'Package B — Lessons + Makeup Provided in Class',
    subtitle: 'In-class products & tools provided during lessons',
    description:
      'Monthly makeup lessons with makeup products and tools provided for you to use during in-person sessions. Note: these products are for in-class use and are not a take-home kit.',
    price_usd: 30,
    returning_price_usd: null,
    includes_kit: false,
    in_class_products_note: 'Provided for use during in-person classes only (not a take-home kit).',
    is_addon: false,
    is_active: true,
    sort_order: 2,
  },
  {
    code: 'C',
    name: 'Package C — Lessons + Your Own Makeup',
    subtitle: 'Bring your own products and tools',
    description:
      'Monthly makeup lessons where you bring your own makeup products and tools, learn how to get the best out of what you already own, and build confident everyday technique.',
    price_usd: 25,
    returning_price_usd: null,
    includes_kit: false,
    in_class_products_note: 'Students bring their own makeup products and tools.',
    is_addon: false,
    is_active: true,
    sort_order: 3,
  },
  {
    code: 'D',
    name: 'Package D — One-On-One Lesson Add-On',
    subtitle: 'Optional personalised 1-on-1 session add-on',
    description:
      'Add a dedicated one-on-one makeup lesson to Package A, B, or C for personalised guidance tailored to your features, products, and goals. Cannot be booked alone.',
    price_usd: 10,
    returning_price_usd: null,
    includes_kit: false,
    in_class_products_note: 'Optional add-on combined with Package A, B, or C.',
    is_addon: true,
    is_active: true,
    sort_order: 4,
  },
];

async function seedDatabase() {
  const now = new Date().toISOString();

  // 1. Seed single admin user (only if admin_users is empty — no public admin registration)
  const existingAdmin = await db.queryOne('SELECT id, email FROM admin_users LIMIT 1');
  if (!existingAdmin) {
    const hash = await bcrypt.hash(config.ADMIN_INITIAL_PASSWORD, 12);
    const isDefaultFallback = config.ADMIN_INITIAL_PASSWORD === 'GBR@Admin2027!ChangeMe';
    await db.execute(
      `INSERT INTO admin_users (id, email, password_hash, must_change_password, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), config.ADMIN_EMAIL, hash, isDefaultFallback, now, now]
    );
  }

  // 2. Seed packages if missing
  for (const pkg of DEFAULT_PACKAGES) {
    const existing = await db.queryOne('SELECT code FROM packages WHERE code = ?', [pkg.code]);
    if (!existing) {
      await db.execute(
        `INSERT INTO packages
          (code, name, subtitle, description, price_usd, returning_price_usd, includes_kit, in_class_products_note, is_addon, is_active, sort_order, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          pkg.code,
          pkg.name,
          pkg.subtitle,
          pkg.description,
          pkg.price_usd,
          pkg.returning_price_usd,
          pkg.includes_kit,
          pkg.in_class_products_note,
          pkg.is_addon,
          pkg.is_active,
          pkg.sort_order,
          now,
        ]
      );
    }
  }

  // 3. Seed site_settings row (id = 1)
  const existingSettings = await db.queryOne('SELECT id FROM site_settings WHERE id = 1');
  if (!existingSettings) {
    await db.execute(
      `INSERT INTO site_settings (
        id, business_name, tagline, registration_month, commencement_date, registrations_open,
        on_campus_details, off_campus_details, whatsapp_number, whatsapp_link, admin_email,
        ecocash_merchant_name, ecocash_number, ecocash_merchant_code, ecocash_instructions,
        payment_balance_instructions, announcement_banner, ecocash_fee_method,
        ecocash_fee_confirmed, ecocash_fee_source_note, ecocash_fee_brackets_json, faqs_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        1,
        'GBR',
        'On and Off Campus Makeup Lessons',
        'January 2027',
        '16 January 2027',
        true,
        'On-campus monthly makeup lessons are held at the designated campus venue. Exact room details and session guidelines are shared with confirmed students ahead of commencement.',
        'Off-campus monthly makeup lessons are held at the designated GBR off-campus venue. Exact location details are shared with confirmed students ahead of commencement.',
        '+263 777 731 764',
        'https://wa.me/263777731764',
        config.ADMIN_EMAIL,
        'GBR Makeup Lessons',
        'Admin: Configure EcoCash number in Settings',
        '',
        'Send the exact Total Student Payment shown below via EcoCash (Send Money / Pay Merchant) using your Registration Reference. Upload your payment screenshot afterwards for verification. Never share your EcoCash PIN with anyone.',
        'The remaining 50% balance is payable according to GBR payment arrangements.',
        '',
        'gross_up_percentage',
        false,
        'Pre-loaded reference from EcoCash Zimbabwe USD Merchant tariffs (ecocash.co.zw): $0-$5.00 Free; $5.01-$200.00 2.0% EcoCash + 2.0% IMTT (4.0%); $200.01-$1,000.00 2.1% EcoCash + 2.0% IMTT (4.1%). Administrator must verify and confirm against live EcoCash merchant terms.',
        DEFAULT_ECOCASH_BRACKETS,
        DEFAULT_FAQS,
        now,
      ]
    );
  }
}

module.exports = {
  seedDatabase,
  DEFAULT_ECOCASH_BRACKETS,
  DEFAULT_FAQS,
  DEFAULT_PACKAGES,
};
