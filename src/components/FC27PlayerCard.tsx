import React, { useMemo } from 'react';
import { Bookmark, GitCompareArrows } from 'lucide-react';
import { PlayerRecord } from '../types/player';
import { computeFC27Profile, FC27CardTier, getAttrBarTone, getAttrTextTone } from '../utils/fc27Ratings';
import { formatGBPCompact } from '../ml/edaStats';
import { ClubShield, CountryFlag, PlayerBadge } from './VisualBadges';

interface TierPalette {
  shell: string;
  innerBorder: string;
  accentLine: string;
  ovrText: string;
  posText: string;
  nameText: string;
  statValText: string;
  statLblText: string;
  subText: string;
  footerBg: string;
  sheen: string;
}

const TIER_PALETTES: Record<FC27CardTier, TierPalette> = {
  elite: {
    shell: 'bg-gradient-to-b from-[#171a22] via-[#111317] to-[#0a0c10] border-[#d4af37]/55',
    innerBorder: 'border-[#d4af37]/25',
    accentLine: 'bg-gradient-to-r from-transparent via-[#c4f85a]/70 to-transparent',
    ovrText: 'text-[#c4f85a]',
    posText: 'text-[#f3d98b]',
    nameText: 'text-white',
    statValText: 'text-white',
    statLblText: 'text-[#9ca3af]',
    subText: 'text-[#9ca3af]',
    footerBg: 'bg-white/[0.04] border-white/10',
    sheen: 'from-[#c4f85a]/10 via-transparent to-[#d4af37]/10',
  },
  gold: {
    shell: 'bg-gradient-to-b from-[#f6e6b4] via-[#ebd082] to-[#d4b052] border-[#b48a28]/60',
    innerBorder: 'border-[#8a6516]/20',
    accentLine: 'bg-gradient-to-r from-transparent via-[#78550f]/45 to-transparent',
    ovrText: 'text-[#1c1608]',
    posText: 'text-[#4a360a]',
    nameText: 'text-[#1a1406]',
    statValText: 'text-[#1a1406]',
    statLblText: 'text-[#574110]',
    subText: 'text-[#574110]',
    footerBg: 'bg-[#1c1608]/[0.07] border-[#78550f]/20',
    sheen: 'from-white/40 via-transparent to-[#9a721c]/15',
  },
  silver: {
    shell: 'bg-gradient-to-b from-[#eef1f5] via-[#dde3eb] to-[#c7d0dc] border-[#94a3b8]/60',
    innerBorder: 'border-[#475569]/18',
    accentLine: 'bg-gradient-to-r from-transparent via-[#475569]/40 to-transparent',
    ovrText: 'text-[#111317]',
    posText: 'text-[#334155]',
    nameText: 'text-[#111317]',
    statValText: 'text-[#111317]',
    statLblText: 'text-[#475569]',
    subText: 'text-[#475569]',
    footerBg: 'bg-[#111317]/[0.05] border-[#475569]/18',
    sheen: 'from-white/55 via-transparent to-[#64748b]/12',
  },
  bronze: {
    shell: 'bg-gradient-to-b from-[#e7c4a1] via-[#d3a173] to-[#b57c4b] border-[#8c5429]/55',
    innerBorder: 'border-[#5c3314]/20',
    accentLine: 'bg-gradient-to-r from-transparent via-[#5c3314]/45 to-transparent',
    ovrText: 'text-[#231206]',
    posText: 'text-[#4d280d]',
    nameText: 'text-[#231206]',
    statValText: 'text-[#231206]',
    statLblText: 'text-[#4d280d]',
    subText: 'text-[#4d280d]',
    footerBg: 'bg-[#231206]/[0.07] border-[#5c3314]/20',
    sheen: 'from-white/30 via-transparent to-[#6b3b16]/15',
  },
};

interface FC27PlayerCardProps {
  player: PlayerRecord;
  fairValue?: number;
  compact?: boolean;
  isShortlisted?: boolean;
  isCompared?: boolean;
  onSelect?: () => void;
  onToggleShortlist?: () => void;
  onToggleCompare?: () => void;
}

