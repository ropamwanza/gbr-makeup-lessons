import React from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Mail, MessageCircle } from 'lucide-react';

export default function ContactPage({ settings }) {
  const whatsappLink = settings?.whatsappLink || 'https://wa.me/263777731764';
  const whatsappNumber = settings?.whatsappNumber || '+263 777 731 764';
  const adminEmail = settings?.adminEmail || 'mwanzaropafadzo@gmail.com';

  return (
    <section className="section">
      <div className="container-narrow">
        <div className="section-header">
          <h1>Contact GBR</h1>
          <p>Reach out directly with any questions about monthly registration, packages, or campus options.</p>
        </div>

        <div className="grid-2">
          <div className="card">
            <MessageCircle size={24} color="#C77D95" />
            <h2 style={{ fontSize: '1.5rem', margin: '12px 0 6px' }}>WhatsApp</h2>
            <p style={{ color: 'var(--grey-soft)', fontSize: '0.94rem' }}>
              Fastest response for booking questions, On Campus / Off Campus arrangements, and payment inquiries.
            </p>
            <p style={{ fontWeight: 700, fontSize: '1.05rem', marginBottom: 16 }}>{whatsappNumber}</p>
            <a href={whatsappLink} target="_blank" rel="noreferrer" className="btn btn-primary">
              <MessageCircle size={17} />
              <span>Message on WhatsApp</span>
            </a>
          </div>

          <div className="card">
            <Mail size={24} color="#C77D95" />
            <h2 style={{ fontSize: '1.5rem', margin: '12px 0 6px' }}>Email</h2>
            <p style={{ color: 'var(--grey-soft)', fontSize: '0.94rem' }}>
              Send registration follow-ups, inquiries, or documentation requests to our official email address.
            </p>
            <p style={{ fontWeight: 700, fontSize: '1.02rem', marginBottom: 16, wordBreak: 'break-word' }}>{adminEmail}</p>
            <a href={`mailto:${adminEmail}`} className="btn btn-outline">
              <Mail size={17} />
              <span>Send Email</span>
            </a>
          </div>
        </div>

        <div className="card" style={{ marginTop: 22, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Calendar size={22} color="#C77D95" />
            <div>
              <strong>Current Intake: {settings?.registrationMonth || 'January 2027'}</strong>
              <div style={{ fontSize: '0.9rem', color: 'var(--grey-soft)' }}>
                Lessons commence {settings?.commencementDate || '16 January 2027'} •{' '}
                {settings?.registrationsOpen ? 'Registrations Open' : 'Registrations Closed'}
              </div>
            </div>
          </div>
          <Link to="/book" className="btn btn-rose">
            Book a Class
          </Link>
        </div>
      </div>
    </section>
  );
}
