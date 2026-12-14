import React from 'react';
import { Link } from 'react-router-dom';
import { Check, Info } from 'lucide-react';

export default function PackagesPage({ packages, settings }) {
  const mainPackages = (packages || []).filter((p) => !p.is_addon);
  const addonPkg = (packages || []).find((p) => p.is_addon);

  return (
    <section className="section">
      <div className="container">
        <div className="section-header">
          <h1>Monthly Makeup Lesson Packages</h1>
          <p>
            Choose one main monthly package below. Lessons commence{' '}
            <strong>{settings?.commencementDate || '16 January 2027'}</strong>, and a 50% deposit secures your place.
          </p>
        </div>

        <div className="grid-3">
          {mainPackages.map((pkg) => {
            const firstDeposit = (Number(pkg.price_usd) * 0.5).toFixed(2);
            const returningDeposit = pkg.returning_price_usd
              ? (Number(pkg.returning_price_usd) * 0.5).toFixed(2)
              : null;

            return (
              <div key={pkg.code} className={`package-card ${pkg.code === 'A' ? 'highlighted' : ''}`}>
                <div>
                  <span className="package-badge">Package {pkg.code}</span>
                  <h2 style={{ fontSize: '1.5rem', marginBottom: 6 }}>
                    {pkg.name.replace(/^Package [A-D]\s*[—-]\s*/i, '')}
                  </h2>
                  <div className="package-price">
                    ${Number(pkg.price_usd).toFixed(2)}
                    <span>{pkg.code === 'A' ? ' first month' : ' / month'}</span>
                  </div>

                  {pkg.returning_price_usd ? (
                    <div className="alert alert-info" style={{ padding: '10px 12px', marginTop: 10 }}>
                      <strong>Returning Students:</strong> ${Number(pkg.returning_price_usd).toFixed(2)}/month after
                      receiving your kit (50% deposit: ${returningDeposit}).
                    </div>
                  ) : null}

                  <p style={{ color: 'var(--grey-soft)', fontSize: '0.94rem' }}>{pkg.description}</p>

                  <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.9rem' }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                      <Check size={16} color="#C77D95" style={{ flexShrink: 0, marginTop: 3 }} />
                      <span>Monthly on-campus or off-campus makeup lessons</span>
                    </div>
                    {pkg.in_class_products_note ? (
                      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                        <Info size={16} color="#C77D95" style={{ flexShrink: 0, marginTop: 3 }} />
                        <span>{pkg.in_class_products_note}</span>
                      </div>
                    ) : null}
                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                      <Check size={16} color="#C77D95" style={{ flexShrink: 0, marginTop: 3 }} />
                      <span>50% deposit required: ${firstDeposit}</span>
                    </div>
                  </div>
                </div>

                <Link
                  to={`/book?package=${pkg.code}`}
                  className="btn btn-primary"
                  style={{ width: '100%', marginTop: 22 }}
                >
                  Book Package {pkg.code}
                </Link>
              </div>
            );
          })}
        </div>

        {addonPkg ? (
          <div className="card" style={{ marginTop: 28 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 20 }}>
              <div style={{ maxWidth: 680 }}>
                <span className="package-badge">Package D — Optional Add-On Only</span>
                <h2 style={{ fontSize: '1.65rem', marginBottom: 6 }}>
                  One-On-One Lesson Add-On (+${Number(addonPkg.price_usd).toFixed(2)})
                </h2>
                <p style={{ color: 'var(--grey-soft)', marginBottom: 8 }}>{addonPkg.description}</p>
                <p style={{ margin: 0, fontSize: '0.9rem', fontWeight: 500 }}>
                  • Added to Package A, B, or C before calculating your 50% deposit. Cannot be selected as a standalone package.
                </p>
              </div>
              <Link to="/book?addon=true" className="btn btn-rose">
                Add 1-on-1 During Booking
              </Link>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
