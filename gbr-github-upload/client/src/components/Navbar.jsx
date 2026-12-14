import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import BrandMark from './BrandMark';

export default function Navbar({ settings }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {settings?.announcementBanner ? (
        <div className="announcement-bar">{settings.announcementBanner}</div>
      ) : null}
      <header className="navbar">
        <div className="container navbar-inner">
          <Link to="/" onClick={() => setOpen(false)}>
            <BrandMark tagline={settings?.tagline || 'On and Off Campus Makeup Lessons'} />
          </Link>

          <button
            type="button"
            className="nav-toggle"
            aria-label="Toggle navigation"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>

          <nav className={`nav-links ${open ? 'open' : ''}`}>
            <NavLink to="/" end className="nav-link" onClick={() => setOpen(false)}>
              Home
            </NavLink>
            <NavLink to="/packages" className="nav-link" onClick={() => setOpen(false)}>
              Packages
            </NavLink>
            <NavLink to="/how-it-works" className="nav-link" onClick={() => setOpen(false)}>
              How It Works
            </NavLink>
            <NavLink to="/contact" className="nav-link" onClick={() => setOpen(false)}>
              Contact
            </NavLink>
            <Link to="/book" className="btn btn-primary btn-sm" onClick={() => setOpen(false)}>
              Book a Class
            </Link>
          </nav>
        </div>
      </header>
    </>
  );
}
