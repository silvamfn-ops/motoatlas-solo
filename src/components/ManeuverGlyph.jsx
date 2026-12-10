import React from 'react';

export default function ManeuverGlyph({
  iconKind = 'straight',
  exitNumber = null,
  size = 56,
  color = '#ffffff',
}) {
  const s = size;

  if (iconKind === 'arrive') {
    return (
      <svg viewBox="0 0 64 64" width={s} height={s} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 54V12" />
        <path d="M16 14h30l-6 10 6 10H16" fill={color} fillOpacity="0.25" />
      </svg>
    );
  }

  if (iconKind === 'roundabout') {
    return (
      <svg viewBox="0 0 64 64" width={s} height={s} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="32" cy="34" r="13" />
        <path d="M32 56V47" />
        <path d="M32 21V10" />
        <path d="M24 17l8-8 8 8" />
        {exitNumber ? (
          <text
            x="32"
            y="39"
            textAnchor="middle"
            fill={color}
            stroke="none"
            fontSize="14"
            fontWeight="900"
          >
            {exitNumber}
          </text>
        ) : null}
      </svg>
    );
  }

  if (iconKind === 'left' || iconKind === 'sharp-left') {
    return (
      <svg viewBox="0 0 64 64" width={s} height={s} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M44 54V28H16" />
        <path d="M26 18L14 28l12 10" />
      </svg>
    );
  }

  if (iconKind === 'right' || iconKind === 'sharp-right') {
    return (
      <svg viewBox="0 0 64 64" width={s} height={s} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 54V28h28" />
        <path d="M38 18l12 10-12 10" />
      </svg>
    );
  }

  if (iconKind === 'slight-left') {
    return (
      <svg viewBox="0 0 64 64" width={s} height={s} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M40 54V36L20 16" />
        <path d="M34 15H19v15" />
      </svg>
    );
  }

  if (iconKind === 'slight-right') {
    return (
      <svg viewBox="0 0 64 64" width={s} height={s} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M24 54V36l20-20" />
        <path d="M30 15h15v15" />
      </svg>
    );
  }

  if (iconKind === 'uturn') {
    return (
      <svg viewBox="0 0 64 64" width={s} height={s} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M44 52V24a12 12 0 0 0-24 0v22" />
        <path d="M11 37l9 10 9-10" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 64 64" width={s} height={s} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M32 54V12" />
      <path d="M20 24l12-12 12 12" />
    </svg>
  );
}
