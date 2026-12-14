import React from 'react';
import { useLocation } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';

export default function WhatsAppButton({ settings }) {
  const { pathname } = useLocation();
  if (pathname.startsWith('/book') || pathname.startsWith('/admin')) {
    return null;
  }

  const href = settings?.whatsappLink || 'https://wa.me/263777731764';
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="whatsapp-float"
      aria-label="Chat with GBR on WhatsApp"
    >
      <MessageCircle size={17} />
      <span>WhatsApp GBR</span>
    </a>
  );
}
