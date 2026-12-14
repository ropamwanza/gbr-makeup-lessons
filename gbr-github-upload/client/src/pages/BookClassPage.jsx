import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Info, Lock, Sparkles, Upload } from 'lucide-react';
import { apiPost } from '../api';

const COMPLEXIONS = ['Fair', 'Light', 'Medium', 'Tan', 'Deep', 'Rich', 'Dark', 'Very Deep'];
const UNDERTONES = ['Warm', 'Cool', 'Neutral', 'Olive', 'Unsure'];
const SKIN_TYPES = ['Oily', 'Dry', 'Combination', 'Normal', 'Sensitive', 'Unsure'];

function generateClientKey() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `gbr-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function BookClassPage({ packages, settings, capabilities }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const mainPackages = useMemo(() => (packages || []).filter((p) => !p.is_addon), [packages]);
  const addonPackage = useMemo(() => (packages || []).find((p) => p.is_addon), [packages]);

  const initialPkg = ['A', 'B', 'C'].includes((searchParams.get('package') || '').toUpperCase())
    ? searchParams.get('package').toUpperCase()
    : 'A';

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    campusOption: '',
    packageCode: initialPkg,
    oneOnOneAddon: searchParams.get('addon') === 'true',
    isReturningStudent: false,
    alreadyReceivedKit: false,
    skinComplexion: '',
    skinUndertone: '',
    skinType: '',
    notes: '',
    paymentMethod: 'EcoCash',
  });

  const [skinPhoto, setSkinPhoto] = useState(null);
  const [quoteData, setQuoteData] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [idempotencyKey] = useState(() => generateClientKey());

  useEffect(() => {
    if (!mainPackages.some((p) => p.code === form.packageCode) && mainPackages.length > 0) {
      setForm((prev) => ({ ...prev, packageCode: mainPackages[0].code }));
    }
  }, [mainPackages, form.packageCode]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      if (!form.packageCode) return;
      setQuoteLoading(true);
      try {
        const res = await apiPost('/api/public/calculate-quote', {
          packageCode: form.packageCode,
          oneOnOneAddon: form.oneOnOneAddon,
          isReturningStudent: form.isReturningStudent,
          alreadyReceivedKit: form.alreadyReceivedKit,
          email: form.email,
          paymentMethod: form.paymentMethod,
        });
        if (active) {
          setQuoteData(res);
          if (res.recognizedReturningKit && !form.isReturningStudent) {
            setForm((prev) => ({ ...prev, isReturningStudent: true, alreadyReceivedKit: true }));
          }
        }
      } catch {
        // Ignore transient quote errors while typing
      } finally {
        if (active) setQuoteLoading(false);
      }
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    form.packageCode,
    form.oneOnOneAddon,
    form.isReturningStudent,
    form.alreadyReceivedKit,
    form.email,
    form.paymentMethod,
  ]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!form.campusOption) {
      setError('Please select whether you are registering for On Campus or Off Campus.');
      return;
    }
    if (!form.skinComplexion || !form.skinUndertone || !form.skinType) {
      setError('Please complete your skin complexion, undertone, and skin type.');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('fullName', form.fullName);
      fd.append('email', form.email);
      fd.append('phone', form.phone);
      fd.append('campusOption', form.campusOption);
      fd.append('packageCode', form.packageCode);
      fd.append('oneOnOneAddon', String(form.oneOnOneAddon));
      fd.append('isReturningStudent', String(form.isReturningStudent));
      fd.append('alreadyReceivedKit', String(form.alreadyReceivedKit));
      fd.append('skinComplexion', form.skinComplexion);
      fd.append('skinUndertone', form.skinUndertone);
      fd.append('skinType', form.skinType);
      fd.append('notes', form.notes);
      fd.append('paymentMethod', form.paymentMethod);
      fd.append('idempotencyKey', idempotencyKey);
      if (skinPhoto) {
        fd.append('skinPhoto', skinPhoto);
      }

      const result = await apiPost('/api/public/registrations', fd, { isFormData: true });
      sessionStorage.setItem(`gbr_reg_${result.registrationRef}`, JSON.stringify(result));
      navigate(`/registration-success?ref=${encodeURIComponent(result.registrationRef)}&token=${encodeURIComponent(result.accessToken)}`);
    } catch (err) {
      setError(err.message || 'Unable to submit registration. Please review your details.');
    } finally {
      setSubmitting(false);
    }
  };

  if (settings && !settings.registrationsOpen) {
    return (
      <section className="section">
        <div className="container-narrow">
          <div className="card" style={{ textAlign: 'center', padding: 40 }}>
            <h1>Registrations Currently Closed</h1>
            <p style={{ color: 'var(--grey-soft)' }}>
              Registrations for {settings.registrationMonth} are currently closed. Please contact GBR on WhatsApp at{' '}
              {settings.whatsappNumber} for the next intake.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const p = quoteData?.pricing;
  const f = quoteData?.feeBreakdown;

  return (
    <section className="section">
      <div className="container">
        <div className="section-header">
          <h1>Book a Class — Monthly Registration</h1>
          <p>
            Registering for <strong>{settings?.registrationMonth || 'January 2027'}</strong> • Lessons commence{' '}
            <strong>{settings?.commencementDate || '16 January 2027'}</strong>. No individual class dates or time
            slots needed.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="booking-layout">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {error ? (
              <div className="alert alert-danger" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <AlertCircle size={18} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            ) : null}

            {/* 1. Student Information */}
            <div className="card">
              <h2 style={{ fontSize: '1.45rem', marginBottom: 14 }}>1. Your Details</h2>
              <div className="form-grid">
                <div className="form-group full">
                  <label className="form-label" htmlFor="fullName">
                    Full Name *
                  </label>
                  <input
                    id="fullName"
                    type="text"
                    required
                    className="form-control"
                    placeholder="e.g. Ropafadzo Mwanza"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="email">
                    Email Address *
                  </label>
                  <input
                    id="email"
                    type="email"
                    required
                    className="form-control"
                    placeholder="you@example.com"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="phone">
                    Phone / WhatsApp Number *
                  </label>
                  <input
                    id="phone"
                    type="tel"
                    required
                    className="form-control"
                    placeholder="+263 77..."
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </div>

                <div className="form-group full" style={{ marginBottom: 0 }}>
                  <label className="form-label">Are you a returning GBR student? *</label>
                  <div className="choice-grid">
                    {[
                      { label: 'No — New Student', val: false },
                      { label: 'Yes — Returning Student', val: true },
                    ].map((opt) => (
                      <button
                        key={String(opt.val)}
                        type="button"
                        className={`choice-tile ${form.isReturningStudent === opt.val ? 'selected' : ''}`}
                        onClick={() =>
                          setForm({
                            ...form,
                            isReturningStudent: opt.val,
                            alreadyReceivedKit: opt.val ? form.alreadyReceivedKit : false,
                          })
                        }
                      >
                        <strong>{opt.label}</strong>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {quoteData?.recognizedReturningKit ? (
                <div className="alert alert-success" style={{ marginTop: 14, marginBottom: 0, display: 'flex', gap: 10 }}>
                  <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>
                    Returning student recognised! You have already received your GBR makeup kit, so Package A is
                    automatically set to the <strong>$25.00/month</strong> returning rate.
                  </span>
                </div>
              ) : null}
            </div>

            {/* 2. Campus Selection */}
            <div className="card">
              <h2 style={{ fontSize: '1.45rem', marginBottom: 6 }}>2. Campus Selection *</h2>
              <p style={{ color: 'var(--grey-soft)', fontSize: '0.9rem', marginTop: 0 }}>
                Select whether you will attend On Campus or Off Campus lessons.
              </p>

              <div className="choice-grid">
                {[
                  { value: 'On Campus', desc: settings?.onCampusDetails },
                  { value: 'Off Campus', desc: settings?.offCampusDetails },
                ].map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={`choice-tile ${form.campusOption === c.value ? 'selected' : ''}`}
                    onClick={() => setForm({ ...form, campusOption: c.value })}
                  >
                    <strong style={{ display: 'block', marginBottom: 4 }}>{c.value}</strong>
                    <span style={{ fontSize: '0.82rem', color: 'var(--grey-soft)' }}>{c.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Package & Add-on Selection */}
            <div className="card">
              <h2 style={{ fontSize: '1.45rem', marginBottom: 6 }}>3. Monthly Package Selection *</h2>
              <p style={{ color: 'var(--grey-soft)', fontSize: '0.9rem', marginTop: 0 }}>
                Choose one main package (A, B, or C). You may optionally add Package D (One-on-One Lesson) below.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {mainPackages.map((pkg) => {
                  const selected = form.packageCode === pkg.code;
                  const showReturningRate =
                    pkg.code === 'A' &&
                    pkg.returning_price_usd &&
                    (quoteData?.recognizedReturningKit || (form.isReturningStudent && form.alreadyReceivedKit));

                  return (
                    <button
                      key={pkg.code}
                      type="button"
                      className={`choice-tile ${selected ? 'selected' : ''}`}
                      onClick={() => setForm({ ...form, packageCode: pkg.code })}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                        <strong>{pkg.name}</strong>
                        <strong style={{ color: 'var(--rose-deep)', whiteSpace: 'nowrap' }}>
                          ${Number(showReturningRate ? pkg.returning_price_usd : pkg.price_usd).toFixed(2)}
                          {pkg.code === 'A' && !showReturningRate ? ' (1st mo)' : '/mo'}
                        </strong>
                      </div>
                      <div style={{ fontSize: '0.84rem', color: 'var(--grey-soft)', marginTop: 4 }}>
                        {pkg.description}
                      </div>
                      {pkg.in_class_products_note ? (
                        <div style={{ fontSize: '0.8rem', color: 'var(--brown-deep)', marginTop: 4, fontWeight: 500 }}>
                          {pkg.in_class_products_note}
                        </div>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {form.packageCode === 'A' && form.isReturningStudent && !quoteData?.recognizedReturningKit ? (
                <div className="alert alert-info" style={{ marginTop: 14, marginBottom: 0 }}>
                  <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.alreadyReceivedKit}
                      onChange={(e) => setForm({ ...form, alreadyReceivedKit: e.target.checked })}
                      style={{ marginTop: 4 }}
                    />
                    <span>
                      <strong>I have already received my GBR personal makeup kit</strong> in a previous month (apply
                      the $25.00/month returning rate — subject to admin confirmation).
                    </span>
                  </label>
                </div>
              ) : null}

              {addonPackage ? (
                <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border-soft)' }}>
                  <label className="form-label">
                    Optional Add-On: {addonPackage.name} (+${Number(addonPackage.price_usd).toFixed(2)})
                  </label>
                  <p style={{ fontSize: '0.84rem', color: 'var(--grey-soft)', margin: '0 0 10px' }}>
                    {addonPackage.description}
                  </p>
                  <div className="choice-grid">
                    {[
                      { label: 'No Add-On', val: false },
                      { label: `Yes — Add One-On-One Lesson (+$${Number(addonPackage.price_usd).toFixed(2)})`, val: true },
                    ].map((opt) => (
                      <button
                        key={String(opt.val)}
                        type="button"
                        className={`choice-tile ${form.oneOnOneAddon === opt.val ? 'selected' : ''}`}
                        onClick={() => setForm({ ...form, oneOnOneAddon: opt.val })}
                      >
                        <strong>{opt.label}</strong>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            {/* 4. Skin Profile */}
            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <Sparkles size={18} color="#C77D95" />
                <h2 style={{ fontSize: '1.45rem', margin: 0 }}>4. Skin Profile (Preliminary Guidance)</h2>
              </div>
              <p style={{ color: 'var(--grey-soft)', fontSize: '0.88rem', marginTop: 4 }}>
                Helps with foundation and product recommendations. Note: skin matching is preliminary guidance and does
                not guarantee an exact foundation shade.
              </p>

              <div className="form-grid">
                <div className="form-group">
                  <label className="form-label" htmlFor="skinComplexion">
                    Skin Shade / Complexion *
                  </label>
                  <select
                    id="skinComplexion"
                    required
                    className="form-control"
                    value={form.skinComplexion}
                    onChange={(e) => setForm({ ...form, skinComplexion: e.target.value })}
                  >
                    <option value="">Select complexion</option>
                    {COMPLEXIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="skinUndertone">
                    Undertone *
                  </label>
                  <select
                    id="skinUndertone"
                    required
                    className="form-control"
                    value={form.skinUndertone}
                    onChange={(e) => setForm({ ...form, skinUndertone: e.target.value })}
                  >
                    <option value="">Select undertone</option>
                    {UNDERTONES.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="skinType">
                    Skin Type *
                  </label>
                  <select
                    id="skinType"
                    required
                    className="form-control"
                    value={form.skinType}
                    onChange={(e) => setForm({ ...form, skinType: e.target.value })}
                  >
                    <option value="">Select skin type</option>
                    {SKIN_TYPES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="skinPhoto">
                    Optional Natural-Light Photograph
                  </label>
                  <label
                    htmlFor="skinPhoto"
                    className="form-control"
                    style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}
                  >
                    <Upload size={16} color="#C77D95" />
                    <span style={{ fontSize: '0.86rem', color: 'var(--grey-soft)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {skinPhoto ? skinPhoto.name : 'Choose JPG/PNG photo (optional)'}
                    </span>
                  </label>
                  <input
                    id="skinPhoto"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    style={{ display: 'none' }}
                    onChange={(e) => setSkinPhoto(e.target.files?.[0] || null)}
                  />
                </div>

                <div className="form-group full" style={{ marginBottom: 0 }}>
                  <label className="form-label" htmlFor="notes">
                    Optional Additional Notes
                  </label>
                  <textarea
                    id="notes"
                    rows={3}
                    className="form-control"
                    placeholder="Allergies, preferred products, or questions for your instructor..."
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
                </div>
              </div>

              <div className="alert alert-info" style={{ marginTop: 14, marginBottom: 0, fontSize: '0.83rem', display: 'flex', gap: 8 }}>
                <Lock size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  <strong>Privacy Notice:</strong> Your personal details and any uploaded natural-light photograph are
                  stored privately and used solely by GBR to manage your lesson registration and preliminary shade
                  preparation. They are never shared publicly or with other students.
                </span>
              </div>
            </div>

            {/* 5. Payment Method */}
            <div className="card">
              <h2 style={{ fontSize: '1.45rem', marginBottom: 6 }}>5. Payment Method</h2>
              <p style={{ color: 'var(--grey-soft)', fontSize: '0.88rem', marginTop: 0 }}>
                EcoCash is our preferred payment method. You will never be asked for your EcoCash PIN.
              </p>

              <div className="choice-grid">
                <button
                  type="button"
                  className={`choice-tile ${form.paymentMethod === 'EcoCash' ? 'selected' : ''}`}
                  onClick={() => setForm({ ...form, paymentMethod: 'EcoCash' })}
                >
                  <strong>EcoCash (Preferred)</strong>
                  <div style={{ fontSize: '0.82rem', color: 'var(--grey-soft)', marginTop: 3 }}>
                    Pay deposit + transparent EcoCash fee, then upload proof for verification.
                  </div>
                </button>

                {capabilities?.paynowConfigured ? (
                  <button
                    type="button"
                    className={`choice-tile ${form.paymentMethod === 'Paynow' ? 'selected' : ''}`}
                    onClick={() => setForm({ ...form, paymentMethod: 'Paynow' })}
                  >
                    <strong>Paynow Online</strong>
                    <div style={{ fontSize: '0.82rem', color: 'var(--grey-soft)', marginTop: 3 }}>
                      Pay securely via Paynow checkout.
                    </div>
                  </button>
                ) : null}

                <button
                  type="button"
                  className={`choice-tile ${form.paymentMethod === 'Manual' ? 'selected' : ''}`}
                  onClick={() => setForm({ ...form, paymentMethod: 'Manual' })}
                >
                  <strong>Manual Payment Confirmation</strong>
                  <div style={{ fontSize: '0.82rem', color: 'var(--grey-soft)', marginTop: 3 }}>
                    Arrange direct payment with GBR and upload proof for verification.
                  </div>
                </button>
              </div>
            </div>
          </div>

          {/* Live Payment & Deposit Summary Sidebar */}
          <aside className="summary-sticky">
            <div className="card">
              <h2 style={{ fontSize: '1.45rem', marginBottom: 12 }}>Registration Summary</h2>

              <div className="summary-row">
                <span>Intake Month</span>
                <strong>{settings?.registrationMonth || 'January 2027'}</strong>
              </div>
              <div className="summary-row">
                <span>Commencement</span>
                <strong>{settings?.commencementDate || '16 January 2027'}</strong>
              </div>
              <div className="summary-row">
                <span>Campus</span>
                <strong>{form.campusOption || 'Select On / Off Campus'}</strong>
              </div>
              <div className="summary-row">
                <span>Base Package ({form.packageCode})</span>
                <strong>${p ? p.basePackagePrice.toFixed(2) : '0.00'}</strong>
              </div>
              {p?.returningKitDiscountApplied ? (
                <div className="summary-row" style={{ color: 'var(--success-text)', fontSize: '0.84rem' }}>
                  <span>Returning Kit Rate Applied</span>
                  <strong>-$15.00</strong>
                </div>
              ) : null}
              <div className="summary-row">
                <span>One-on-One Add-On</span>
                <strong>{form.oneOnOneAddon ? `+$${p ? p.addonPrice.toFixed(2) : '10.00'}` : '$0.00'}</strong>
              </div>
              <div className="summary-row total">
                <span>Total Package Price</span>
                <span>${p ? p.totalPackagePrice.toFixed(2) : '0.00'}</span>
              </div>

              <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--radius-sm)', padding: 14, marginTop: 14 }}>
                <div className="summary-row" style={{ paddingTop: 2 }}>
                  <span>Required 50% Deposit (Net to GBR)</span>
                  <strong>${p ? p.depositRequired.toFixed(2) : '0.00'}</strong>
                </div>

                {form.paymentMethod === 'EcoCash' ? (
                  <div className="summary-row">
                    <span>EcoCash Transaction Fee</span>
                    <strong>+${f ? f.transactionFee.toFixed(2) : '0.00'}</strong>
                  </div>
                ) : null}

                <div className="summary-row total" style={{ color: 'var(--rose-deep)', fontSize: '1.08rem' }}>
                  <span>Total Student Payment Now</span>
                  <span>${f ? f.totalStudentPayment.toFixed(2) : '0.00'}</span>
                </div>

                <div style={{ fontSize: '0.8rem', color: 'var(--grey-soft)', marginTop: 6 }}>
                  Net deposit received by GBR: <strong>${p ? p.depositRequired.toFixed(2) : '0.00'}</strong> • Remaining
                  50% balance payable later: <strong>${p ? p.remainingBalance.toFixed(2) : '0.00'}</strong>
                </div>
              </div>

              {form.paymentMethod === 'EcoCash' && f?.requiresConfiguration ? (
                <div className="alert alert-warning" style={{ marginTop: 14, marginBottom: 0, fontSize: '0.82rem', display: 'flex', gap: 8 }}>
                  <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>
                    Fee notice: Current EcoCash reference tariff is applied, pending administrator confirmation of live
                    merchant charges.
                  </span>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={submitting || quoteLoading}
                className="btn btn-primary"
                style={{ width: '100%', marginTop: 18 }}
              >
                {submitting ? 'Submitting Registration...' : 'Confirm Registration & Get PDF'}
              </button>

              <p style={{ fontSize: '0.78rem', color: 'var(--grey-soft)', textAlign: 'center', marginTop: 10, marginBottom: 0 }}>
                You will receive EcoCash payment details, proof upload, and your GBR PDF receipt on the next screen.
              </p>
            </div>
          </aside>
        </form>
      </div>
    </section>
  );
}
