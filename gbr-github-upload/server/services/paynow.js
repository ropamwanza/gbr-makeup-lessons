const crypto = require('crypto');
const config = require('../config');

function isPaynowConfigured() {
  return Boolean(
    config.PAYNOW_INTEGRATION_ID &&
      config.PAYNOW_INTEGRATION_ID.trim() &&
      config.PAYNOW_INTEGRATION_KEY &&
      config.PAYNOW_INTEGRATION_KEY.trim()
  );
}

function generatePaynowHash(valuesMap, integrationKey) {
  let concat = '';
  for (const val of Object.values(valuesMap)) {
    concat += String(val ?? '');
  }
  concat += integrationKey;
  return crypto.createHash('sha512').update(concat).digest('hex').toUpperCase();
}

function parsePaynowResponse(text) {
  const result = {};
  for (const pair of String(text).split('&')) {
    const [k, v] = pair.split('=');
    if (k) {
      result[decodeURIComponent(k).toLowerCase()] = decodeURIComponent((v || '').replace(/\+/g, ' '));
    }
  }
  return result;
}

async function initiatePaynowTransaction({ reference, amount, email, additionalInfo }) {
  if (!isPaynowConfigured()) {
    return {
      configured: false,
      ok: false,
      error: 'Paynow is not configured. Supply PAYNOW_INTEGRATION_ID and PAYNOW_INTEGRATION_KEY in .env.',
    };
  }

  const fields = {
    id: config.PAYNOW_INTEGRATION_ID,
    reference,
    amount: Number(amount).toFixed(2),
    additionalinfo: additionalInfo || `GBR Makeup Lessons (${reference})`,
    returnurl: config.PAYNOW_RETURN_URL || `${config.APP_BASE_URL}/registration-success?ref=${encodeURIComponent(reference)}`,
    resulturl: config.PAYNOW_RESULT_URL || `${config.APP_BASE_URL}/api/payments/paynow/webhook`,
    authemail: email,
    status: 'Message',
  };

  fields.hash = generatePaynowHash(fields, config.PAYNOW_INTEGRATION_KEY);

  const formBody = new URLSearchParams(fields).toString();
  const res = await fetch('https://www.paynow.co.zw/interface/initiatetransaction', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody,
  });

  const rawText = await res.text();
  const parsed = parsePaynowResponse(rawText);
  if (parsed.status !== 'ok') {
    return {
      configured: true,
      ok: false,
      error: parsed.error || 'Paynow initiation returned an error.',
    };
  }

  return {
    configured: true,
    ok: true,
    browserUrl: parsed.browserurl,
    pollUrl: parsed.pollurl,
  };
}

module.exports = {
  isPaynowConfigured,
  initiatePaynowTransaction,
  parsePaynowResponse,
};
