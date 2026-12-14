import React from 'react';
import { Link } from 'react-router-dom';
import BrandMark from './BrandMark';

export default function Footer({ settings }) {
  const whatsappLink = settings?.whatsappLink || 'https://wa.me/263777731764';
  const whatsappNumber = settings?.whatsappNumber || '+263 777 731 764';
  const adminEmail = settings?.adminEmail || 'mwanzaropafadzo@gmail.com';

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-inner">
          <div>
            <BrandMark tagline={settings?.tagline || 'On and Off Campus Makeup Lessons'} />
            <p style={{ maxWidth: 360, fontSize: '0.9rem', color: 'var(--grey-soft)', marginTop: 12 }}>
              Learn makeup skills, understand your products, and become more confident doing your own makeup.
            </p>
          </div>

          <div>
            <h4 style={{ marginBottom: 10, fontSize: '1.1rem' }}>Navigation</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.9rem' }}>
              <Link to="/">Home</Link>
              <Link to="/packages">Monthly Packages</Link>
              <Link to="/book">Book a Class</Link>
              <Link to="/how-it-works">How Registration Works</Link>
              <Link to="/contact">Contact</Link>
            </div>
          </div>

          <div>
            <h4 style={{ marginBottom: 10, fontSize: '1.1rem' }}>Contact GBR</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.9rem' }}>
              <a href={whatsappLink} target="_blank" rel="noreferrer">
                WhatsApp: {whatsappNumber}
              </a>
              <a href={`mailto:${adminEmail}`}>Email: {adminEmail}</a>
              <span style={{ color: 'var(--grey-soft)' }}>
                Lessons Commence: {settings?.commencementDate || '16 January 2027'}
              </span>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} GBR — On and Off Campus Makeup Lessons</span>
          <Link to="/admin/login" style={{ color: 'var(--grey-soft)' }}>
            Admin Login
          </Link>
        </div>
      </div>
    </footer>
  );
}