export const FC27PlayerCard: React.FC<FC27PlayerCardProps> = ({
  player,
  fairValue,
  compact = false,
  isShortlisted = false,
  isCompared = false,
  onSelect,
  onToggleShortlist,
  onToggleCompare,
}) => {
  const profile = useMemo(() => computeFC27Profile(player), [player]);
  const pal = TIER_PALETTES[profile.tier];
  const leftStats = profile.attributes.slice(0, 3);
  const rightStats = profile.attributes.slice(3, 6);

  return (
    <article
      onClick={onSelect}
      className={`group relative rounded-t-[24px] rounded-b-[18px] border overflow-hidden transition-transform duration-200 ${
        onSelect ? 'cursor-pointer hover:-translate-y-1' : ''
      } ${pal.shell} shadow-[0_10px_26px_rgba(17,19,23,0.12)]`}
    >
      {/* Subtle diagonal FC27 foil sheen */}
      <div
        className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${pal.sheen}`}
        aria-hidden="true"
      />

      {/* Geometric FC27 inner hairline frame */}
      <div
        className={`relative m-2 rounded-t-[18px] rounded-b-[13px] border ${pal.innerBorder} ${
          compact ? 'p-3' : 'p-4'
        }`}
      >
        {/* Top Rating Column + Avatar */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col items-center w-[52px] shrink-0">
            <span
              className={`font-display font-extrabold font-mono tabular-nums leading-none tracking-tight ${
                compact ? 'text-[30px]' : 'text-[36px]'
              } ${pal.ovrText}`}
            >
              {profile.ovr}
            </span>
            <span
              className={`font-mono font-bold tracking-wider mt-1 ${
                compact ? 'text-[11px]' : 'text-xs'
              } ${pal.posText}`}
            >
              {player.pos}
            </span>

            <div className={`w-7 h-px my-2 ${pal.accentLine}`} />

            <CountryFlag
              code={player.nationalityCode}
              name={player.nationalityName}
              className="w-6 h-4 rounded-[3px] shadow-xs"
            />
            <div className="mt-1.5">
              <ClubShield clubId={player.club} logoUrl={player.clubLogoUrl} size={22} />
            </div>
          </div>

          <div className="flex-1 flex flex-col items-center justify-center pt-1 min-w-0">
            <PlayerBadge player={player} size={compact ? 'md' : 'lg'} />
            <div className={`mt-2 text-[10.5px] font-mono tabular-nums font-semibold ${pal.subText}`}>
              POT {profile.pot}
              {profile.growth > 0 ? ` (+${profile.growth})` : ''}
            </div>
          </div>
        </div>

        {/* Nameplate */}
        <div className="mt-3 text-center">
          <div className={`h-px w-full mb-2 ${pal.accentLine}`} />
          <h3
            className={`font-display font-extrabold tracking-tight truncate ${
              compact ? 'text-sm' : 'text-[15.5px]'
            } ${pal.nameText}`}
            title={player.fullName}
          >
            {player.lastName || player.fullName}
          </h3>
          <p className={`text-[11px] truncate mt-0.5 ${pal.subText}`}>
            {player.club} · {profile.roleTitle}
          </p>
        </div>

        {/* Classic 2x3 FC27 Face-Stat Grid */}
        <div className={`mt-3 pt-2.5 border-t ${pal.innerBorder} grid grid-cols-2 gap-x-4 gap-y-1.5`}>
          <div className="space-y-1">
            {leftStats.map((s) => (
              <div key={s.code} className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className={`font-extrabold text-[13px] ${pal.statValText}`}>{s.value}</span>
                <span className={`text-[11px] font-semibold tracking-wide ${pal.statLblText}`}>
                  {s.code}
                </span>
              </div>
            ))}
          </div>
          <div className={`space-y-1 pl-3 border-l ${pal.innerBorder}`}>
            {rightStats.map((s) => (
              <div key={s.code} className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className={`font-extrabold text-[13px] ${pal.statValText}`}>{s.value}</span>
                <span className={`text-[11px] font-semibold tracking-wide ${pal.statLblText}`}>
                  {s.code}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Market Value + Quick Actions Footer */}
        <div
          className={`mt-3 rounded-[10px] border px-2.5 py-2 flex items-center justify-between gap-2 ${pal.footerBg}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="min-w-0 font-mono tabular-nums">
            <span className={`text-xs font-bold block leading-tight ${pal.nameText}`}>
              {formatGBPCompact(player.marketValue)}
            </span>
            {fairValue !== undefined && (
              <span className={`text-[10px] block leading-tight mt-0.5 ${pal.subText}`}>
                Fair {formatGBPCompact(fairValue)}
              </span>
            )}
          </div>

          {(onToggleShortlist || onToggleCompare) && (
            <div className="flex items-center gap-1 shrink-0">
              {onToggleShortlist && (
                <button
                  type="button"
                  onClick={onToggleShortlist}
                  aria-label={isShortlisted ? 'Remove from shortlist' : 'Add to shortlist'}
                  className={`p-1.5 rounded-[7px] transition-colors ${
                    isShortlisted
                      ? 'bg-[#111317] text-[#c4f85a]'
                      : profile.tier === 'elite'
                      ? 'bg-white/10 text-[#d1d5db] hover:bg-white/20 hover:text-white'
                      : 'bg-[#111317]/10 text-[#111317] hover:bg-[#111317] hover:text-white'
                  }`}
                >
                  <Bookmark className={`w-3.5 h-3.5 ${isShortlisted ? 'fill-current' : ''}`} />
                </button>
              )}
              {onToggleCompare && (
                <button
                  type="button"
                  onClick={onToggleCompare}
                  aria-label={isCompared ? 'Remove from comparison' : 'Add to comparison'}
                  className={`p-1.5 rounded-[7px] transition-colors ${
                    isCompared
                      ? 'bg-[#111317] text-[#c4f85a]'
                      : profile.tier === 'elite'
                      ? 'bg-white/10 text-[#d1d5db] hover:bg-white/20 hover:text-white'
                      : 'bg-[#111317]/10 text-[#111317] hover:bg-[#111317] hover:text-white'
                  }`}
                >
                  <GitCompareArrows className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
};

interface FC27DossierPanelProps {
  player: PlayerRecord;
  fairValue?: number;
}

/**
 * Full FC27 Rating & Attribute Breakdown Card for Player Dossier when FC27 Mode is enabled.
 */
export const FC27DossierPanel: React.FC<FC27DossierPanelProps> = ({ player, fairValue }) => {
  const profile = useMemo(() => computeFC27Profile(player), [player]);

  return (
    <section className="rounded-[20px] bg-[#111317] border border-[#232730] shadow-[0_12px_34px_rgba(17,19,23,0.16)] p-5 sm:p-6 text-white">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#232730]">
        <div>
          <h3 className="text-base font-display font-bold text-white tracking-tight">
            FC27 Player Rating &amp; Attribute Card
          </h3>
          <p className="text-xs text-[#9ca3af] mt-0.5">
            {profile.tierLabel} · {profile.roleTitle} · Age {player.age} · {player.pos}
            {player.secondaryPos ? ` / ${player.secondaryPos}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-5 font-mono tabular-nums text-xs">
          <div>
            <span className="text-[#9ca3af] block text-[11px]">OVR Rating</span>
            <span className="text-xl font-extrabold text-[#c4f85a]">{profile.ovr}</span>
          </div>
          <div className="pl-5 border-l border-[#232730]">
            <span className="text-[#9ca3af] block text-[11px]">Potential</span>
            <span className="text-xl font-extrabold text-white">
              {profile.pot}
              {profile.growth > 0 && (
                <span className="text-xs text-[#c4f85a] ml-1">+{profile.growth}</span>
              )}
            </span>
          </div>
          <div className="pl-5 border-l border-[#232730] hidden sm:block">
            <span className="text-[#9ca3af] block text-[11px]">Weak Foot / Skills</span>
            <span className="text-sm font-bold text-white">
              {profile.weakFoot}/5 WF · {profile.skillMoves}/5 SM
            </span>
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Left: Authentic FC27 Player Card */}
        <div className="lg:col-span-4 max-w-[260px] w-full mx-auto">
          <FC27PlayerCard player={player} fairValue={fairValue} />
        </div>

        {/* Right: 6-Attribute FC27 Bar Matrix + Tactical Meta */}
        <div className="lg:col-span-8 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
            {profile.attributes.map((attr) => (
              <div key={attr.code} className="space-y-1.5">
                <div className="flex items-baseline justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[#c4f85a] w-8">{attr.code}</span>
                    <span className="text-[#d1d5db] font-medium">{attr.label}</span>
                  </div>
                  <span
                    className={`font-mono tabular-nums text-base font-extrabold ${getAttrTextTone(
                      attr.value,
                      true
                    )}`}
                  >
                    {attr.value}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#1f242e] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${getAttrBarTone(attr.value)}`}
                    style={{ width: `${attr.value}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-[#232730] grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <span className="text-[#9ca3af] block text-[11px]">Preferred Foot</span>
              <span className="font-semibold text-white mt-0.5 block">
                {player.preferredFoot === 'L' ? 'Left' : 'Right'}
              </span>
            </div>
            <div>
              <span className="text-[#9ca3af] block text-[11px]">Work Rate</span>
              <span className="font-semibold text-white mt-0.5 block">{profile.workRate}</span>
            </div>
            <div>
              <span className="text-[#9ca3af] block text-[11px]">Weak Foot</span>
              <span className="font-mono tabular-nums font-semibold text-[#c4f85a] mt-0.5 block">
                {profile.weakFoot} / 5
              </span>
            </div>
            <div>
              <span className="text-[#9ca3af] block text-[11px]">Skill Moves</span>
              <span className="font-mono tabular-nums font-semibold text-[#c4f85a] mt-0.5 block">
                {profile.skillMoves} / 5
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
