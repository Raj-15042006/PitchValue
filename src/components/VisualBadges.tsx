import React, { useEffect, useState } from 'react';
import { CLUB_REGISTRY } from '../data/fbrefPlayers';
import { PlayerRecord, SpecificPosition } from '../types/player';

const CLUB_LOGO_BY_CODE: Record<string, string> = {
  ARS: 'https://a.espncdn.com/i/teamlogos/soccer/500/359.png',
  EVE: 'https://a.espncdn.com/i/teamlogos/soccer/500/368.png',
  LIV: 'https://a.espncdn.com/i/teamlogos/soccer/500/364.png',
  MCI: 'https://a.espncdn.com/i/teamlogos/soccer/500/382.png',
  MUN: 'https://a.espncdn.com/i/teamlogos/soccer/500/360.png',
  NEW: 'https://a.espncdn.com/i/teamlogos/soccer/500/361.png',
  ATM: 'https://a.espncdn.com/i/teamlogos/soccer/500/1068.png',
  BAR: 'https://a.espncdn.com/i/teamlogos/soccer/500/83.png',
  RMA: 'https://a.espncdn.com/i/teamlogos/soccer/500/86.png',
  BAY: 'https://a.espncdn.com/i/teamlogos/soccer/500/132.png',
  BVB: 'https://a.espncdn.com/i/teamlogos/soccer/500/124.png',
  PSG: 'https://a.espncdn.com/i/teamlogos/soccer/500/160.png',
  MIL: 'https://a.espncdn.com/i/teamlogos/soccer/500/103.png',
  INT: 'https://a.espncdn.com/i/teamlogos/soccer/500/110.png',
  JUV: 'https://a.espncdn.com/i/teamlogos/soccer/500/111.png',
  NAP: 'https://a.espncdn.com/i/teamlogos/soccer/500/114.png',
};

