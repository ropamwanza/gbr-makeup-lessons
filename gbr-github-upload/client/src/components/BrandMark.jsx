import React from 'react';

export default function BrandMark({ tagline = 'On and Off Campus Makeup Lessons' }) {
  return (
    <span className="brand-lockup">
      <span className="brand-monogram" aria-hidden="true">
        GBR
      </span>
      <span className="brand-text-wrap">
        <span className="brand-name">GBR</span>
        <span className="brand-tagline">{tagline}</span>
      </span>
    </span>
  );
}
