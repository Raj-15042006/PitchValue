import React, { useMemo, useState } from 'react';
import { PlayerRecord, PlayerValuationResult } from '../types/player';
import { computePercentileRank } from '../ml/edaStats';
import nekaFrameImg from '../assets/images/neka_athlete_frame_1796994484140.jpg';

interface AthleteHumanFrameProps {
  player: PlayerRecord;
  peerSet: PlayerRecord[];
  valuation?: PlayerValuationResult;
}

type BodyZoneId = 'vision' | 'frame' | 'strike';

interface ZoneMetric {
  label: string;
  value: string;
  pct: number;
}

interface AnatomicalZone {
  id: BodyZoneId;
  shortLabel: string;
  title: string;
  anatomyTag: string;
  score: number;
  xPct: number;
  yPct: number;
  summary: string;
  metrics: ZoneMetric[];
}

function clampPct(v: number): number {
  return Math.max(5, Math.min(99, Math.round(v)));
}

/**
 * NEKA UI-inspired Anatomical Athlete Human Frame.
 * Maps real player biometrics and per-90 football metrics onto 3 interactive
 * anatomical callout zones (Vision & IQ, Physical, Finishing) over a matte
 * obsidian biometric human figure.
 */
export const AthleteHumanFrame: React.FC<AthleteHumanFrameProps> = ({
  player,
  peerSet,
}) => {
  const [activeZoneId, setActiveZoneId] = useState<BodyZoneId>('strike');
  const [imgError, setImgError] = useState(false);

  const zones = useMemo<AnatomicalZone[]>(() => {
    const peers = peerSet.length > 0 ? peerSet : [player];
    const isGK = player.posGroup === 'GK';

    const pctNpxg = computePercentileRank(player.fbref.npxgPer90, peers.map((p) => p.fbref.npxgPer90));
    const pctXag = computePercentileRank(player.fbref.xagPer90, peers.map((p) => p.fbref.xagPer90));
    const pctSca = computePercentileRank(player.fbref.scaPer90, peers.map((p) => p.fbref.scaPer90));
    const pctPrgP = computePercentileRank(player.fbref.prgPPer90, peers.map((p) => p.fbref.prgPPer90));
    const pctTkl = computePercentileRank(player.fbref.tklIntPer90, peers.map((p) => p.fbref.tklIntPer90));
    const pctPass = computePercentileRank(player.fbref.passCmpPct, peers.map((p) => p.fbref.passCmpPct));
    const pctHeight = computePercentileRank(player.personal.heightCm, peers.map((p) => p.personal.heightCm));
    const pctOvr = computePercentileRank(player.overall, peers.map((p) => p.overall));

    const visionScore = clampPct(pctPass * 0.45 + pctPrgP * 0.35 + pctSca * 0.2);
    const frameScore = clampPct(pctTkl * 0.55 + pctHeight * 0.25 + pctOvr * 0.2);
    const strikeScore = isGK
      ? clampPct(pctOvr * 0.6 + pctPass * 0.4)
      : clampPct(pctNpxg * 0.52 + pctXag * 0.33 + pctSca * 0.15);

    const bmi = (
      player.personal.weightKg /
      Math.pow(Math.max(player.personal.heightCm, 150) / 100, 2)
    ).toFixed(1);

    return [
      {
        id: 'vision',
        shortLabel: 'Vision & IQ',
        title: isGK ? 'Vision & Distribution IQ' : 'Vision & Passing IQ',
        anatomyTag: 'Cranial / Spatial Processing',
        score: visionScore,
        xPct: 50,
        yPct: 14,
        summary:
          visionScore >= 75
            ? 'Elite progressive vision and passing composure relative to positional peers.'
            : visionScore >= 48
            ? 'Reliable link-up distribution with solid progressive decision-making.'
            : 'Direct vertical profile focused on final-third execution over volume passing.',
        metrics: [
          { label: 'Pass Completion', value: `${player.fbref.passCmpPct.toFixed(1)}%`, pct: pctPass },
          { label: 'Progressive Passes / 90', value: player.fbref.prgPPer90.toFixed(2), pct: pctPrgP },
          { label: 'Shot-Creating Actions / 90', value: player.fbref.scaPer90.toFixed(2), pct: pctSca },
        ],
      },
      {
        id: 'frame',
        shortLabel: 'Physical',
        title: 'Physical Frame & Duel Strength',
        anatomyTag: 'Torso / Upper Frame',
        score: frameScore,
        xPct: 38,
        yPct: 40,
        summary: `${player.personal.heightCm} cm (${player.height}) and ${player.personal.weightKg} kg frame (BMI ${bmi}) anchoring defensive duels and aerial contests.`,
        metrics: [
          { label: 'Tackles + Interceptions / 90', value: player.fbref.tklIntPer90.toFixed(2), pct: pctTkl },
          { label: 'Stature vs. Peer Group', value: `${player.personal.heightCm} cm`, pct: pctHeight },
          { label: 'Weight / Power Ratio', value: `${player.personal.weightKg} kg`, pct: clampPct(50 + (player.personal.weightKg - 75) * 2.4) },
        ],
      },
      {
        id: 'strike',
        shortLabel: isGK ? 'Shot-Stop' : 'Finishing',
        title: isGK ? 'Shot-Stopping & Footwork' : 'Finishing & Foot Mastery',
        anatomyTag: `Lower Limb / ${player.preferredFoot === 'R' ? 'Right' : 'Left'} Foot Dominant`,
        score: strikeScore,
        xPct: 45,
        yPct: 76,
        summary: isGK
          ? `Composed ${player.preferredFoot === 'R' ? 'right' : 'left'}-footed goalkeeper anchoring shot-stopping and buildup transitions.`
          : `${player.preferredFoot === 'R' ? 'Right' : 'Left'}-footed threat generating ${player.fbref.npxgPer90.toFixed(2)} npxG and ${player.fbref.xagPer90.toFixed(2)} xAG per 90.`,
        metrics: [
          { label: 'Non-Penalty xG / 90', value: player.fbref.npxgPer90.toFixed(2), pct: pctNpxg },
          { label: 'Expected Assisted Goals / 90', value: player.fbref.xagPer90.toFixed(2), pct: pctXag },
          {
            label: 'Season G + A Output',
            value: `${Math.round(player.fbref.glsPer90 * player.fbref.nineties)}G · ${Math.round(player.fbref.astPer90 * player.fbref.nineties)}A`,
            pct: clampPct((pctNpxg + pctXag) / 2),
          },
        ],
      },
    ];
  }, [peerSet, player]);

  const activeZone = zones.find((z) => z.id === activeZoneId) ?? zones[2];

  const compositeIndex = useMemo(() => {
    return Math.round(zones.reduce((sum, z) => sum + z.score, 0) / zones.length);
  }, [zones]);

  return (
    <div className="rounded-[20px] bg-[#111317] border border-[#232730] text-white overflow-hidden shadow-[0_6px_22px_rgba(17,19,23,0.10)]">
      <div className="grid grid-cols-1 xl:grid-cols-12">
        {/* Left: NEKA Anatomical Human Frame Stage */}
        <div className="xl:col-span-6 relative bg-[#0c0e12] border-b xl:border-b-0 xl:border-r border-[#232730] p-5 flex flex-col justify-between min-h-[390px] sm:min-h-[430px]">
          <div className="flex items-start justify-between gap-3 z-10">
            <div>
              <p className="text-[11px] font-medium text-[#9ca3af]">Athletic Frame</p>
              <h3 className="text-sm font-display font-bold text-white mt-0.5">
                {player.fullName}
              </h3>
            </div>
            <div className="text-right font-mono tabular-nums">
              <span className="text-[10.5px] font-sans text-[#9ca3af] block">Peer Composite</span>
              <span className="text-base font-bold text-[#c4f85a]">{compositeIndex} / 99</span>
            </div>
          </div>

          {/* Centered Anatomical Figure with Interactive Callout Pins */}
          <div className="relative mx-auto my-2 w-full max-w-[300px] aspect-[3/4] select-none">
            {/* Subtle Architectural Measurement Grid Lines */}
            <div
              className="pointer-events-none absolute inset-0 opacity-20"
              aria-hidden="true"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)',
                backgroundSize: '32px 32px',
              }}
            />

            {!imgError ? (
              <img
                src={nekaFrameImg}
                alt={`Anatomical biometric frame for ${player.fullName}`}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-contain object-center mix-blend-lighten opacity-95 pointer-events-none"
              />
            ) : (
              /* Precision Vector Human Silhouette Fallback */
              <svg
                viewBox="0 0 240 320"
                className="w-full h-full text-[#374151]"
                fill="none"
                aria-label={`Anatomical biometric silhouette for ${player.fullName}`}
              >
                <circle cx="120" cy="40" r="20" stroke="currentColor" strokeWidth="1.5" />
                <path
                  d="M84 74 C92 64 148 64 156 74 L172 132 L156 138 L146 96 L142 174 L152 288 L132 288 L120 198 L108 288 L88 288 L98 174 L94 96 L84 138 L68 132 Z"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  fill="rgba(255,255,255,0.03)"
                />
              </svg>
            )}

            {/* Interactive Anatomical Nodes */}
            {zones.map((zone) => {
              const isSelected = zone.id === activeZone.id;
              const isRightAligned = zone.xPct >= 50;
              return (
                <button
                  key={zone.id}
                  type="button"
                  onClick={() => setActiveZoneId(zone.id)}
                  onMouseEnter={() => setActiveZoneId(zone.id)}
                  style={{ left: `${zone.xPct}%`, top: `${zone.yPct}%` }}
                  aria-label={`Inspect ${zone.title}: ${zone.score}th percentile`}
                  className="group absolute -translate-x-1/2 -translate-y-1/2 z-20 focus-visible:outline-none"
                >
                  <span
                    className={`relative flex items-center justify-center w-6 h-6 rounded-full transition-transform duration-150 ${
                      isSelected ? 'scale-115' : 'hover:scale-110'
                    }`}
                  >
                    <span
                      className={`absolute inset-0 rounded-full border transition-colors ${
                        isSelected
                          ? 'border-[#c4f85a] bg-[#c4f85a]/20'
                          : 'border-white/35 bg-white/10 group-hover:border-[#c4f85a]/70'
                      }`}
                    />
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isSelected ? 'bg-[#c4f85a]' : 'bg-white/80 group-hover:bg-[#c4f85a]'
                      }`}
                    />
                  </span>

                  {/* Clean Floating Coordinate Label */}
                  <span
                    className={`hidden sm:flex items-center gap-1.5 absolute top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-[7px] text-[10.5px] whitespace-nowrap transition-all pointer-events-none ${
                      isRightAligned ? 'left-7' : 'right-7'
                    } ${
                      isSelected
                        ? 'bg-[#c4f85a] text-[#111317] font-bold shadow-[0_6px_18px_rgba(196,248,90,0.28)]'
                        : 'bg-[#181b22]/90 text-[#d1d5db] border border-[#2d323e] font-medium'
                    }`}
                  >
                    <span>{zone.shortLabel}</span>
                    <span className="font-mono tabular-nums">{zone.score}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Unboxed Biometric Baseline Strip */}
          <div className="pt-3 border-t border-[#1e222b] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#9ca3af]">
            <span>{player.personal.heightCm} cm</span>
            <span aria-hidden="true" className="text-[#374151]">·</span>
            <span>{player.personal.weightKg} kg</span>
            <span aria-hidden="true" className="text-[#374151]">·</span>
            <span>{player.preferredFoot === 'R' ? 'Right Foot' : 'Left Foot'}</span>
            <span aria-hidden="true" className="text-[#374151]">·</span>
            <span className="text-white font-semibold">Age {player.age}</span>
          </div>
        </div>

        {/* Right: Active Anatomical Zone Diagnostic Readout */}
        <div className="xl:col-span-6 p-5 sm:p-6 flex flex-col justify-between gap-6">
          <div>
            {/* Active Zone Header & Percentile Figure */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#232730]">
              <div>
                <p className="text-[11px] font-medium text-[#9ca3af]">
                  {activeZone.anatomyTag} · Select any pin on frame
                </p>
                <h4 className="text-lg sm:text-xl font-display font-bold text-white mt-1 leading-snug">
                  {activeZone.title}
                </h4>
              </div>
              <div className="text-right shrink-0">
                <p className="text-3xl sm:text-[34px] font-display font-extrabold font-mono tabular-nums text-[#c4f85a] leading-none">
                  {activeZone.score}
                </p>
                <p className="text-[10.5px] text-[#9ca3af] mt-1 font-mono">
                  {player.posGroup} Pct
                </p>
              </div>
            </div>

            <p className="text-[13px] text-[#b4bcc8] leading-relaxed mt-4">
              {activeZone.summary}
            </p>

            {/* Zone Per-90 Metric Bars */}
            <div className="mt-5 space-y-3.5">
              {activeZone.metrics.map((m) => (
                <div key={m.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#d1d5db]">{m.label}</span>
                    <div className="flex items-center gap-2.5 font-mono tabular-nums">
                      <span className="text-white font-semibold">{m.value}</span>
                      <span className="text-[11px] text-[#c4f85a] w-9 text-right">{m.pct}th</span>
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#1f242e] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${m.pct}%`,
                        backgroundColor: m.pct >= 72 ? '#c4f85a' : m.pct >= 45 ? '#60a5fa' : '#f97316',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 3 Anatomical Zones Overview Strip */}
          <div className="pt-4 border-t border-[#232730] grid grid-cols-3 gap-2.5 text-center">
            {zones.map((z) => {
              const active = z.id === activeZone.id;
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => setActiveZoneId(z.id)}
                  className={`py-2.5 px-2 rounded-[10px] transition-colors ${
                    active ? 'bg-[#1c212b]' : 'hover:bg-[#171a22]'
                  }`}
                >
                  <span
                    className={`block font-mono tabular-nums text-base font-bold ${
                      active ? 'text-[#c4f85a]' : 'text-white'
                    }`}
                  >
                    {z.score}
                  </span>
                  <span className="block text-[11px] text-[#9ca3af] truncate mt-0.5">
                    {z.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