function safeHttpsImage(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export const CountryFlag: React.FC<{ code: string; name?: string; className?: string }> = ({
  code,
  name,
  className = 'w-5 h-3.5',
}) => {
  const c = code.toUpperCase();
  const title = name || c;
  const ring = 'rounded-[2px] shrink-0 ring-1 ring-slate-900/12';

  if (c === 'ENG') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="16" fill="#ffffff" />
        <rect x="10.2" width="3.6" height="16" fill="#ce1124" />
        <rect y="6.2" width="24" height="3.6" fill="#ce1124" />
      </svg>
    );
  }
  if (c === 'POR') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="9.6" height="16" fill="#046a38" />
        <rect x="9.6" width="14.4" height="16" fill="#da291c" />
        <circle cx="9.6" cy="8" r="2.7" fill="#ffcc00" />
      </svg>
    );
  }
  if (c === 'BRA') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="16" fill="#009c3b" />
        <polygon points="12,2.2 21,8 12,13.8 3,8" fill="#ffdf00" />
        <circle cx="12" cy="8" r="2.7" fill="#002776" />
      </svg>
    );
  }
  if (c === 'CMR') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="8" height="16" fill="#007a5e" />
        <rect x="8" width="8" height="16" fill="#ce1126" />
        <rect x="16" width="8" height="16" fill="#fcd116" />
        <circle cx="12" cy="8" r="1.7" fill="#fcd116" />
      </svg>
    );
  }
  if (c === 'SVN') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="5.33" fill="#ffffff" />
        <rect y="5.33" width="24" height="5.33" fill="#005da4" />
        <rect y="10.66" width="24" height="5.34" fill="#ed1c24" />
      </svg>
    );
  }
  if (c === 'DEN') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="16" fill="#c60c30" />
        <rect x="7" width="2.8" height="16" fill="#ffffff" />
        <rect y="6.6" width="24" height="2.8" fill="#ffffff" />
      </svg>
    );
  }
  if (c === 'FRA') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="8" height="16" fill="#002395" />
        <rect x="8" width="8" height="16" fill="#ffffff" />
        <rect x="16" width="8" height="16" fill="#ed2939" />
      </svg>
    );
  }
  if (c === 'NED') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="5.33" fill="#ae1c28" />
        <rect y="5.33" width="24" height="5.33" fill="#ffffff" />
        <rect y="10.66" width="24" height="5.34" fill="#21468b" />
      </svg>
    );
  }
  if (c === 'ARG') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="5.33" fill="#74acdf" />
        <rect y="5.33" width="24" height="5.33" fill="#ffffff" />
        <rect y="10.66" width="24" height="5.34" fill="#74acdf" />
        <circle cx="12" cy="8" r="1.7" fill="#f6b40e" />
      </svg>
    );
  }
  if (c === 'MAR') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="16" fill="#c1272d" />
        <polygon points="12,4.5 13.3,8.6 9.8,6.1 14.2,6.1 10.7,8.6" fill="none" stroke="#006233" strokeWidth="1" />
      </svg>
    );
  }
  if (c === 'URU') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="16" fill="#ffffff" />
        <rect y="2.2" width="24" height="2" fill="#0038a8" />
        <rect y="6.4" width="24" height="2" fill="#0038a8" />
        <rect y="10.6" width="24" height="2" fill="#0038a8" />
        <rect width="9" height="8.5" fill="#ffffff" />
        <circle cx="4.5" cy="4.2" r="2.2" fill="#fcd116" />
      </svg>
    );
  }
  if (c === 'CIV') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="8" height="16" fill="#f77f00" />
        <rect x="8" width="8" height="16" fill="#ffffff" />
        <rect x="16" width="8" height="16" fill="#009e60" />
      </svg>
    );
  }
  if (c === 'TUR') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="16" fill="#e30a17" />
        <circle cx="10" cy="8" r="3.6" fill="#ffffff" />
        <circle cx="11.2" cy="8" r="2.8" fill="#e30a17" />
        <circle cx="14.5" cy="8" r="1.1" fill="#ffffff" />
      </svg>
    );
  }
  if (c === 'CZE') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="8" fill="#ffffff" />
        <rect y="8" width="24" height="8" fill="#d7141a" />
        <polygon points="0,0 11,8 0,16" fill="#11457e" />
      </svg>
    );
  }
  if (c === 'USA') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="16" fill="#ffffff" />
        <rect y="0" width="24" height="2.3" fill="#b22234" />
        <rect y="4.6" width="24" height="2.3" fill="#b22234" />
        <rect y="9.2" width="24" height="2.3" fill="#b22234" />
        <rect y="13.7" width="24" height="2.3" fill="#b22234" />
        <rect width="10.5" height="9" fill="#3c3b6e" />
      </svg>
    );
  }
  if (c === 'IRL') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="8" height="16" fill="#169b62" />
        <rect x="8" width="8" height="16" fill="#ffffff" />
        <rect x="16" width="8" height="16" fill="#ff883e" />
      </svg>
    );
  }
  if (c === 'AUT') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="5.33" fill="#ed2939" />
        <rect y="5.33" width="24" height="5.33" fill="#ffffff" />
        <rect y="10.66" width="24" height="5.34" fill="#ed2939" />
      </svg>
    );
  }
  if (c === 'GHA') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="5.33" fill="#cf0921" />
        <rect y="5.33" width="24" height="5.33" fill="#fcd20f" />
        <rect y="10.66" width="24" height="5.34" fill="#006b3f" />
        <circle cx="12" cy="8" r="1.5" fill="#111111" />
      </svg>
    );
  }
  if (c === 'GAM') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="5" fill="#ce1126" />
        <rect y="5" width="24" height="1" fill="#ffffff" />
        <rect y="6" width="24" height="4" fill="#0c1c8c" />
        <rect y="10" width="24" height="1" fill="#ffffff" />
        <rect y="11" width="24" height="5" fill="#3a7728" />
      </svg>
    );
  }
  if (c === 'NOR') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="16" fill="#ba0c2f" />
        <rect x="6.5" width="4" height="16" fill="#ffffff" />
        <rect y="6" width="24" height="4" fill="#ffffff" />
        <rect x="7.5" width="2" height="16" fill="#00205b" />
        <rect y="7" width="24" height="2" fill="#00205b" />
      </svg>
    );
  }
  if (c === 'ESP') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="4" fill="#aa151b" />
        <rect y="4" width="24" height="8" fill="#f1bf00" />
        <rect y="12" width="24" height="4" fill="#aa151b" />
      </svg>
    );
  }
  if (c === 'GER' || c === 'DEU') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="5.33" fill="#000000" />
        <rect y="5.33" width="24" height="5.33" fill="#dd0000" />
        <rect y="10.66" width="24" height="5.34" fill="#ffce00" />
      </svg>
    );
  }
  if (c === 'ITA') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="8" height="16" fill="#009246" />
        <rect x="8" width="8" height="16" fill="#ffffff" />
        <rect x="16" width="8" height="16" fill="#ce2b37" />
      </svg>
    );
  }
  if (c === 'SWE') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="16" fill="#006aa7" />
        <rect x="7" width="3" height="16" fill="#fecc02" />
        <rect y="6.5" width="24" height="3" fill="#fecc02" />
      </svg>
    );
  }
  if (c === 'SCO') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="16" fill="#005eb8" />
        <line x1="0" y1="0" x2="24" y2="16" stroke="#ffffff" strokeWidth="2.8" />
        <line x1="24" y1="0" x2="0" y2="16" stroke="#ffffff" strokeWidth="2.8" />
      </svg>
    );
  }
  if (c === 'WAL') {
    return (
      <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
        <rect width="24" height="8" fill="#ffffff" />
        <rect y="8" width="24" height="8" fill="#00ab39" />
        <circle cx="12" cy="8.5" r="3" fill="#d30731" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 16" className={`${className} ${ring}`} aria-label={title}>
      <rect width="24" height="16" fill="#f1f5f9" />
      <text x="12" y="10.8" textAnchor="middle" fill="#475569" fontSize="6.6" fontWeight="700" fontFamily='"IBM Plex Mono", monospace'>
        {c.slice(0, 3)}
      </text>
    </svg>
  );
};

