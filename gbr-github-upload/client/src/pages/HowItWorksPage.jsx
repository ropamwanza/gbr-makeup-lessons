import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, FileText, ShieldCheck, Wallet } from 'lucide-react';

export default function HowItWorksPage({ settings }) {
  return (
    <section className="section">
      <div className="container-narrow">
        <div className="section-header">
          <h1>How Registration Works</h1>
          <p>
            GBR runs monthly makeup lesson intakes — commencing{' '}
            <strong>{settings?.commencementDate || '16 January 2027'}</strong>. You register once for the month rather
            than booking individual dates or time slots.
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="card">
            <h2 style={{ fontSize: '1.5rem', marginBottom: 8 }}>1. Choose On Campus or Off Campus &amp; Your Package</h2>
            <p style={{ color: 'var(--grey-soft)', marginBottom: 10 }}>
              During registration, selecting <strong>On Campus</strong> or <strong>Off Campus</strong> is required so
              GBR can place you in the appropriate monthly group.
            </p>
            <div className="grid-2">
              <div style={{ background: 'var(--surface-tint)', padding: 14, borderRadius: 'var(--radius-sm)' }}>
                <strong>On Campus</strong>
                <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: 'var(--grey-soft)' }}>
                  {settings?.onCampusDetails}
                </p>
              </div>
              <div style={{ background: 'var(--surface-tint)', padding: 14, borderRadius: 'var(--radius-sm)' }}>
                <strong>Off Campus</strong>
                <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: 'var(--grey-soft)' }}>
                  {settings?.offCampusDetails}
                </p>
              </div>
            </div>
          </div>

          <div className="card">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
              <Wallet size={20} color="#C77D95" />
              <h2 style={{ fontSize: '1.5rem', margin: 0 }}>2. 50% Deposit &amp; Transparent EcoCash Fees</h2>
            </div>
            <p style={{ color: 'var(--grey-soft)' }}>
              A <strong>50% deposit</strong> secures your monthly place. If you select the optional{' '}
              <strong>One-On-One Lesson Add-On (+$10)</strong>, the $10 is added to your package price before the 50%
              deposit is calculated.
            </p>
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Package</th>
                    <th>Total Price</th>
                    <th>Required 50% Deposit</th>
                    <th>Remaining Balance</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Package A — First Month (with Kit)</td>
                    <td>$40.00</td>
                    <td>$20.00</td>
                    <td>$20.00</td>
                  </tr>
                  <tr>
                    <td>Package A — Returning Student (Subsequent Months)</td>
                    <td>$25.00</td>
                    <td>$12.50</td>
                    <td>$12.50</td>
                  </tr>
                  <tr>
                    <td>Package B — In-Class Makeup Provided</td>
                    <td>$30.00</td>
                    <td>$15.00</td>
                    <td>$15.00</td>
                  </tr>
                  <tr>
                    <td>Package C — Your Own Makeup</td>
                    <td>$25.00</td>
                    <td>$12.50</td>
                    <td>$12.50</td>
                  </tr>
                  <tr>
                    <td>Example: Package B + One-on-One Add-On (+$10)</td>
                    <td>$40.00</td>
                    <td>$20.00</td>
                    <td>$20.00</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p style={{ fontSize: '0.88rem', color: 'var(--grey-soft)', marginTop: 12, marginBottom: 0 }}>
              <strong>EcoCash Transaction Charges:</strong> When paying via EcoCash, the applicable transaction fee is
              added to your required deposit and shown transparently before you pay, so GBR receives your full deposit
              without fee deductions.
            </p>
          </div>

          <div className="card">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
              <FileText size={20} color="#C77D95" />
              <h2 style={{ fontSize: '1.5rem', margin: 0 }}>3. Instant PDF Document &amp; Email Confirmation</h2>
            </div>
            <p style={{ color: 'var(--grey-soft)', margin: 0 }}>
              Immediately after submitting your registration, GBR generates a branded PDF registration document and
              receipt with your unique reference, selected package, campus option, deposit summary, and EcoCash fee
              breakdown, and delivers it to your email and GBR administration.
            </p>
          </div>

          <div className="card">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
              <ShieldCheck size={20} color="#C77D95" />
              <h2 style={{ fontSize: '1.5rem', margin: 0 }}>4. Payment Proof &amp; Verification</h2>
            </div>
            <p style={{ color: 'var(--grey-soft)', margin: 0 }}>
              Uploading your EcoCash payment screenshot marks your payment as{' '}
              <strong>Payment Pending Verification</strong>. Your deposit is only marked as verified after GBR
              administration reconciles and confirms the actual amount received. You will never be asked for your
              EcoCash PIN or wallet password.
            </p>
          </div>
        </div>

        <div style={{ textAlign: 'center', marginTop: 28 }}>
          <Link to="/book" className="btn btn-primary">
            <CheckCircle2 size={17} />
            <span>Proceed to Book a Class</span>
            <ArrowRight size={17} />
          </Link>
        </div>
      </div>
    </section>
  );
}
