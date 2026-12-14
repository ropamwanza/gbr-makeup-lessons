import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Download, ExternalLink, Mail, ShieldCheck, Upload } from 'lucide-react';
import { apiGet, apiPost } from '../api';

export default function RegistrationSuccessPage({ settings }) {
  const [searchParams] = useSearchParams();
  const ref = searchParams.get('ref') || '';
  const token = searchParams.get('token') || '';

  const [data, setData] = useState(null);
  const [initialMeta, setInitialMeta] = useState(() => {
    try {
      const saved = sessionStorage.getItem(`gbr_reg_${ref}`);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [proofFile, setProofFile] = useState(null);
  const [senderPhone, setSenderPhone] = useState('');
  const [externalReference, setExternalReference] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState('');

  const loadRegistration = async () => {
    if (!ref || !token) {
      setError('Missing registration reference or access token.');
      setLoading(false);
      return;
    }
    try {
      const res = await apiGet(`/api/public/registrations/${encodeURIComponent(ref)}?token=${encodeURIComponent(token)}`);
      setData(res);
    } catch (err) {
      setError(err.message || 'Unable to load registration.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRegistration();
  }, [ref, token]);

  const handleUploadProof = async (e) => {
    e.preventDefault();
    setUploadNotice('');
    setError('');
    if (!proofFile) {
      setError('Please select a screenshot or PDF of your payment proof.');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('token', token);
      fd.append('proofFile', proofFile);
      fd.append('senderPhone', senderPhone);
      fd.append('externalReference', externalReference);
      const res = await apiPost(`/api/public/registrations/${encodeURIComponent(ref)}/proof`, fd, {
        isFormData: true,
      });
      setUploadNotice(res.message);
      setInitialMeta((prev) => ({ ...(prev || {}), emailResults: res.emailResults }));
      setProofFile(null);
      await loadRegistration();
    } catch (err) {
      setError(err.message || 'Failed to upload payment proof.');
    } finally {
      setUploading(false);
    }
  };

  if (loading) {
    return (
      <section className="section">
        <div className="container-narrow">
          <div className="card">Loading your GBR registration details...</div>
        </div>
      </section>
    );
  }

  if (!data) {
    return (
      <section className="section">
        <div className="container-narrow">
          <div className="card">
            <h1>Registration Not Found</h1>
            <p className="alert alert-danger">{error || 'Invalid registration link.'}</p>
            <Link to="/book" className="btn btn-primary">
              Return to Booking
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const { registration, student, payments, emailLogs } = data;
  const pdfUrl = `/api/public/registrations/${encodeURIComponent(ref)}/pdf?token=${encodeURIComponent(token)}`;
  const latestEmails = emailLogs || initialMeta?.emailResults || [];
  const studentEmailSent = latestEmails.some(
    (e) => (e.recipient_type === 'student' || e.recipientType === 'student') && e.status === 'sent'
  );
  const emailNotConfigured = latestEmails.some((e) => e.status === 'not_configured');
  const emailFailed = latestEmails.some((e) => e.status === 'failed');

  return (
    <section className="section">
      <div className="container-narrow">
        <div className="card" style={{ marginBottom: 22 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
            <div>
              <span className="package-badge">Registration Reference: {registration.registration_ref}</span>
              <h1 style={{ fontSize: '2rem', marginBottom: 4 }}>Registration Confirmation</h1>
              <p style={{ margin: 0, color: 'var(--grey-soft)' }}>
                {student.full_name} • {registration.campus_option} • {registration.registration_month} (Commencing{' '}
                {registration.commencement_date})
              </p>
            </div>
            <a href={pdfUrl} className="btn btn-primary" download>
              <Download size={17} />
              <span>Download PDF Receipt</span>
            </a>
          </div>

          <div style={{ marginTop: 18 }}>
            <span
              className={`status-pill ${
                registration.payment_status === 'Deposit Verified' || registration.payment_status === 'Fully Paid'
                  ? 'status-verified'
                  : registration.payment_status === 'Payment Pending Verification'
                  ? 'status-pending'
                  : 'status-awaiting'
              }`}
            >
              Status: {registration.payment_status}
            </span>
          </div>

          {/* Honest Email Delivery Status */}
          <div style={{ marginTop: 16 }}>
            {studentEmailSent ? (
              <div className="alert alert-success" style={{ marginBottom: 0, display: 'flex', gap: 10 }}>
                <Mail size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  Your GBR-branded PDF registration document has been emailed to <strong>{student.email}</strong> and GBR
                  administration.
                </span>
              </div>
            ) : emailNotConfigured ? (
              <div className="alert alert-warning" style={{ marginBottom: 0, display: 'flex', gap: 10 }}>
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  Your registration and PDF receipt are saved, but automated email delivery is not yet configured on the
                  server. Please download your PDF directly above.
                </span>
              </div>
            ) : emailFailed ? (
              <div className="alert alert-warning" style={{ marginBottom: 0, display: 'flex', gap: 10 }}>
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  Your registration is saved, but email delivery failed. Please download your PDF above; GBR admin can
                  also retry sending from the dashboard.
                </span>
              </div>
            ) : null}
          </div>
        </div>

        {/* Paynow checkout link if initiated */}
        {initialMeta?.paynow?.ok && initialMeta?.paynow?.browserUrl ? (
          <div className="card" style={{ marginBottom: 22 }}>
            <h2 style={{ fontSize: '1.4rem', marginBottom: 8 }}>Complete Paynow Payment</h2>
            <p style={{ color: 'var(--grey-soft)' }}>
              Click below to proceed to Paynow to pay <strong>${registration.total_deposit_payable.toFixed(2)}</strong>.
            </p>
            <a href={initialMeta.paynow.browserUrl} target="_blank" rel="noreferrer" className="btn btn-rose">
              <span>Open Paynow Checkout</span>
              <ExternalLink size={16} />
            </a>
          </div>
        ) : null}

        {/* Transparent Payment & EcoCash Instructions */}
        <div className="grid-2" style={{ marginBottom: 22 }}>
          <div className="card">
            <h2 style={{ fontSize: '1.35rem', marginBottom: 12 }}>Payment Breakdown</h2>
            <div className="summary-row">
              <span>Package</span>
              <strong>{registration.package_name}</strong>
            </div>
            <div className="summary-row">
              <span>One-on-One Add-On</span>
              <strong>{registration.one_on_one_addon ? `Yes (+$${registration.addon_price.toFixed(2)})` : 'No'}</strong>
            </div>
            <div className="summary-row">
              <span>Total Package Price</span>
              <strong>${registration.total_package_price.toFixed(2)}</strong>
            </div>
            <div className="summary-row">
              <span>Required 50% Deposit (Net to GBR)</span>
              <strong>${registration.deposit_required.toFixed(2)}</strong>
            </div>
            <div className="summary-row">
              <span>{registration.payment_method === 'EcoCash' ? 'EcoCash Transaction Fee' : 'Transaction Fee'}</span>
              <strong>${registration.ecocash_fee.toFixed(2)}</strong>
            </div>
            <div className="summary-row total" style={{ color: 'var(--rose-deep)' }}>
              <span>Total Deposit Payment</span>
              <span>${registration.total_deposit_payable.toFixed(2)}</span>
            </div>
            <div className="summary-row">
              <span>Verified Paid to Date</span>
              <strong>${(registration.deposit_paid + (registration.balance_paid || 0)).toFixed(2)}</strong>
            </div>
            <div className="summary-row">
              <span>Outstanding Balance</span>
              <strong>${registration.outstanding_balance.toFixed(2)}</strong>
            </div>
          </div>

          <div className="card">
            <h2 style={{ fontSize: '1.35rem', marginBottom: 12 }}>EcoCash Payment Details</h2>
            <p style={{ fontSize: '0.88rem', color: 'var(--grey-soft)', marginTop: 0 }}>
              {settings?.ecocashInstructions}
            </p>
            <div style={{ background: 'var(--surface-tint)', padding: 14, borderRadius: 'var(--radius-sm)', fontSize: '0.9rem' }}>
              <div>
                <strong>Account / Merchant Name:</strong> {settings?.ecocashMerchantName}
              </div>
              <div>
                <strong>EcoCash Number:</strong> {settings?.ecocashNumber}
              </div>
              {settings?.ecocashMerchantCode ? (
                <div>
                  <strong>Merchant Code:</strong> {settings.ecocashMerchantCode}
                </div>
              ) : null}
              <div>
                <strong>Exact Amount to Pay:</strong> ${registration.total_deposit_payable.toFixed(2)}
              </div>
              <div>
                <strong>Payment Reference:</strong> {payments?.[0]?.payment_reference || registration.registration_ref}
              </div>
            </div>
            <div className="alert alert-info" style={{ marginTop: 12, marginBottom: 0, fontSize: '0.82rem', display: 'flex', gap: 8 }}>
              <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>Never enter or share your EcoCash PIN or wallet password anywhere.</span>
            </div>
          </div>
        </div>

        {/* Proof Upload Form */}
        {registration.payment_status !== 'Deposit Verified' && registration.payment_status !== 'Fully Paid' ? (
          <div className="card">
            <h2 style={{ fontSize: '1.4rem', marginBottom: 8 }}>Upload Proof of Payment</h2>
            <p style={{ color: 'var(--grey-soft)', fontSize: '0.9rem', marginTop: 0 }}>
              Once you have paid <strong>${registration.total_deposit_payable.toFixed(2)}</strong>, upload your EcoCash
              screenshot or confirmation PDF below. Your status will update to{' '}
              <strong>Payment Pending Verification</strong> until GBR administration confirms receipt.
            </p>

            {error ? <div className="alert alert-danger">{error}</div> : null}
            {uploadNotice ? (
              <div className="alert alert-success" style={{ display: 'flex', gap: 8 }}>
                <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
                <span>{uploadNotice}</span>
              </div>
            ) : null}

            <form onSubmit={handleUploadProof}>
              <div className="form-grid">
                <div className="form-group">
                  <label className="form-label" htmlFor="senderPhone">
                    EcoCash Sender Phone Number
                  </label>
                  <input
                    id="senderPhone"
                    type="tel"
                    className="form-control"
                    placeholder="e.g. 0777..."
                    value={senderPhone}
                    onChange={(e) => setSenderPhone(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="externalReference">
                    EcoCash Transaction ID / Reference
                  </label>
                  <input
                    id="externalReference"
                    type="text"
                    className="form-control"
                    placeholder="e.g. MP270116.1234.A12345"
                    value={externalReference}
                    onChange={(e) => setExternalReference(e.target.value)}
                  />
                </div>
                <div className="form-group full">
                  <label className="form-label" htmlFor="proofFile">
                    Payment Screenshot or PDF *
                  </label>
                  <input
                    id="proofFile"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    required
                    className="form-control"
                    onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                  />
                </div>
              </div>
              <button type="submit" disabled={uploading} className="btn btn-rose">
                <Upload size={16} />
                <span>{uploading ? 'Uploading Proof...' : 'Submit Proof of Payment'}</span>
              </button>
            </form>
          </div>
        ) : null}
      </div>
    </section>
  );
}
