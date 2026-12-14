import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, Check, ChevronDown, ChevronUp, Mail, MessageCircle, Sparkles } from 'lucide-react';

export default function HomePage({ packages, settings }) {
  const [openFaq, setOpenFaq] = useState(0);

  const mainPackages = (packages || []).filter((p) => !p.is_addon);
  const addonPkg = (packages || []).find((p) => p.is_addon);
  const faqs = settings?.faqs || [];

  return (
    <>
      {/* First Screen Hero */}
      <section className="hero">
        <div className="container">
          <div className="hero-card">
            <div className="hero-eyebrow">
              <Calendar size={15} />
              <span>
                {settings?.registrationMonth || 'January 2027'} Intake • Lessons commence{' '}
                <strong>{settings?.commencementDate || '16 January 2027'}</strong>
              </span>
            </div>

            <h1 className="hero-title">GBR</h1>
            <p className="hero-subtitle">On and Off Campus Makeup Lessons</p>
            <p className="hero-copy">
              Learn makeup skills, understand your products, and become more confident doing your own makeup.
            </p>

            <div className="hero-actions">
              <Link to="/book" className="btn btn-primary">
                <span>BOOK A CLASS</span>
                <ArrowRight size={17} />
              </Link>
              <Link to="/packages" className="btn btn-outline">
                View Monthly Packages
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Short Introduction */}
      <section className="section">
        <div className="container">
          <div className="section-header" style={{ marginBottom: 24 }}>
            <h2>Practical Makeup Lessons, On or Off Campus</h2>
            <p>
              GBR offers structured monthly makeup lessons designed to help you master everyday and event application
              on your own face, understand which products suit your skin, and build lasting confidence — whether you join
              On Campus or Off Campus.
            </p>
          </div>
          <div className="grid-3">
            <div className="card">
              <Sparkles size={20} color="#C77D95" />
              <h3 style={{ marginTop: 12, marginBottom: 6, fontSize: '1.3rem' }}>Monthly Registration</h3>
              <p style={{ margin: 0, color: 'var(--grey-soft)', fontSize: '0.94rem' }}>
                Register once for the month to secure your place. No need to pick individual dates or time slots.
              </p>
            </div>
            <div className="card">
              <Check size={20} color="#C77D95" />
              <h3 style={{ marginTop: 12, marginBottom: 6, fontSize: '1.3rem' }}>On &amp; Off Campus Options</h3>
              <p style={{ margin: 0, color: 'var(--grey-soft)', fontSize: '0.94rem' }}>
                Choose the option that fits your schedule during registration — On Campus or Off Campus.
              </p>
            </div>
            <div className="card">
              <Calendar size={20} color="#C77D95" />
              <h3 style={{ marginTop: 12, marginBottom: 6, fontSize: '1.3rem' }}>50% Deposit Secures Your Spot</h3>
              <p style={{ margin: 0, color: 'var(--grey-soft)', fontSize: '0.94rem' }}>
                Receive an instant GBR-branded PDF confirmation and receipt with clear EcoCash fee breakdown.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Available Monthly Packages */}
      <section className="section section-tint">
        <div className="container">
          <div className="section-header">
            <h2>Monthly Makeup Lesson Packages</h2>
            <p>
              Select one main monthly package below, with the option to add a personalised One-On-One Lesson (+$10).
            </p>
          </div>

          <div className="grid-3">
            {mainPackages.map((pkg) => (
              <div key={pkg.code} className={`package-card ${pkg.code === 'A' ? 'highlighted' : ''}`}>
                <div>
                  <span className="package-badge">Package {pkg.code}</span>
                  <h3 style={{ fontSize: '1.35rem', marginBottom: 6 }}>
                    {pkg.name.replace(/^Package [A-D]\s*[—-]\s*/i, '')}
                  </h3>
                  <div className="package-price">
                    ${Number(pkg.price_usd).toFixed(0)}
                    <span>{pkg.code === 'A' ? ' / first month' : ' / month'}</span>
                  </div>
                  {pkg.returning_price_usd ? (
                    <p className="package-note">
                      ${Number(pkg.returning_price_usd).toFixed(0)}/month for returning students who already received their kit
                    </p>
                  ) : (
                    <p className="package-note">{pkg.subtitle}</p>
                  )}
                  <p style={{ fontSize: '0.92rem', color: 'var(--grey-soft)' }}>{pkg.description}</p>
                  {pkg.in_class_products_note ? (
                    <p style={{ fontSize: '0.84rem', color: 'var(--brown-deep)', fontWeight: 500 }}>
                      • {pkg.in_class_products_note}
                    </p>
                  ) : null}
                </div>

                <Link
                  to={`/book?package=${pkg.code}`}
                  className="btn btn-outline"
                  style={{ width: '100%', marginTop: 14 }}
                >
                  Select Package {pkg.code}
                </Link>
              </div>
            ))}
          </div>

          {addonPkg ? (
            <div className="card" style={{ marginTop: 22, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
              <div>
                <span className="package-badge" style={{ marginBottom: 6 }}>
                  Optional Add-On • Package D
                </span>
                <h3 style={{ fontSize: '1.35rem', marginBottom: 4 }}>
                  One-On-One Lesson Add-On (+${Number(addonPkg.price_usd).toFixed(0)})
                </h3>
                <p style={{ margin: 0, color: 'var(--grey-soft)', fontSize: '0.92rem' }}>
                  {addonPkg.description}
                </p>
              </div>
              <Link to="/book?addon=true" className="btn btn-rose">
                Book With 1-on-1 Add-On
              </Link>
            </div>
          ) : null}
        </div>
      </section>

      {/* How Registration Works */}
      <section className="section">
        <div className="container">
          <div className="section-header">
            <h2>How Registration Works</h2>
            <p>Simple monthly enrolment from registration to verified deposit.</p>
          </div>

          <div className="grid-4">
            {[
              ['01', 'Choose Package & Campus', 'Select Package A, B, or C (plus optional 1-on-1 add-on) and choose On Campus or Off Campus.'],
              ['02', 'Submit Skin Profile', 'Complete your details and skin profile so GBR can prepare preliminary product guidance.'],
              ['03', 'Pay 50% Deposit', 'Review your exact 50% deposit and transparent EcoCash transaction fee, then pay and upload proof.'],
              ['04', 'Receive PDF Receipt', 'Receive your GBR-branded PDF confirmation by email and final confirmation once verified.'],
            ].map(([num, title, desc]) => (
              <div key={num} className="card">
                <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', fontWeight: 700, color: 'var(--rose-dusty)' }}>
                  {num}
                </span>
                <h3 style={{ fontSize: '1.2rem', margin: '8px 0 6px' }}>{title}</h3>
                <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--grey-soft)' }}>{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Frequently Asked Questions */}
      {faqs.length > 0 ? (
        <section className="section section-tint">
          <div className="container-narrow">
            <div className="section-header">
              <h2>Frequently Asked Questions</h2>
              <p>Everything you need to know before securing your monthly place.</p>
            </div>

            {faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.id || idx} className="faq-item">
                  <button
                    type="button"
                    className="faq-question"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                  >
                    <span>{faq.question}</span>
                    {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </button>
                  {isOpen ? <div className="faq-answer">{faq.answer}</div> : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Contact & CTA */}
      <section className="section">
        <div className="container">
          <div className="card" style={{ background: 'var(--pink-baby)', borderColor: 'var(--pink-blush)', textAlign: 'center', padding: '40px 24px' }}>
            <h2 style={{ fontSize: '2.1rem', marginBottom: 10 }}>Ready to Secure Your Place?</h2>
            <p style={{ maxWidth: 560, margin: '0 auto 24px', color: 'var(--brown-deep)' }}>
              Registrations are open for {settings?.registrationMonth || 'January 2027'} (lessons commencing{' '}
              {settings?.commencementDate || '16 January 2027'}). Have a question? Reach out directly.
            </p>
            <div className="hero-actions">
              <Link to="/book" className="btn btn-primary">
                <span>BOOK A CLASS</span>
                <ArrowRight size={17} />
              </Link>
              <a
                href={settings?.whatsappLink || 'https://wa.me/263777731764'}
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline"
              >
                <MessageCircle size={17} />
                <span>WhatsApp {settings?.whatsappNumber || '+263 777 731 764'}</span>
              </a>
              <a href={`mailto:${settings?.adminEmail || 'mwanzaropafadzo@gmail.com'}`} className="btn btn-outline">
                <Mail size={17} />
                <span>Email GBR</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
