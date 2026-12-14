import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  Download,
  Eye,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiGet, apiPatch, apiPost, apiPut, getAdminToken, setAdminToken } from '../api';

async function downloadWithAuth(url, filename) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${getAdminToken()}` },
  });
  if (!res.ok) throw new Error('Download failed.');
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(blobUrl);
}

async function openFileWithAuth(filePath) {
  const url = `/api/admin/files/view?path=${encodeURIComponent(filePath)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${getAdminToken()}` },
  });
  if (!res.ok) throw new Error('Unable to load private file.');
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  window.open(blobUrl, '_blank', 'noopener,noreferrer');
}

export default function AdminDashboardPage({ onPublicRefresh }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState('students');
  const [loading, setLoading] = useState(true);
  const [adminUser, setAdminUser] = useState(null);
  const [overview, setOverview] = useState(null);
  const [settings, setSettings] = useState(null);
  const [packages, setPackages] = useState([]);
  const [registrations, setRegistrations] = useState([]);
  const [selectedRegId, setSelectedRegId] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Filters
  const [searchQ, setSearchQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [campusFilter, setCampusFilter] = useState('');
  const [returningOnly, setReturningOnly] = useState(false);

  // Payment verification & extra payment state
  const [actualNetMap, setActualNetMap] = useState({});
  const [reconNotesMap, setReconNotesMap] = useState({});
  const [rejectReasonMap, setRejectReasonMap] = useState({});
  const [extraPayAmount, setExtraPayAmount] = useState('');
  const [extraPayMethod, setExtraPayMethod] = useState('EcoCash');
  const [extraPayRef, setExtraPayRef] = useState('');

  // Password change
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });

  const loadAll = async () => {
    setError('');
    try {
      const me = await apiGet('/api/admin/me', { admin: true });
      setAdminUser(me.admin);

      const dash = await apiGet('/api/admin/dashboard', { admin: true });
      setOverview(dash.overview);
      setSettings(dash.settings);
      setPackages(dash.packages);

      const params = new URLSearchParams();
      if (searchQ) params.set('q', searchQ);
      if (statusFilter) params.set('status', statusFilter);
      if (campusFilter) params.set('campus', campusFilter);
      if (returningOnly) params.set('returningOnly', 'true');

      const regRes = await apiGet(`/api/admin/registrations?${params.toString()}`, { admin: true });
      setRegistrations(regRes.registrations);
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        setAdminToken('');
        navigate('/admin/login');
        return;
      }
      setError(err.message || 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!getAdminToken()) {
      navigate('/admin/login');
      return;
    }
    loadAll();
  }, [statusFilter, campusFilter, returningOnly]);

  const handleLogout = () => {
    setAdminToken('');
    navigate('/admin/login');
  };

  const selectedReg = registrations.find((r) => r.id === selectedRegId) || null;

  const handleVerifyPayment = async (payment) => {
    setError('');
    setNotice('');
    try {
      const actualVal = actualNetMap[payment.id] ?? payment.expected_net_amount;
      const res = await apiPost(
        `/api/admin/payments/${payment.id}/verify`,
        {
          actualAmountReceived: Number(actualVal),
          reconciliationNotes: reconNotesMap[payment.id] || '',
        },
        { admin: true }
      );
      setNotice(res.message);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Verification failed.');
    }
  };

  const handleRejectPayment = async (payment) => {
    setError('');
    setNotice('');
    try {
      const res = await apiPost(
        `/api/admin/payments/${payment.id}/reject`,
        { rejectionReason: rejectReasonMap[payment.id] || 'Payment proof could not be verified.' },
        { admin: true }
      );
      setNotice(res.message);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Rejection failed.');
    }
  };

  const handleRecordExtraPayment = async (e) => {
    e.preventDefault();
    if (!selectedReg) return;
    setError('');
    setNotice('');
    try {
      const res = await apiPost(
        `/api/admin/registrations/${selectedReg.id}/record-payment`,
        {
          amount: Number(extraPayAmount),
          paymentType: 'balance',
          paymentMethod: extraPayMethod,
          externalReference: extraPayRef,
        },
        { admin: true }
      );
      setNotice(res.message);
      setExtraPayAmount('');
      setExtraPayRef('');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Failed to record payment.');
    }
  };

  const handleToggleKit = async (studentId, field, value) => {
    setError('');
    setNotice('');
    try {
      await apiPatch(`/api/admin/students/${studentId}`, { [field]: value }, { admin: true });
      setNotice('Student kit status updated.');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Update failed.');
    }
  };

  const handleRetryEmail = async (emailLogId) => {
    setError('');
    setNotice('');
    try {
      const res = await apiPost(`/api/admin/email-logs/${emailLogId}/retry`, {}, { admin: true });
      if (res.result.status === 'sent') {
        setNotice('Email delivered successfully on retry.');
      } else {
        setError(res.result.error || `Retry status: ${res.result.status}`);
      }
      await loadAll();
    } catch (err) {
      setError(err.message || 'Email retry failed.');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiPut('/api/admin/settings', settings, { admin: true });
      setSettings(res.settings);
      setNotice('Website, class, and EcoCash fee settings saved.');
      await loadAll();
      if (onPublicRefresh) onPublicRefresh();
    } catch (err) {
      setError(err.message || 'Failed to save settings.');
    }
  };

  const handleSavePackage = async (pkg) => {
    setError('');
    setNotice('');
    try {
      await apiPut(`/api/admin/packages/${pkg.code}`, pkg, { admin: true });
      setNotice(`Package ${pkg.code} updated.`);
      await loadAll();
      if (onPublicRefresh) onPublicRefresh();
    } catch (err) {
      setError(err.message || 'Failed to update package.');
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiPost('/api/admin/change-password', pwForm, { admin: true });
      setNotice(res.message);
      setPwForm({ currentPassword: '', newPassword: '' });
      await loadAll();
    } catch (err) {
      setError(err.message || 'Password update failed.');
    }
  };

  if (loading) {
    return (
      <section className="section">
        <div className="container">Loading GBR Admin Dashboard...</div>
      </section>
    );
  }

  const allPendingPayments = registrations.flatMap((r) =>
    (r.payments || []).map((p) => ({ ...p, studentName: r.full_name, registrationRef: r.registration_ref, regId: r.id }))
  );

  return (
    <section className="section" style={{ paddingTop: 32 }}>
      <div className="container">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 14, marginBottom: 22 }}>
          <div>
            <h1 style={{ fontSize: '2.1rem', marginBottom: 4 }}>GBR Admin Dashboard</h1>
            <p style={{ margin: 0, color: 'var(--grey-soft)', fontSize: '0.9rem' }}>
              Signed in as <strong>{adminUser?.email}</strong>
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={loadAll}>
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleLogout}>
              <LogOut size={15} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {adminUser?.mustChangePassword ? (
          <div className="alert alert-warning" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <span>
              <strong>Security reminder:</strong> You are using the initial administrator password. Please change it in
              the Security tab.
            </span>
            <button type="button" className="btn btn-sm btn-outline" onClick={() => setTab('security')}>
              Change Password
            </button>
          </div>
        ) : null}

        {overview && !overview.ecocashFeeConfirmed ? (
          <div className="alert alert-warning" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <span>
              <AlertTriangle size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              <strong>EcoCash Fee Schedule Requires Confirmation:</strong> Review and confirm your live EcoCash
              merchant fee brackets in Class &amp; EcoCash Settings.
            </span>
            <button type="button" className="btn btn-sm btn-outline" onClick={() => setTab('settings')}>
              Configure EcoCash Fees
            </button>
          </div>
        ) : null}

        {notice ? <div className="alert alert-success">{notice}</div> : null}
        {error ? <div className="alert alert-danger">{error}</div> : null}

        {/* Overview KPI Grid */}
        {overview ? (
          <div className="grid-4" style={{ marginBottom: 24 }}>
            <div className="card">
              <div style={{ fontSize: '0.8rem', color: 'var(--grey-soft)' }}>Total Students / Intake</div>
              <div style={{ fontSize: '1.7rem', fontWeight: 700, fontFamily: 'var(--font-serif)' }}>
                {overview.totalRegisteredStudents} <span style={{ fontSize: '0.9rem', fontWeight: 400 }}>({overview.newRegistrations} this mo)</span>
              </div>
            </div>
            <div className="card">
              <div style={{ fontSize: '0.8rem', color: 'var(--grey-soft)' }}>Confirmed / Pending Proofs</div>
              <div style={{ fontSize: '1.7rem', fontWeight: 700, fontFamily: 'var(--font-serif)' }}>
                {overview.confirmedStudents} <span style={{ fontSize: '0.9rem', fontWeight: 400 }}>/ {overview.pendingPayments} pending</span>
              </div>
            </div>
            <div className="card">
              <div style={{ fontSize: '0.8rem', color: 'var(--grey-soft)' }}>Total Money Received (Net)</div>
              <div style={{ fontSize: '1.7rem', fontWeight: 700, fontFamily: 'var(--font-serif)', color: 'var(--success-text)' }}>
                ${overview.totalMoneyReceived.toFixed(2)}
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--grey-soft)' }}>
                Deposits: ${overview.verifiedDepositsTotal.toFixed(2)}
              </div>
            </div>
            <div className="card">
              <div style={{ fontSize: '0.8rem', color: 'var(--grey-soft)' }}>Outstanding Balances</div>
              <div style={{ fontSize: '1.7rem', fontWeight: 700, fontFamily: 'var(--font-serif)', color: 'var(--rose-deep)' }}>
                ${overview.outstandingBalancesTotal.toFixed(2)}
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--grey-soft)' }}>
                Email alerts: {overview.failedEmails}
              </div>
            </div>
          </div>
        ) : null}

        {/* Navigation Tabs */}
        <div className="tabs-bar">
          {[
            ['students', 'Students & Registrations'],
            ['payments', `Payments & Reconciliation (${overview?.pendingPayments || 0})`],
            ['settings', 'Class, EcoCash & Site Settings'],
            ['packages', 'Packages'],
            ['security', 'Security'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`tab-btn ${tab === key ? 'active' : ''}`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* TAB 1: STUDENTS & REGISTRATIONS */}
        {tab === 'students' ? (
          <div className="card">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', marginBottom: 16 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, flex: 1 }}>
                <div style={{ display: 'flex', gap: 6, flex: '1 1 240px' }}>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Search name, email, phone, or GBR ref..."
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                  />
                  <button type="button" className="btn btn-outline btn-sm" onClick={loadAll}>
                    <Search size={15} />
                  </button>
                </div>
                <select className="form-control" style={{ width: 'auto' }} value={campusFilter} onChange={(e) => setCampusFilter(e.target.value)}>
                  <option value="">All Campuses</option>
                  <option value="On Campus">On Campus</option>
                  <option value="Off Campus">Off Campus</option>
                </select>
                <select className="form-control" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="">All Statuses</option>
                  <option value="Registration Confirmed - Awaiting Payment">Awaiting Payment</option>
                  <option value="Payment Pending Verification">Pending Verification</option>
                  <option value="Deposit Verified">Deposit Verified</option>
                  <option value="Fully Paid">Fully Paid</option>
                </select>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.86rem' }}>
                  <input type="checkbox" checked={returningOnly} onChange={(e) => setReturningOnly(e.target.checked)} />
                  Returning only
                </label>
              </div>
              <button
                type="button"
                className="btn btn-rose btn-sm"
                onClick={() => downloadWithAuth('/api/admin/export/students.csv', 'gbr-student-registrations.csv')}
              >
                <Download size={15} />
                <span>Export CSV</span>
              </button>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Student</th>
                    <th>Campus</th>
                    <th>Package</th>
                    <th>Deposit / Total Pay</th>
                    <th>Paid / Balance</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {registrations.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', color: 'var(--grey-soft)', padding: 24 }}>
                        No student registrations match your current filter.
                      </td>
                    </tr>
                  ) : (
                    registrations.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <strong>{r.registration_ref}</strong>
                          <div style={{ fontSize: '0.76rem', color: 'var(--grey-soft)' }}>{r.registration_month}</div>
                        </td>
                        <td>
                          <strong>{r.full_name}</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--grey-soft)' }}>
                            {r.email} • {r.phone}
                          </div>
                          {r.is_returning_student ? (
                            <span className="package-badge" style={{ fontSize: '0.68rem', marginTop: 4, marginBottom: 0 }}>
                              Returning {r.returning_kit_discount_applied ? '(Kit Rate $25)' : ''}
                            </span>
                          ) : null}
                        </td>
                        <td>{r.campus_option}</td>
                        <td>
                          Pkg {r.package_code}
                          {r.one_on_one_addon ? ' + 1-on-1' : ''}
                          <div style={{ fontSize: '0.78rem', color: 'var(--grey-soft)' }}>
                            Total: ${r.total_package_price.toFixed(2)}
                          </div>
                        </td>
                        <td>
                          Deposit: ${r.deposit_required.toFixed(2)}
                          <div style={{ fontSize: '0.78rem', color: 'var(--grey-soft)' }}>
                            Fee: ${r.ecocash_fee.toFixed(2)} • Pay: ${r.total_deposit_payable.toFixed(2)}
                          </div>
                        </td>
                        <td>
                          Paid: ${(r.deposit_paid + (r.balance_paid || 0)).toFixed(2)}
                          <div style={{ fontSize: '0.78rem', color: 'var(--grey-soft)' }}>
                            Bal: ${r.outstanding_balance.toFixed(2)}
                          </div>
                        </td>
                        <td>
                          <span
                            className={`status-pill ${
                              r.payment_status === 'Deposit Verified' || r.payment_status === 'Fully Paid'
                                ? 'status-verified'
                                : r.payment_status === 'Payment Pending Verification'
                                ? 'status-pending'
                                : 'status-awaiting'
                            }`}
                          >
                            {r.payment_status}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => setSelectedRegId(selectedRegId === r.id ? null : r.id)}
                            >
                              {selectedRegId === r.id ? 'Close' : 'Manage'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              title="Download PDF Receipt"
                              onClick={() =>
                                downloadWithAuth(`/api/admin/registrations/${r.id}/pdf`, `${r.registration_ref}.pdf`)
                              }
                            >
                              <Download size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Selected Student Registration Management Panel */}
            {selectedReg ? (
              <div style={{ marginTop: 22, padding: 20, borderRadius: 'var(--radius-md)', background: 'var(--surface-tint)', border: '1px solid var(--pink-blush)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                  <h2 style={{ fontSize: '1.45rem', margin: 0 }}>
                    {selectedReg.full_name} — {selectedReg.registration_ref}
                  </h2>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setSelectedRegId(null)}>
                    Close
                  </button>
                </div>

                <div className="grid-2" style={{ marginBottom: 18 }}>
                  <div className="card">
                    <h3 style={{ fontSize: '1.15rem', marginBottom: 8 }}>Student &amp; Skin Profile</h3>
                    <p style={{ fontSize: '0.88rem', margin: '4px 0' }}>
                      <strong>Skin:</strong> {selectedReg.skin_complexion} / {selectedReg.skin_undertone} /{' '}
                      {selectedReg.skin_type}
                    </p>
                    <p style={{ fontSize: '0.88rem', margin: '4px 0' }}>
                      <strong>Notes:</strong> {selectedReg.notes || 'None'}
                    </p>
                    <p style={{ fontSize: '0.88rem', margin: '4px 0' }}>
                      <strong>Kit Received:</strong> {selectedReg.has_received_kit ? 'Yes' : 'No'}
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() =>
                          handleToggleKit(selectedReg.student_id, 'hasReceivedKit', !selectedReg.has_received_kit)
                        }
                      >
                        {selectedReg.has_received_kit ? 'Mark Kit Not Received' : 'Mark Kit Received'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() =>
                          handleToggleKit(
                            selectedReg.student_id,
                            'overrideChargeKitAgain',
                            !selectedReg.override_charge_kit_again
                          )
                        }
                      >
                        {selectedReg.override_charge_kit_again
                          ? 'Remove Kit Re-charge Override'
                          : 'Override: Charge Kit Again'}
                      </button>
                      {selectedReg.skin_photo_path ? (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => openFileWithAuth(selectedReg.skin_photo_path)}
                        >
                          <Eye size={14} />
                          <span>View Skin Photo</span>
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div className="card">
                    <h3 style={{ fontSize: '1.15rem', marginBottom: 8 }}>Record Additional / Balance Payment</h3>
                    <form onSubmit={handleRecordExtraPayment}>
                      <div className="form-grid">
                        <div className="form-group">
                          <label className="form-label">Net Amount (USD)</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            className="form-control"
                            value={extraPayAmount}
                            onChange={(e) => setExtraPayAmount(e.target.value)}
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Method</label>
                          <select
                            className="form-control"
                            value={extraPayMethod}
                            onChange={(e) => setExtraPayMethod(e.target.value)}
                          >
                            <option value="EcoCash">EcoCash</option>
                            <option value="Manual">Manual / Cash</option>
                            <option value="Paynow">Paynow</option>
                          </select>
                        </div>
                        <div className="form-group full">
                          <label className="form-label">Reference (optional)</label>
                          <input
                            type="text"
                            className="form-control"
                            value={extraPayRef}
                            onChange={(e) => setExtraPayRef(e.target.value)}
                          />
                        </div>
                      </div>
                      <button type="submit" className="btn btn-rose btn-sm">
                        Record &amp; Verify Payment
                      </button>
                    </form>
                  </div>
                </div>

                {/* Payments on this registration */}
                <div className="card" style={{ marginBottom: 14 }}>
                  <h3 style={{ fontSize: '1.15rem', marginBottom: 10 }}>Payment History &amp; Reconciliation</h3>
                  {(selectedReg.payments || []).map((p) => (
                    <div key={p.id} style={{ padding: '12px 0', borderBottom: '1px solid var(--border-soft)' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 }}>
                        <div>
                          <strong>{p.payment_reference}</strong> ({p.payment_type} via {p.payment_method}) —{' '}
                          <span className={`status-pill ${p.status === 'Verified' ? 'status-verified' : p.status === 'Pending Verification' ? 'status-pending' : p.status === 'Rejected' ? 'status-rejected' : 'status-awaiting'}`}>
                            {p.status}
                          </span>
                          <div style={{ fontSize: '0.84rem', color: 'var(--grey-soft)', marginTop: 4 }}>
                            Expected Net: <strong>${p.expected_net_amount.toFixed(2)}</strong> • Fee:{' '}
                            <strong>${p.transaction_fee.toFixed(2)}</strong> • Total Student Payment:{' '}
                            <strong>${p.expected_total_paid.toFixed(2)}</strong>
                            {p.actual_amount_received !== null ? (
                              <>
                                {' '}
                                • Actual Net Received: <strong>${Number(p.actual_amount_received).toFixed(2)}</strong>
                              </>
                            ) : null}
                          </div>
                          {p.sender_phone || p.external_reference ? (
                            <div style={{ fontSize: '0.82rem', color: 'var(--brown-deep)', marginTop: 2 }}>
                              Sender: {p.sender_phone || '-'} • External Ref: {p.external_reference || '-'}
                            </div>
                          ) : null}
                        </div>

                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          {p.proof_file_path ? (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => openFileWithAuth(p.proof_file_path)}
                            >
                              <Eye size={14} />
                              <span>View Proof</span>
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {p.status !== 'Verified' ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10, alignItems: 'center' }}>
                          <input
                            type="number"
                            step="0.01"
                            className="form-control"
                            style={{ width: 140 }}
                            placeholder={`Net ($${p.expected_net_amount.toFixed(2)})`}
                            value={actualNetMap[p.id] ?? p.expected_net_amount}
                            onChange={(e) => setActualNetMap({ ...actualNetMap, [p.id]: e.target.value })}
                          />
                          <input
                            type="text"
                            className="form-control"
                            style={{ flex: '1 1 180px' }}
                            placeholder="Reconciliation note or rejection reason"
                            value={reconNotesMap[p.id] ?? ''}
                            onChange={(e) => {
                              setReconNotesMap({ ...reconNotesMap, [p.id]: e.target.value });
                              setRejectReasonMap({ ...rejectReasonMap, [p.id]: e.target.value });
                            }}
                          />
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => handleVerifyPayment(p)}>
                            <Check size={14} />
                            <span>Approve &amp; Reconcile</span>
                          </button>
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => handleRejectPayment(p)}>
                            <X size={14} />
                            <span>Reject</span>
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>

                {/* Email Logs & Retry */}
                <div className="card">
                  <h3 style={{ fontSize: '1.15rem', marginBottom: 10 }}>Email Delivery Logs</h3>
                  {(selectedReg.emailLogs || []).map((log) => (
                    <div key={log.id} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--border-soft)', fontSize: '0.85rem' }}>
                      <div>
                        <strong>{log.recipient_type.toUpperCase()}</strong> ({log.recipient_email}) —{' '}
                        <span className={`status-pill ${log.status === 'sent' ? 'status-verified' : 'status-rejected'}`}>
                          {log.status}
                        </span>
                        {log.error_message ? (
                          <div style={{ color: 'var(--danger-text)', fontSize: '0.8rem', marginTop: 2 }}>
                            {log.error_message}
                          </div>
                        ) : null}
                      </div>
                      {log.status !== 'sent' ? (
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => handleRetryEmail(log.id)}>
                          <RefreshCw size={13} />
                          <span>Retry Email</span>
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* TAB 2: PAYMENTS & RECONCILIATION */}
        {tab === 'payments' ? (
          <div className="card">
            <h2 style={{ fontSize: '1.5rem', marginBottom: 12 }}>All Payments &amp; EcoCash Reconciliation</h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Payment Ref</th>
                    <th>Student / Reg Ref</th>
                    <th>Method</th>
                    <th>Net Expected</th>
                    <th>EcoCash Fee</th>
                    <th>Total Paid by Student</th>
                    <th>Status</th>
                    <th>Reconcile</th>
                  </tr>
                </thead>
                <tbody>
                  {allPendingPayments.map((p) => (
                    <tr key={p.id}>
                      <td><strong>{p.payment_reference}</strong></td>
                      <td>
                        {p.studentName}
                        <div style={{ fontSize: '0.78rem', color: 'var(--grey-soft)' }}>{p.registrationRef}</div>
                      </td>
                      <td>{p.payment_method}</td>
                      <td>${p.expected_net_amount.toFixed(2)}</td>
                      <td>${p.transaction_fee.toFixed(2)}</td>
                      <td><strong>${p.expected_total_paid.toFixed(2)}</strong></td>
                      <td>
                        <span className={`status-pill ${p.status === 'Verified' ? 'status-verified' : p.status === 'Pending Verification' ? 'status-pending' : p.status === 'Rejected' ? 'status-rejected' : 'status-awaiting'}`}>
                          {p.status}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {p.proof_file_path ? (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => openFileWithAuth(p.proof_file_path)}>
                              Proof
                            </button>
                          ) : null}
                          {p.status !== 'Verified' ? (
                            <>
                              <button type="button" className="btn btn-primary btn-sm" onClick={() => handleVerifyPayment(p)}>
                                Verify
                              </button>
                              <button type="button" className="btn btn-outline btn-sm" onClick={() => handleRejectPayment(p)}>
                                Reject
                              </button>
                            </>
                          ) : (
                            <span style={{ fontSize: '0.8rem', color: 'var(--success-text)' }}>
                              Net: ${Number(p.actual_amount_received ?? p.expected_net_amount).toFixed(2)}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {/* TAB 3: CLASS, ECOCASH & WEBSITE SETTINGS */}
        {tab === 'settings' && settings ? (
          <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className="card">
              <h2 style={{ fontSize: '1.5rem', marginBottom: 12 }}>Class Intake &amp; Campus Arrangements</h2>
              <div className="form-grid">
                <div className="form-group">
                  <label className="form-label">Registration Month</label>
                  <input
                    type="text"
                    className="form-control"
                    value={settings.registration_month}
                    onChange={(e) => setSettings({ ...settings, registration_month: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Lesson Commencement Date</label>
                  <input
                    type="text"
                    className="form-control"
                    value={settings.commencement_date}
                    onChange={(e) => setSettings({ ...settings, commencement_date: e.target.value })}
                  />
                </div>
                <div className="form-group full">
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.registrations_open)}
                      onChange={(e) => setSettings({ ...settings, registrations_open: e.target.checked })}
                    />
                    <strong>Registrations Open</strong> (uncheck to close new student registrations)
                  </label>
                </div>
                <div className="form-group">
                  <label className="form-label">On Campus Arrangements</label>
                  <textarea
                    rows={3}
                    className="form-control"
                    value={settings.on_campus_details}
                    onChange={(e) => setSettings({ ...settings, on_campus_details: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Off Campus Arrangements</label>
                  <textarea
                    rows={3}
                    className="form-control"
                    value={settings.off_campus_details}
                    onChange={(e) => setSettings({ ...settings, off_campus_details: e.target.value })}
                  />
                </div>
                <div className="form-group full">
                  <label className="form-label">Website Announcement Banner (optional)</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Leave blank to hide banner"
                    value={settings.announcement_banner || ''}
                    onChange={(e) => setSettings({ ...settings, announcement_banner: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="card">
              <h2 style={{ fontSize: '1.5rem', marginBottom: 12 }}>Contact &amp; EcoCash Payment Details</h2>
              <div className="form-grid">
                <div className="form-group">
                  <label className="form-label">WhatsApp Display Number</label>
                  <input
                    type="text"
                    className="form-control"
                    value={settings.whatsapp_number}
                    onChange={(e) => setSettings({ ...settings, whatsapp_number: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">WhatsApp Link</label>
                  <input
                    type="text"
                    className="form-control"
                    value={settings.whatsapp_link}
                    onChange={(e) => setSettings({ ...settings, whatsapp_link: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">EcoCash Account / Merchant Name</label>
                  <input
                    type="text"
                    className="form-control"
                    value={settings.ecocash_merchant_name}
                    onChange={(e) => setSettings({ ...settings, ecocash_merchant_name: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">EcoCash Number</label>
                  <input
                    type="text"
                    className="form-control"
                    value={settings.ecocash_number}
                    onChange={(e) => setSettings({ ...settings, ecocash_number: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">EcoCash Merchant Code (optional)</label>
                  <input
                    type="text"
                    className="form-control"
                    value={settings.ecocash_merchant_code || ''}
                    onChange={(e) => setSettings({ ...settings, ecocash_merchant_code: e.target.value })}
                  />
                </div>
                <div className="form-group full">
                  <label className="form-label">EcoCash Payment Instructions</label>
                  <textarea
                    rows={3}
                    className="form-control"
                    value={settings.ecocash_instructions}
                    onChange={(e) => setSettings({ ...settings, ecocash_instructions: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="card">
              <h2 style={{ fontSize: '1.5rem', marginBottom: 8 }}>EcoCash Transaction Fee Configuration</h2>
              <p style={{ fontSize: '0.88rem', color: 'var(--grey-soft)', marginTop: 0 }}>
                {settings.ecocash_fee_source_note}
              </p>

              <div className="form-grid" style={{ marginBottom: 14 }}>
                <div className="form-group">
                  <label className="form-label">Fee Calculation Method</label>
                  <select
                    className="form-control"
                    value={settings.ecocash_fee_method}
                    onChange={(e) => setSettings({ ...settings, ecocash_fee_method: e.target.value })}
                  >
                    <option value="gross_up_percentage">Gross-up % (Net after deduction equals Deposit)</option>
                    <option value="additive_percentage">Additive % (Deposit + Deposit × Rate%)</option>
                    <option value="fixed_bracket">Fixed Fee per Bracket ($)</option>
                    <option value="manual_unconfigured">Manual / Unconfigured ($0 fee)</option>
                  </select>
                </div>

                <div className="form-group" style={{ justifyContent: 'flex-end' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.ecocash_fee_confirmed)}
                      onChange={(e) => setSettings({ ...settings, ecocash_fee_confirmed: e.target.checked })}
                    />
                    <strong>Confirm EcoCash Fee Schedule Verified</strong>
                  </label>
                </div>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Label</th>
                      <th>Min ($)</th>
                      <th>Max ($)</th>
                      <th>Rate (%)</th>
                      <th>Fixed ($)</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {(settings.ecocash_fee_brackets_json || []).map((b, idx) => (
                      <tr key={b.id || idx}>
                        <td>
                          <input
                            type="text"
                            className="form-control"
                            value={b.label}
                            onChange={(e) => {
                              const next = [...settings.ecocash_fee_brackets_json];
                              next[idx] = { ...next[idx], label: e.target.value };
                              setSettings({ ...settings, ecocash_fee_brackets_json: next });
                            }}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            step="0.01"
                            className="form-control"
                            value={b.minAmount}
                            onChange={(e) => {
                              const next = [...settings.ecocash_fee_brackets_json];
                              next[idx] = { ...next[idx], minAmount: Number(e.target.value) };
                              setSettings({ ...settings, ecocash_fee_brackets_json: next });
                            }}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            step="0.01"
                            className="form-control"
                            value={b.maxAmount}
                            onChange={(e) => {
                              const next = [...settings.ecocash_fee_brackets_json];
                              next[idx] = { ...next[idx], maxAmount: Number(e.target.value) };
                              setSettings({ ...settings, ecocash_fee_brackets_json: next });
                            }}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            step="0.01"
                            className="form-control"
                            value={b.percentageRate}
                            onChange={(e) => {
                              const next = [...settings.ecocash_fee_brackets_json];
                              next[idx] = { ...next[idx], percentageRate: Number(e.target.value) };
                              setSettings({ ...settings, ecocash_fee_brackets_json: next });
                            }}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            step="0.01"
                            className="form-control"
                            value={b.fixedFee}
                            onChange={(e) => {
                              const next = [...settings.ecocash_fee_brackets_json];
                              next[idx] = { ...next[idx], fixedFee: Number(e.target.value) };
                              setSettings({ ...settings, ecocash_fee_brackets_json: next });
                            }}
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              const next = settings.ecocash_fee_brackets_json.filter((_, i) => i !== idx);
                              setSettings({ ...settings, ecocash_fee_brackets_json: next });
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ marginTop: 10 }}
                onClick={() =>
                  setSettings({
                    ...settings,
                    ecocash_fee_brackets_json: [
                      ...(settings.ecocash_fee_brackets_json || []),
                      { id: `tier-${Date.now()}`, label: 'New Tier', minAmount: 0, maxAmount: 100, percentageRate: 0, fixedFee: 0 },
                    ],
                  })
                }
              >
                <Plus size={14} />
                <span>Add Fee Bracket</span>
              </button>
            </div>

            <div className="card">
              <h2 style={{ fontSize: '1.5rem', marginBottom: 12 }}>Frequently Asked Questions</h2>
              {(settings.faqs_json || []).map((faq, idx) => (
                <div key={faq.id || idx} style={{ marginBottom: 14, paddingBottom: 14, borderBottom: '1px solid var(--border-soft)' }}>
                  <div className="form-group">
                    <label className="form-label">Question</label>
                    <input
                      type="text"
                      className="form-control"
                      value={faq.question}
                      onChange={(e) => {
                        const next = [...settings.faqs_json];
                        next[idx] = { ...next[idx], question: e.target.value };
                        setSettings({ ...settings, faqs_json: next });
                      }}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Answer</label>
                    <textarea
                      rows={2}
                      className="form-control"
                      value={faq.answer}
                      onChange={(e) => {
                        const next = [...settings.faqs_json];
                        next[idx] = { ...next[idx], answer: e.target.value };
                        setSettings({ ...settings, faqs_json: next });
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        faqs_json: settings.faqs_json.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    Remove FAQ
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() =>
                  setSettings({
                    ...settings,
                    faqs_json: [
                      ...(settings.faqs_json || []),
                      { id: `faq-${Date.now()}`, question: 'New question', answer: 'Answer' },
                    ],
                  })
                }
              >
                <Plus size={14} />
                <span>Add FAQ</span>
              </button>
            </div>

            <div>
              <button type="submit" className="btn btn-primary">
                Save All Settings
              </button>
            </div>
          </form>
        ) : null}

        {/* TAB 4: PACKAGES */}
        {tab === 'packages' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {packages.map((pkg, idx) => (
              <div key={pkg.code} className="card">
                <h2 style={{ fontSize: '1.4rem', marginBottom: 10 }}>
                  Package {pkg.code} {pkg.is_addon ? '(One-on-One Add-On)' : ''}
                </h2>
                <div className="form-grid">
                  <div className="form-group">
                    <label className="form-label">Package Name</label>
                    <input
                      type="text"
                      className="form-control"
                      value={pkg.name}
                      onChange={(e) => {
                        const next = [...packages];
                        next[idx] = { ...next[idx], name: e.target.value };
                        setPackages(next);
                      }}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Price (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      className="form-control"
                      value={pkg.price_usd}
                      onChange={(e) => {
                        const next = [...packages];
                        next[idx] = { ...next[idx], price_usd: Number(e.target.value) };
                        setPackages(next);
                      }}
                    />
                  </div>
                  {pkg.code === 'A' ? (
                    <div className="form-group">
                      <label className="form-label">Returning Student Price (USD)</label>
                      <input
                        type="number"
                        step="0.01"
                        className="form-control"
                        value={pkg.returning_price_usd ?? ''}
                        onChange={(e) => {
                          const next = [...packages];
                          next[idx] = { ...next[idx], returning_price_usd: e.target.value };
                          setPackages(next);
                        }}
                      />
                    </div>
                  ) : null}
                  <div className="form-group">
                    <label className="form-label">In-Class / Kit Note</label>
                    <input
                      type="text"
                      className="form-control"
                      value={pkg.in_class_products_note || ''}
                      onChange={(e) => {
                        const next = [...packages];
                        next[idx] = { ...next[idx], in_class_products_note: e.target.value };
                        setPackages(next);
                      }}
                    />
                  </div>
                  <div className="form-group full">
                    <label className="form-label">Description</label>
                    <textarea
                      rows={2}
                      className="form-control"
                      value={pkg.description}
                      onChange={(e) => {
                        const next = [...packages];
                        next[idx] = { ...next[idx], description: e.target.value };
                        setPackages(next);
                      }}
                    />
                  </div>
                  <div className="form-group full">
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(pkg.is_active)}
                        onChange={(e) => {
                          const next = [...packages];
                          next[idx] = { ...next[idx], is_active: e.target.checked };
                          setPackages(next);
                        }}
                      />
                      <strong>Package Enabled</strong>
                    </label>
                  </div>
                </div>
                <button type="button" className="btn btn-rose btn-sm" onClick={() => handleSavePackage(packages[idx])}>
                  Save Package {pkg.code}
                </button>
              </div>
            ))}
          </div>
        ) : null}

        {/* TAB 5: SECURITY */}
        {tab === 'security' ? (
          <div className="card" style={{ maxWidth: 500 }}>
            <h2 style={{ fontSize: '1.45rem', marginBottom: 10 }}>Change Administrator Password</h2>
            <p style={{ fontSize: '0.88rem', color: 'var(--grey-soft)' }}>
              Use a strong password of at least 10 characters for <strong>{adminUser?.email}</strong>.
            </p>
            <form onSubmit={handleChangePassword}>
              <div className="form-group">
                <label className="form-label">Current Password</label>
                <input
                  type="password"
                  required
                  className="form-control"
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">New Password (min 10 chars)</label>
                <input
                  type="password"
                  required
                  minLength={10}
                  className="form-control"
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                />
              </div>
              <button type="submit" className="btn btn-primary">
                Update Password
              </button>
            </form>
          </div>
        ) : null}
      </div>
    </section>
  );
}
