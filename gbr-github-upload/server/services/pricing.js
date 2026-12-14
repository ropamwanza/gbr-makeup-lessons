function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function calculatePackagePricing({
  mainPackage,
  addonPackage,
  oneOnOneAddon = false,
  isReturningStudent = false,
  alreadyReceivedKit = false,
  existingStudent = null,
}) {
  if (!mainPackage || !mainPackage.is_active) {
    throw new Error('Selected package is not available.');
  }
  if (mainPackage.is_addon) {
    throw new Error('Package D (One-On-One Lesson Add-On) cannot be selected as a standalone package.');
  }

  let basePackagePrice = round2(mainPackage.price_usd);
  let returningKitDiscountApplied = false;
  let returningClaimUnverified = false;

  if (mainPackage.code === 'A' && mainPackage.returning_price_usd !== null && mainPackage.returning_price_usd !== undefined) {
    const dbHasKit = Boolean(existingStudent && existingStudent.has_received_kit);
    const adminForcedKitCharge = Boolean(existingStudent && existingStudent.override_charge_kit_again);

    if (dbHasKit && !adminForcedKitCharge) {
      basePackagePrice = round2(mainPackage.returning_price_usd);
      returningKitDiscountApplied = true;
    } else if (!existingStudent && isReturningStudent && alreadyReceivedKit) {
      basePackagePrice = round2(mainPackage.returning_price_usd);
      returningKitDiscountApplied = true;
      returningClaimUnverified = true;
    }
  }

  let addonPrice = 0;
  const applyAddon = Boolean(oneOnOneAddon);
  if (applyAddon) {
    if (!addonPackage || !addonPackage.is_active) {
      throw new Error('The One-On-One Lesson Add-On is currently unavailable.');
    }
    addonPrice = round2(addonPackage.price_usd);
  }

  const totalPackagePrice = round2(basePackagePrice + addonPrice);
  const depositRequired = round2(totalPackagePrice * 0.5);
  const remainingBalance = round2(totalPackagePrice - depositRequired);

  return {
    basePackagePrice,
    addonPrice,
    totalPackagePrice,
    depositRequired,
    remainingBalance,
    returningKitDiscountApplied,
    returningClaimUnverified,
  };
}

function findMatchingBracket(amount, brackets = []) {
  if (!Array.isArray(brackets) || brackets.length === 0) return null;
  const sorted = [...brackets].sort((a, b) => Number(a.minAmount) - Number(b.minAmount));
  for (const b of sorted) {
    if (amount >= Number(b.minAmount) && amount <= Number(b.maxAmount)) {
      return b;
    }
  }
  if (amount > Number(sorted[sorted.length - 1].maxAmount)) {
    return sorted[sorted.length - 1];
  }
  return sorted[0];
}

function calculateEcoCashFee({ depositAmount, paymentMethod = 'EcoCash', settings }) {
  const deposit = round2(depositAmount);
  if (paymentMethod !== 'EcoCash') {
    return {
      depositRequired: deposit,
      transactionFee: 0,
      totalStudentPayment: deposit,
      expectedNetReceived: deposit,
      method: 'none',
      matchedBracket: null,
      feeScheduleConfirmed: true,
      requiresConfiguration: false,
    };
  }

  const method = settings?.ecocash_fee_method || 'gross_up_percentage';
  const confirmed = Boolean(settings?.ecocash_fee_confirmed);
  const brackets = Array.isArray(settings?.ecocash_fee_brackets_json)
    ? settings.ecocash_fee_brackets_json
    : [];

  if (method === 'manual_unconfigured' || brackets.length === 0) {
    return {
      depositRequired: deposit,
      transactionFee: 0,
      totalStudentPayment: deposit,
      expectedNetReceived: deposit,
      method,
      matchedBracket: null,
      feeScheduleConfirmed: confirmed,
      requiresConfiguration: true,
    };
  }

  const bracket = findMatchingBracket(deposit, brackets);
  const pct = Number(bracket?.percentageRate || 0);
  const fixed = Number(bracket?.fixedFee || 0);

  let transactionFee = 0;
  let totalStudentPayment = deposit;

  if (method === 'fixed_bracket') {
    transactionFee = round2(fixed);
    totalStudentPayment = round2(deposit + transactionFee);
  } else if (method === 'additive_percentage') {
    transactionFee = round2(deposit * (pct / 100) + fixed);
    totalStudentPayment = round2(deposit + transactionFee);
  } else {
    // gross_up_percentage: guarantees net after rate deduction equals deposit
    const divisor = 1 - pct / 100;
    if (divisor <= 0) {
      throw new Error('Invalid EcoCash fee percentage bracket (must be under 100%).');
    }
    totalStudentPayment = round2((deposit + fixed) / divisor);
    transactionFee = round2(totalStudentPayment - deposit);
  }

  return {
    depositRequired: deposit,
    transactionFee,
    totalStudentPayment,
    expectedNetReceived: deposit,
    method,
    matchedBracket: bracket,
    feeScheduleConfirmed: confirmed,
    requiresConfiguration: !confirmed,
  };
}

module.exports = {
  round2,
  calculatePackagePricing,
  calculateEcoCashFee,
  findMatchingBracket,
};