export const ClubShield: React.FC<{
  clubId: string;
  logoUrl?: string;
  size?: number;
}> = ({ clubId, logoUrl, size = 24 }) => {
  const club = CLUB_REGISTRY[clubId] ?? {
    name: clubId,
    short: clubId.slice(0, 3).toUpperCase(),
    primary: '#334155',
    secondary: '#94a3b8',
  };
  const resolvedUrl = safeHttpsImage(logoUrl) ?? CLUB_LOGO_BY_CODE[clubId.toUpperCase()];
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [resolvedUrl]);

  if (resolvedUrl && !imgError) {
    return (
      <span
        title={club.name}
        className="inline-flex items-center justify-center shrink-0"
        style={{ width: size, height: size }}
      >
        <img
          src={resolvedUrl}
          alt={club.name}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-contain drop-shadow-[0_1px_1px_rgba(15,23,42,0.08)]"
        />
      </span>
    );
  }

  return (
    <span
      title={club.name}
      className="inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 28 32" width={size} height={size} aria-label={club.name}>
        <path
          d="M14 1.5L25 5.5V15.2C25 22.4 20.1 27.9 14 30.5C7.9 27.9 3 22.4 3 15.2V5.5L14 1.5Z"
          fill={club.primary}
          stroke="rgba(15,23,42,0.18)"
          strokeWidth="1.2"
        />
        <text
          x="14"
          y="18.2"
          textAnchor="middle"
          fill={club.primary === '#f8fafc' || club.primary === '#fde100' ? '#0f172a' : '#ffffff'}
          fontSize="7.4"
          fontWeight="800"
          fontFamily='"Plus Jakarta Sans", sans-serif'
          letterSpacing="0.02em"
        >
          {club.short}
        </text>
      </svg>
    </span>
  );
};

/**
 * Player avatar badge showing real headshot/cutout photo when available,
 * with crisp architectural monogram fallback.
 */
export const PlayerBadge: React.FC<{
  player: PlayerRecord;
  size?: 'sm' | 'md' | 'lg';
}> = ({ player, size = 'sm' }) => {
  const initials = `${player.firstName[0] || ''}${player.lastName[0] || ''}`.toUpperCase();
  const safePhoto = safeHttpsImage(player.photoUrl);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [safePhoto]);

  const sizeMap = {
    sm: 'w-9 h-9 text-[12px] rounded-lg',
    md: 'w-12 h-12 text-sm rounded-xl',
    lg: 'w-16 h-16 text-xl rounded-xl',
  };

  return (
    <div
      className={`${sizeMap[size]} relative shrink-0 bg-[#f6f7f9] border border-[#e4e7ec] flex items-center justify-center font-display font-bold text-[#111317] tracking-tight select-none`}
      style={{ boxShadow: `inset 0 -3px 0 0 ${player.jerseyPrimary || '#4d7c0f'}` }}
      aria-label={player.fullName}
    >
      <div className="w-full h-full overflow-hidden rounded-[inherit] flex items-center justify-center">
        {safePhoto && !imgError ? (
          <img
            src={safePhoto}
            alt={player.fullName}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover object-top"
          />
        ) : (
          <span>{initials}</span>
        )}
      </div>
      {size === 'lg' && (
        <span className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded bg-[#111317] text-[10px] font-mono tabular-nums font-bold text-[#c4f85a] leading-none shadow-sm">
          #{player.kitNumber}
        </span>
      )}
    </div>
  );
};

