import React from 'react';
import { MARCAS_MOTA } from '../data/marcasMota';

interface MotoBrandLogoProps {
  marcaId: string;
  size?: 'sm' | 'lg';
}

export const MotoBrandLogo: React.FC<MotoBrandLogoProps> = ({ marcaId, size = 'lg' }) => {
  if (!marcaId || marcaId === 'motoatlas') {
    return (
      <img
        src="./logo.png"
        alt="MotoAtlas Solo"
        className={
          size === 'lg'
            ? 'w-32 h-32 sm:w-40 sm:h-40 rounded-[28px] shadow-2xl shadow-sky-500/20 animate-logo-pulse'
            : 'w-10 h-10 sm:w-11 sm:h-11 rounded-xl shadow-md border border-slate-700 shrink-0'
        }
      />
    );
  }

  const marca = MARCAS_MOTA.find((m) => m.id === marcaId) || MARCAS_MOTA[0];
  const dim = size === 'lg' ? 'w-36 h-36 sm:w-44 sm:h-44' : 'w-11 h-11';

  return (
    <div
      className={`${dim} rounded-[26px] bg-slate-900 border-2 flex items-center justify-center shadow-2xl shrink-0 relative overflow-hidden ${
        size === 'lg' ? 'animate-logo-pulse' : ''
      }`}
      style={{ borderColor: marca.corPrimaria }}
    >
      {/* BMW Roundel Oficial Estilizado */}
      {marcaId === 'bmw' && (
        <svg viewBox="0 0 120 120" className="w-[82%] h-[82%]">
          <circle cx="60" cy="60" r="56" fill="#0f172a" stroke="#e2e8f0" strokeWidth="4" />
          <circle cx="60" cy="60" r="36" fill="#ffffff" stroke="#94a3b8" strokeWidth="2" />
          <path d="M60,60 L60,24 A36,36 0 0,1 96,60 Z" fill="#0284c7" />
          <path d="M60,60 L24,60 A36,36 0 0,0 60,96 Z" fill="#0284c7" />
          <text x="60" y="16" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="900" fontFamily="sans-serif">
            BMW
          </text>
        </svg>
      )}

      {/* Honda Wing Badge */}
      {marcaId === 'honda' && (
        <svg viewBox="0 0 120 120" className="w-[85%] h-[85%]">
          <rect x="8" y="18" width="104" height="84" rx="18" fill="#dc2626" />
          <path
            d="M28,68 C36,42 64,34 94,32 C76,44 62,52 54,68 Z"
            fill="#ffffff"
          />
          <text x="60" y="88" textAnchor="middle" fill="#ffffff" fontSize="17" fontWeight="900" fontFamily="sans-serif" letterSpacing="1.5">
            HONDA
          </text>
        </svg>
      )}

      {/* Yamaha Tuning Forks */}
      {marcaId === 'yamaha' && (
        <svg viewBox="0 0 120 120" className="w-[85%] h-[85%]">
          <circle cx="60" cy="52" r="34" fill="#1d4ed8" stroke="#93c5fd" strokeWidth="3" />
          <line x1="60" y1="22" x2="60" y2="80" stroke="#ffffff" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="34" y1="68" x2="84" y2="38" stroke="#ffffff" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="86" y1="68" x2="36" y2="38" stroke="#ffffff" strokeWidth="4.5" strokeLinecap="round" />
          <text x="60" y="106" textAnchor="middle" fill="#ffffff" fontSize="15" fontWeight="900" fontFamily="sans-serif" letterSpacing="1.5">
            YAMAHA
          </text>
        </svg>
      )}

      {/* Suzuki Stylized S */}
      {marcaId === 'suzuki' && (
        <svg viewBox="0 0 120 120" className="w-[85%] h-[85%]">
          <polygon
            points="64,14 92,34 66,54 88,72 56,92 28,72 54,52 32,34"
            fill="#ef4444"
          />
          <text x="60" y="110" textAnchor="middle" fill="#38bdf8" fontSize="15" fontWeight="900" fontFamily="sans-serif" letterSpacing="1.5">
            SUZUKI
          </text>
        </svg>
      )}

      {/* Kawasaki River Mark / K */}
      {marcaId === 'kawasaki' && (
        <svg viewBox="0 0 120 120" className="w-[85%] h-[85%]">
          <rect x="10" y="14" width="100" height="92" rx="16" fill="#052e16" stroke="#22c55e" strokeWidth="3" />
          <path d="M36,26 L36,78 M36,52 L74,26 M50,43 L80,78" stroke="#4ade80" strokeWidth="9" strokeLinecap="round" />
          <text x="60" y="98" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="900" fontFamily="sans-serif" letterSpacing="1">
            KAWASAKI
          </text>
        </svg>
      )}

      {/* Ducati Shield */}
      {marcaId === 'ducati' && (
        <svg viewBox="0 0 120 120" className="w-[84%] h-[84%]">
          <path
            d="M24,18 L96,18 L96,62 C96,88 60,106 60,106 C60,106 24,88 24,62 Z"
            fill="#dc2626"
            stroke="#f8fafc"
            strokeWidth="3.5"
          />
          <path d="M28,66 Q60,50 92,66" fill="none" stroke="#ffffff" strokeWidth="4" />
          <text x="60" y="48" textAnchor="middle" fill="#ffffff" fontSize="14" fontWeight="900" fontFamily="sans-serif" letterSpacing="1">
            DUCATI
          </text>
        </svg>
      )}

      {/* KTM Racing Badge */}
      {marcaId === 'ktm' && (
        <svg viewBox="0 0 120 120" className="w-[86%] h-[86%]">
          <rect x="8" y="28" width="104" height="64" rx="14" fill="#f97316" />
          <text x="60" y="71" textAnchor="middle" fill="#0f172a" fontSize="30" fontWeight="900" fontStyle="italic" fontFamily="sans-serif">
            KTM
          </text>
        </svg>
      )}

      {/* Triumph / Benelli / CFMOTO Emblem */}
      {['triumph', 'benelli', 'cfmoto'].includes(marcaId) && (
        <svg viewBox="0 0 120 120" className="w-[86%] h-[86%]">
          <rect
            x="10"
            y="22"
            width="100"
            height="76"
            rx="18"
            fill="#0f172a"
            stroke={marca.corPrimaria}
            strokeWidth="4"
          />
          <text
            x="60"
            y="66"
            textAnchor="middle"
            fill={marca.corPrimaria}
            fontSize="16"
            fontWeight="900"
            fontFamily="sans-serif"
            letterSpacing="1.2"
          >
            {marca.nome.toUpperCase()}
          </text>
        </svg>
      )}
    </div>
  );
};