const PITCH_POSITIONS: Record<SpecificPosition, { x: number; y: number }> = {
  ST: { x: 90, y: 40 },
  LW: { x: 34, y: 52 },
  RW: { x: 146, y: 52 },
  CAM: { x: 90, y: 82 },
  LM: { x: 30, y: 112 },
  CM: { x: 90, y: 118 },
  RM: { x: 150, y: 112 },
  CDM: { x: 90, y: 150 },
  LWB: { x: 28, y: 158 },
  RWB: { x: 152, y: 158 },
  LB: { x: 30, y: 186 },
  CB: { x: 90, y: 190 },
  RB: { x: 150, y: 186 },
  GK: { x: 90, y: 222 },
};

/**
 * Clean tactical pitch position map styled after Opta / StatsBomb / Transfermarkt.
 */
export const TacticalPitchMap: React.FC<{
  primaryPos: SpecificPosition;
  secondaryPos?: SpecificPosition;
}> = ({ primaryPos, secondaryPos }) => {
  const primary = PITCH_POSITIONS[primaryPos] ?? { x: 90, y: 120 };
  const secondary = secondaryPos ? PITCH_POSITIONS[secondaryPos] : null;

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="0 0 180 240"
        className="w-full max-w-[172px] rounded-xl border border-[#d6dde6] shadow-inner"
        aria-label={`Tactical position map: ${primaryPos}${secondaryPos ? `, ${secondaryPos}` : ''}`}
      >
        {/* Classic British pitch mowed turf bands */}
        <rect width="180" height="240" fill="#174432" />
        <rect y="0" width="180" height="30" fill="#1b4e3a" />
        <rect y="60" width="180" height="30" fill="#1b4e3a" />
        <rect y="120" width="180" height="30" fill="#1b4e3a" />
        <rect y="180" width="180" height="30" fill="#1b4e3a" />

        {/* Pitch chalk lines */}
        <rect x="10" y="10" width="160" height="220" fill="none" stroke="rgba(255,255,255,0.42)" strokeWidth="1.2" />
        <line x1="10" y1="120" x2="170" y2="120" stroke="rgba(255,255,255,0.42)" strokeWidth="1.2" />
        <circle cx="90" cy="120" r="24" fill="none" stroke="rgba(255,255,255,0.42)" strokeWidth="1.2" />
        <circle cx="90" cy="120" r="2" fill="rgba(255,255,255,0.55)" />

        {/* Top penalty area */}
        <rect x="44" y="10" width="92" height="36" fill="none" stroke="rgba(255,255,255,0.42)" strokeWidth="1.2" />
        <rect x="66" y="10" width="48" height="14" fill="none" stroke="rgba(255,255,255,0.42)" strokeWidth="1.2" />

        {/* Bottom penalty area */}
        <rect x="44" y="194" width="92" height="36" fill="none" stroke="rgba(255,255,255,0.42)" strokeWidth="1.2" />
        <rect x="66" y="216" width="48" height="14" fill="none" stroke="rgba(255,255,255,0.42)" strokeWidth="1.2" />

        {/* Secondary Position Marker */}
        {secondary && (
          <g>
            <circle cx={secondary.x} cy={secondary.y} r="14" fill="#fbbf24" fillOpacity="0.22" />
            <circle cx={secondary.x} cy={secondary.y} r="9.5" fill="#0f172a" stroke="#fbbf24" strokeWidth="1.6" />
            <text
              x={secondary.x}
              y={secondary.y + 3}
              textAnchor="middle"
              fill="#fde68a"
              fontSize="7.5"
              fontWeight="700"
              fontFamily='"IBM Plex Mono", monospace'
            >
              {secondaryPos}
            </text>
          </g>
        )}

        {/* Primary Position Marker */}
        <g>
          <circle cx={primary.x} cy={primary.y} r="18" fill="#c4f85a" fillOpacity="0.24" />
          <circle cx={primary.x} cy={primary.y} r="11.5" fill="#111317" stroke="#c4f85a" strokeWidth="2" />
          <text
            x={primary.x}
            y={primary.y + 3.2}
            textAnchor="middle"
            fill="#c4f85a"
            fontSize="8.2"
            fontWeight="800"
            fontFamily='"IBM Plex Mono", monospace'
          >
            {primaryPos}
          </text>
        </g>
      </svg>

      <div className="mt-2.5 flex items-center gap-3 text-[11px] text-[#6b7280]">
        <span>
          Primary: <strong className="text-[#111317] font-mono">{primaryPos}</strong>
        </span>
        {secondaryPos && (
          <span>
            Secondary: <strong className="text-[#d97706] font-mono">{secondaryPos}</strong>
          </span>
        )}
      </div>
    </div>
  );
};
