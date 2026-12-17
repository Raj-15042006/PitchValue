import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  FileSpreadsheet,
  Plus,
  Search,
  Shield,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MLModelOutput, PlayerRecord } from '../types/player';
import {
  computePercentileRank,
  formatContractShort,
  formatGBPCompact,
  formatWageCompact,
} from '../ml/edaStats';
import { exportEnglishPyramidExcel } from '../utils/excelExport';
import { computeFC27Profile } from '../utils/fc27Ratings';
import { ClubShield, CountryFlag, PlayerBadge } from './VisualBadges';
import { FC27PlayerCard } from './FC27PlayerCard';
import {
  CHART_AXIS_STROKE,
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
  ChartInlineLegend,
  InstitutionalTooltip,
} from './ChartPrimitives';

interface PlayerCompareViewProps {
  players: PlayerRecord[];
  mlOutput: MLModelOutput;
  compareIds: string[];
  onSetCompareIds: (ids: string[]) => void;
  onSelectPlayer: (id: string) => void;
  shortlistIds: Set<string>;
  onToggleShortlist: (id: string) => void;
  fc27Mode: boolean;
  onToggleFc27Mode: (next?: boolean) => void;
}

const SERIES_COLORS = ['#4d7c0f', '#2563eb', '#d97706'];

const COMPARE_METRICS = [
  { key: 'glsPer90', label: 'Goals / 90', extract: (p: PlayerRecord) => p.fbref.glsPer90, fmt: (v: number) => v.toFixed(2) },
  { key: 'npxgPer90', label: 'Non-Penalty xG / 90', extract: (p: PlayerRecord) => p.fbref.npxgPer90, fmt: (v: number) => v.toFixed(2) },
  { key: 'astPer90', label: 'Assists / 90', extract: (p: PlayerRecord) => p.fbref.astPer90, fmt: (v: number) => v.toFixed(2) },
  { key: 'xagPer90', label: 'Expected Assists / 90', extract: (p: PlayerRecord) => p.fbref.xagPer90, fmt: (v: number) => v.toFixed(2) },
  { key: 'scaPer90', label: 'Shot-Creating Actions / 90', extract: (p: PlayerRecord) => p.fbref.scaPer90, fmt: (v: number) => v.toFixed(2) },
  { key: 'prgPPer90', label: 'Progressive Passes / 90', extract: (p: PlayerRecord) => p.fbref.prgPPer90, fmt: (v: number) => v.toFixed(2) },
  { key: 'prgCPer90', label: 'Progressive Carries / 90', extract: (p: PlayerRecord) => p.fbref.prgCPer90, fmt: (v: number) => v.toFixed(2) },
  { key: 'passCmpPct', label: 'Pass Completion %', extract: (p: PlayerRecord) => p.fbref.passCmpPct, fmt: (v: number) => `${v.toFixed(1)}%` },
  { key: 'succTakeOnsPer90', label: 'Successful Take-Ons / 90', extract: (p: PlayerRecord) => p.fbref.succTakeOnsPer90, fmt: (v: number) => v.toFixed(2) },
  { key: 'tklIntPer90', label: 'Tackles + Interceptions / 90', extract: (p: PlayerRecord) => p.fbref.tklIntPer90, fmt: (v: number) => v.toFixed(2) },
  { key: 'aerWonPct', label: 'Aerial Duels Won %', extract: (p: PlayerRecord) => p.fbref.aerWonPct, fmt: (v: number) => `${v.toFixed(1)}%` },
  { key: 'touchesAttPenPer90', label: 'Box Touches / 90', extract: (p: PlayerRecord) => p.fbref.touchesAttPenPer90, fmt: (v: number) => v.toFixed(1) },
];

export const PlayerCompareView: React.FC<PlayerCompareViewProps> = ({
  players,
  mlOutput,
  compareIds,
  onSetCompareIds,
  onSelectPlayer,
  shortlistIds,
  onToggleShortlist,
  fc27Mode,
  onToggleFc27Mode,
}) => {
  const [slotSearch, setSlotSearch] = useState<string>('');
  const [activePickerSlot, setActivePickerSlot] = useState<number | null>(null);

  const selectedPlayers = useMemo(() => {
    const resolved: PlayerRecord[] = [];
    for (const id of compareIds) {
      const found = players.find((p) => p.id === id);
      if (found && !resolved.some((r) => r.id === found.id)) {
        resolved.push(found);
      }
    }
    return resolved.slice(0, 3);
  }, [compareIds, players]);

  const pickerMatches = useMemo(() => {
    const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const qNorm = norm(slotSearch.trim());
    const existing = new Set(selectedPlayers.map((p) => p.id));
    const pool = players.filter((p) => !existing.has(p.id));
    if (!qNorm) {
      return [...pool].sort((a, b) => b.marketValue - a.marketValue).slice(0, 8);
    }
    return pool
      .filter(
        (p) =>
          norm(p.fullName).includes(qNorm) ||
          norm(p.club).includes(qNorm) ||
          p.pos.toLowerCase().includes(qNorm) ||
          norm(p.league).includes(qNorm)
      )
      .slice(0, 8);
  }, [players, selectedPlayers, slotSearch]);

  const handleAssignSlot = (slotIdx: number, playerId: string) => {
    const next = [...selectedPlayers.map((p) => p.id)];
    if (slotIdx < next.length) {
      next[slotIdx] = playerId;
    } else if (next.length < 3) {
      next.push(playerId);
    }
    onSetCompareIds(next);
    setActivePickerSlot(null);
    setSlotSearch('');
  };

  const handleRemoveSlot = (slotIdx: number) => {
    const next = selectedPlayers.filter((_, idx) => idx !== slotIdx).map((p) => p.id);
    onSetCompareIds(next);
  };

  // Peer group percentiles calculated against the primary player's positional cohort (or full pool if mixed)
  const peerCohort = useMemo(() => {
    if (selectedPlayers.length === 0) return players;
    const samePos = selectedPlayers.every((p) => p.posGroup === selectedPlayers[0].posGroup);
    if (samePos) {
      const subset = players.filter((p) => p.posGroup === selectedPlayers[0].posGroup);
      return subset.length >= 10 ? subset : players;
    }
    return players;
  }, [players, selectedPlayers]);

  const radarAxes = useMemo(() => {
    const defs = [
      { label: 'Goal Threat', extract: (p: PlayerRecord) => p.fbref.npxgPer90, fmt: (v: number) => `${v.toFixed(2)} npxG` },
      { label: 'Creativity', extract: (p: PlayerRecord) => p.fbref.xagPer90, fmt: (v: number) => `${v.toFixed(2)} xAG` },
      { label: 'SCA', extract: (p: PlayerRecord) => p.fbref.scaPer90, fmt: (v: number) => `${v.toFixed(2)} /90` },
      { label: 'Prog. Pass', extract: (p: PlayerRecord) => p.fbref.prgPPer90, fmt: (v: number) => `${v.toFixed(2)} /90` },
      { label: 'Prog. Carry', extract: (p: PlayerRecord) => p.fbref.prgCPer90, fmt: (v: number) => `${v.toFixed(2)} /90` },
      { label: 'Ball Winning', extract: (p: PlayerRecord) => p.fbref.tklIntPer90, fmt: (v: number) => `${v.toFixed(2)} /90` },
      { label: 'Aerial %', extract: (p: PlayerRecord) => p.fbref.aerWonPct, fmt: (v: number) => `${v.toFixed(1)}%` },
    ];
    return defs.map((d) => {
      const cohortVals = peerCohort.map(d.extract);
      const row: Record<string, string | number> = { metric: d.label };
      selectedPlayers.forEach((p, idx) => {
        const raw = d.extract(p);
        row[`p${idx}`] = computePercentileRank(raw, cohortVals);
        row[`raw${idx}`] = d.fmt(raw);
      });
      return row;
    });
  }, [peerCohort, selectedPlayers]);

  const trajectoryOverlay = useMemo(() => {
    if (selectedPlayers.length === 0) return [];
    const months = selectedPlayers[0].priceHistory.map((pt) => pt.month);
    return months.map((month, mIdx) => {
      const row: Record<string, string | number> = { month };
      selectedPlayers.forEach((p, idx) => {
        row[`v${idx}`] = p.priceHistory[mIdx]?.marketValue ?? p.marketValue;
      });
      return row;
    });
  }, [selectedPlayers]);

  const valuations = useMemo(
    () =>
      selectedPlayers.map(
        (p) => mlOutput.getDetailedValuation(p.id) ?? mlOutput.valuationsById[p.id]
      ),
    [mlOutput, selectedPlayers]
  );

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#4d7c0f]">Head-to-Head Recruitment Analysis</p>
          <h1 className="text-2xl font-display font-extrabold text-[#111317] tracking-[-0.03em] mt-0.5">
            Player Comparison Matrix
          </h1>
          <p className="text-xs text-[#6b7280] mt-1">
            Benchmark up to 3 players side-by-side across per-90 production, contract leverage, and fair transfer valuation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Comparison display mode"
            className="inline-flex items-center gap-1 p-1 rounded-[11px] bg-[#e8eaef] border border-[#dce0e8]"
          >
            <button
              type="button"
              onClick={() => onToggleFc27Mode(false)}
              className={`px-2.5 py-1.5 rounded-[8px] text-xs font-semibold transition-all whitespace-nowrap ${
                !fc27Mode
                  ? 'bg-white text-[#111317] shadow-xs'
                  : 'text-[#525866] hover:text-[#111317]'
              }`}
            >
              Scout View
            </button>
            <button
              type="button"
              onClick={() => onToggleFc27Mode(true)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-xs font-semibold transition-all whitespace-nowrap ${
                fc27Mode
                  ? 'bg-[#111317] text-[#c4f85a] shadow-xs'
                  : 'text-[#525866] hover:text-[#111317]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              FC27 OVR
            </button>
          </div>
          {selectedPlayers.length > 0 && (
            <button
              type="button"
              onClick={() => exportEnglishPyramidExcel(selectedPlayers, mlOutput, 'ALL')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] bg-[#111317] hover:bg-[#232730] text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#c4f85a]" />
              Export Comparison (.xlsx)
            </button>
          )}
        </div>
      </div>

      {/* 3-Slot Player Selector Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[0, 1, 2].map((slotIdx) => {
          const p = selectedPlayers[slotIdx];
          const val = valuations[slotIdx];
          const color = SERIES_COLORS[slotIdx];
          const isPicking = activePickerSlot === slotIdx;

          if (!p) {
            return (
              <div
                key={slotIdx}
                className="relative rounded-[20px] bg-white border border-dashed border-[#cbd2dc] p-5 flex flex-col justify-center min-h-[144px]"
              >
                {isPicking ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#111317]">Select Player {slotIdx + 1}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setActivePickerSlot(null);
                          setSlotSearch('');
                        }}
                        className="text-[#6b7280] hover:text-[#111317]"
                        aria-label="Cancel player picker"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#6b7280] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        autoFocus
                        value={slotSearch}
                        onChange={(e) => setSlotSearch(e.target.value)}
                        placeholder="Search player or club..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-[10px] bg-[#f6f7f9] border border-[#dce0e8] text-xs text-[#111317] focus:bg-white focus:outline-none focus:border-[#111317]"
                      />
                    </div>
                    <div className="max-h-44 overflow-y-auto divide-y divide-[#eef0f3] border border-[#e4e7ec] rounded-[12px] bg-white">
                      {pickerMatches.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleAssignSlot(slotIdx, m.id)}
                          className="w-full px-3 py-2 text-left text-xs hover:bg-[#f6f7f9] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[#111317] truncate">{m.fullName}</p>
                            <p className="text-[11px] text-[#6b7280] truncate">
                              {m.pos} · {m.club}
                            </p>
                          </div>
                          <span className="font-mono tabular-nums font-semibold text-[#4d7c0f] shrink-0">
                            {formatGBPCompact(m.marketValue)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setActivePickerSlot(slotIdx);
                      setSlotSearch('');
                    }}
                    className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#64748b] hover:text-[#0f172a] transition-colors py-4"
                  >
                    <span className="w-9 h-9 rounded-lg bg-[#f1f5f9] flex items-center justify-center text-[#334155]">
                      <Plus className="w-4 h-4" />
                    </span>
                    <span className="text-xs font-semibold">Add Player {slotIdx + 1} to Compare</span>
                    <span className="text-[11px] text-[#94a3b8]">Search across England, Spain, France &amp; Germany clubs</span>
                  </button>
                )}
              </div>
            );
          }

          const isShortlisted = shortlistIds.has(p.id);
          return (
            <div
              key={p.id}
              className="relative rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-5 flex flex-col justify-between gap-3"
            >
              <div
                className="h-1 w-full rounded-full mb-1"
                style={{ backgroundColor: color }}
                aria-hidden="true"
              />
              {isPicking ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#111317]">Replace {p.lastName}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePickerSlot(null);
                        setSlotSearch('');
                      }}
                      className="text-[#6b7280] hover:text-[#111317]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <input
                    type="text"
                    autoFocus
                    value={slotSearch}
                    onChange={(e) => setSlotSearch(e.target.value)}
                    placeholder="Search replacement..."
                    className="w-full px-3 py-1.5 rounded-[10px] bg-[#f6f7f9] border border-[#dce0e8] text-xs text-[#111317] focus:bg-white focus:outline-none focus:border-[#111317]"
                  />
                  <div className="max-h-36 overflow-y-auto divide-y divide-[#eef0f3] border border-[#e4e7ec] rounded-[12px]">
                    {pickerMatches.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleAssignSlot(slotIdx, m.id)}
                        className="w-full px-2.5 py-1.5 text-left text-xs hover:bg-[#f6f7f9] flex items-center justify-between gap-2"
                      >
                        <span className="font-semibold text-[#111317] truncate">{m.fullName}</span>
                        <span className="font-mono text-[11px] text-[#6b7280] shrink-0">
                          {m.pos} · {formatGBPCompact(m.marketValue)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayerBadge player={p} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectPlayer(p.id)}
                            className="text-sm font-display font-bold text-[#111317] hover:text-[#4d7c0f] truncate inline-flex items-center gap-1"
                          >
                            {p.fullName}
                            <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-[#9ca3af]" />
                          </button>
                        </div>
                        <div className="text-[11.5px] text-[#6b7280] truncate flex items-center gap-1.5 mt-0.5">
                          <CountryFlag code={p.nationalityCode} className="w-3.5 h-2.5" />
                          <ClubShield clubId={p.club} logoUrl={p.clubLogoUrl} size={14} />
                          <span className="truncate">
                            {p.club} · {p.pos} · Age {p.age}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleShortlist(p.id)}
                        title={isShortlisted ? 'Remove from shortlist' : 'Save to shortlist'}
                        className={`p-1.5 rounded-[8px] transition-colors ${
                          isShortlisted
                            ? 'text-[#4d7c0f] bg-[#f3fbe4]'
                            : 'text-[#8a909e] hover:text-[#111317] hover:bg-[#f2f3f5]'
                        }`}
                      >
                        <Bookmark className="w-3.5 h-3.5" fill={isShortlisted ? 'currentColor' : 'none'} />
                      </button>
                      {selectedPlayers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveSlot(slotIdx)}
                          title="Remove from comparison"
                          className="p-1.5 rounded-[8px] text-[#8a909e] hover:text-[#dc2626] hover:bg-red-50 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-end justify-between pt-2 border-t border-[#eef0f3]">
                    <div>
                      <p className="text-[11px] text-[#6b7280]">Market / Fair Value</p>
                      <p className="text-sm font-mono tabular-nums font-bold text-[#111317]">
                        {formatGBPCompact(p.marketValue)}{' '}
                        <span className="text-[#4d7c0f] font-semibold text-xs">
                          / Fair {val ? formatGBPCompact(val.ensemblePredicted) : '—'}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePickerSlot(slotIdx);
                        setSlotSearch('');
                      }}
                      className="text-[11px] font-semibold text-[#525866] hover:text-[#111317] underline underline-offset-2"
                    >
                      Swap
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {selectedPlayers.length >= 2 ? (
        <>
          {/* FC27 Side-by-Side Card & 6-Attribute Head-to-Head Deck */}
          {fc27Mode && (
            <section className="rounded-[20px] bg-[#111317] border border-[#232730] shadow-[0_12px_34px_rgba(17,19,23,0.16)] p-5 sm:p-6 text-white space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#232730]">
                <div>
                  <h2 className="text-base font-display font-bold text-white">
                    FC27 Head-to-Head Ratings &amp; Cards
                  </h2>
                  <p className="text-xs text-[#9ca3af] mt-0.5">
                    OVR rating, potential ceiling, and 6-attribute face stats compared across selected players
                  </p>
                </div>
                <span className="text-xs font-mono text-[#c4f85a] font-semibold">
                  {selectedPlayers.length} Cards Active
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {selectedPlayers.map((p, idx) => (
                  <div key={p.id} className="max-w-[260px] w-full mx-auto">
                    <FC27PlayerCard
                      player={p}
                      fairValue={valuations[idx]?.ensemblePredicted}
                      compact
                      isShortlisted={shortlistIds.has(p.id)}
                      onSelect={() => onSelectPlayer(p.id)}
                      onToggleShortlist={() => onToggleShortlist(p.id)}
                    />
                  </div>
                ))}
              </div>

              {/* 6-Attribute Head-to-Head Matrix */}
              <div className="pt-4 border-t border-[#232730] overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-[#9ca3af] border-b border-[#232730]">
                      <th className="text-left py-2.5 pr-4 font-semibold">Attribute</th>
                      {selectedPlayers.map((p, idx) => (
                        <th key={p.id} className="text-right py-2.5 px-3 font-semibold text-white">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: SERIES_COLORS[idx] }}
                            />
                            {p.lastName} ({p.pos})
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1e222b] font-mono tabular-nums">
                    {(() => {
                      const profiles = selectedPlayers.map((p) => computeFC27Profile(p));
                      const rows = [
                        { label: 'OVR Rating', vals: profiles.map((pr) => pr.ovr) },
                        { label: 'Potential (POT)', vals: profiles.map((pr) => pr.pot) },
                        ...[0, 1, 2, 3, 4, 5].map((i) => ({
                          label: `${profiles[0].attributes[i].code} · ${profiles[0].attributes[i].label}`,
                          vals: profiles.map((pr) => pr.attributes[i].value),
                        })),
                      ];
                      return rows.map((row) => {
                        const maxVal = Math.max(...row.vals);
                        return (
                          <tr key={row.label} className="hover:bg-white/[0.03]">
                            <td className="py-2.5 pr-4 font-sans text-[#d1d5db] font-medium">
                              {row.label}
                            </td>
                            {row.vals.map((v, idx) => (
                              <td
                                key={idx}
                                className={`py-2.5 px-3 text-right font-bold ${
                                  v === maxVal ? 'text-[#c4f85a]' : 'text-[#9ca3af]'
                                }`}
                              >
                                {v}
                              </td>
                            ))}
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Row 1: Overlay Radar + Synchronized 12-Month Price Trajectory */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-5 rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-5">
              <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-sm font-display font-bold text-[#111317]">
                    Multi-Player Percentile Radar
                  </h2>
                  <p className="text-xs text-[#6b7280] mt-0.5">
                    Ranked against positional league peers
                  </p>
                </div>
                <ChartInlineLegend
                  items={selectedPlayers.map((p, idx) => ({
                    label: p.lastName,
                    color: SERIES_COLORS[idx],
                  }))}
                />
              </div>

              <div className="h-[250px] sm:h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart cx="50%" cy="50%" outerRadius="73%" data={radarAxes}>
                    <PolarGrid stroke="#e2e8f0" gridType="polygon" />
                    <PolarAngleAxis
                      dataKey="metric"
                      tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }}
                    />
                    <PolarRadiusAxis
                      angle={90}
                      domain={[0, 100]}
                      tickCount={5}
                      tick={{ fill: '#94a3b8', fontSize: 9 }}
                      axisLine={false}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload[0]) return null;
                        const row = payload[0].payload as Record<string, string | number>;
                        return (
                          <InstitutionalTooltip
                            title={String(row.metric)}
                            subtitle="Percentile Rank (Raw Per-90)"
                            rows={selectedPlayers.map((p, idx) => ({
                              label: p.fullName,
                              value: `${row[`p${idx}`]}th (${row[`raw${idx}`]})`,
                              color: SERIES_COLORS[idx],
                              emphasis: true,
                            }))}
                          />
                        );
                      }}
                    />
                    {selectedPlayers.map((p, idx) => (
                      <Radar
                        key={p.id}
                        name={p.fullName}
                        dataKey={`p${idx}`}
                        stroke={SERIES_COLORS[idx]}
                        fill={SERIES_COLORS[idx]}
                        fillOpacity={idx === 0 ? 0.18 : 0.1}
                        strokeWidth={2.2}
                      />
                    ))}
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="lg:col-span-7 rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-5">
              <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-sm font-display font-bold text-[#111317]">
                    Synchronized 12-Month Valuation Trajectory
                  </h2>
                  <p className="text-xs text-[#6b7280] mt-0.5">
                    Monthly transfer market valuation momentum (£M) across selected targets
                  </p>
                </div>
                <ChartInlineLegend
                  items={selectedPlayers.map((p, idx) => ({
                    label: p.lastName,
                    color: SERIES_COLORS[idx],
                  }))}
                />
              </div>

              <div className="h-[250px] sm:h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trajectoryOverlay} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
                    <XAxis
                      dataKey="month"
                      tick={CHART_AXIS_TICK}
                      axisLine={{ stroke: CHART_AXIS_STROKE }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={CHART_AXIS_TICK}
                      tickFormatter={(v) => `£${v}M`}
                      axisLine={false}
                      tickLine={false}
                      width={52}
                    />
                    <Tooltip
                      cursor={{ stroke: '#94a3b8', strokeDasharray: '3 3' }}
                      content={({ active, payload, label }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        return (
                          <InstitutionalTooltip
                            title={`Valuation Snapshot · ${label}`}
                            rows={selectedPlayers.map((p, idx) => {
                              const v = Number(payload.find((item) => item.dataKey === `v${idx}`)?.value ?? p.marketValue);
                              return {
                                label: p.fullName,
                                value: formatGBPCompact(v),
                                color: SERIES_COLORS[idx],
                                emphasis: true,
                              };
                            })}
                          />
                        );
                      }}
                    />
                    {selectedPlayers.map((p, idx) => (
                      <Line
                        key={p.id}
                        type="monotone"
                        dataKey={`v${idx}`}
                        name={p.fullName}
                        stroke={SERIES_COLORS[idx]}
                        strokeWidth={2.4}
                        dot={false}
                        activeDot={{ r: 5, fill: SERIES_COLORS[idx], stroke: '#ffffff', strokeWidth: 2 }}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Row 2: Financial & Contract Matrix + Per-90 Metric Bars */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-5 rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#e4e7ec]">
                <h2 className="text-sm font-display font-bold text-[#111317]">
                  Financial &amp; Contract Specification
                </h2>
                <p className="text-xs text-[#6b7280] mt-0.5">
                  Highlighted figures denote the most favorable metric in each row
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#f6f7f9] border-b border-[#e4e7ec] text-[#6b7280]">
                    <tr>
                      <th className="text-left py-2.5 px-4 font-semibold">Metric</th>
                      {selectedPlayers.map((p, idx) => (
                        <th key={p.id} className="text-right py-2.5 px-3 font-semibold text-[#0f172a]">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-[2px]"
                              style={{ backgroundColor: SERIES_COLORS[idx] }}
                            />
                            {p.lastName}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eef1f5] font-mono tabular-nums">
                    {[
                      {
                        label: 'Market Value',
                        vals: selectedPlayers.map((p) => p.marketValue),
                        fmt: (v: number) => formatGBPCompact(v),
                        best: 'low' as const,
                      },
                      {
                        label: 'Fair Value',
                        vals: valuations.map((v, i) => v?.ensemblePredicted ?? selectedPlayers[i].marketValue),
                        fmt: (v: number) => formatGBPCompact(v),
                        best: 'high' as const,
                      },
                      {
                        label: 'Value Gap (%)',
                        vals: valuations.map((v) => v?.residualPct ?? 0),
                        fmt: (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
                        best: 'high' as const,
                      },
                      {
                        label: 'Asking Price',
                        vals: selectedPlayers.map((p) => p.askingPrice),
                        fmt: (v: number) => formatGBPCompact(v),
                        best: 'low' as const,
                      },
                      {
                        label: 'Weekly Wage',
                        vals: selectedPlayers.map((p) => p.wageWeekly),
                        fmt: (v: number) => formatWageCompact(v),
                        best: 'low' as const,
                      },
                      {
                        label: 'Contract Left',
                        vals: selectedPlayers.map((p) => p.contractMonths),
                        fmt: (v: number) => formatContractShort(v),
                        best: 'low' as const,
                      },
                      {
                        label: 'Age',
                        vals: selectedPlayers.map((p) => p.age),
                        fmt: (v: number) => `${v} yrs`,
                        best: 'low' as const,
                      },
                      {
                        label: 'Performance Index',
                        vals: selectedPlayers.map((p) => p.overall),
                        fmt: (v: number) => `${v}`,
                        best: 'high' as const,
                      },
                      {
                        label: '12m Momentum',
                        vals: valuations.map((v) => v?.valueChange12mPct ?? 0),
                        fmt: (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
                        best: 'high' as const,
                      },
                    ].map((row) => {
                      const target = row.best === 'high' ? Math.max(...row.vals) : Math.min(...row.vals);
                      return (
                        <tr key={row.label} className="hover:bg-[#f8fafc]">
                          <td className="py-2.5 px-4 font-sans font-medium text-[#475569]">{row.label}</td>
                          {row.vals.map((valNum, idx) => {
                            const isBest = valNum === target && row.vals.some((x) => x !== target);
                            return (
                              <td
                                key={`${row.label}-${idx}`}
                                className={`py-2.5 px-3 text-right ${
                                  isBest ? 'font-bold text-[#4d7c0f] bg-[#f4fbe6]' : 'text-[#374151]'
                                }`}
                              >
                                {row.fmt(valNum)}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="lg:col-span-7 rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-display font-bold text-[#111317]">
                    Per-90 Statistical Output Breakdown
                  </h2>
                  <p className="text-xs text-[#6b7280] mt-0.5">
                    Normalized against the highest output in each category across selected players
                  </p>
                </div>
                <ChartInlineLegend
                  items={selectedPlayers.map((p, idx) => ({
                    label: p.lastName,
                    color: SERIES_COLORS[idx],
                  }))}
                />
              </div>

              <div className="space-y-3.5">
                {COMPARE_METRICS.map((m) => {
                  const rawVals = selectedPlayers.map((p) => m.extract(p));
                  const maxVal = Math.max(...rawVals, 0.01);
                  return (
                    <div key={m.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#334155]">{m.label}</span>
                        <div className="flex items-center gap-3 font-mono tabular-nums text-[11.5px]">
                          {selectedPlayers.map((p, idx) => (
                            <span
                              key={p.id}
                              className="font-semibold"
                              style={{ color: SERIES_COLORS[idx] }}
                            >
                              {m.fmt(rawVals[idx])}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-1">
                        {selectedPlayers.map((p, idx) => {
                          const pct = Math.max(4, Math.round((rawVals[idx] / maxVal) * 100));
                          return (
                            <div key={p.id} className="h-1.5 w-full rounded-sm bg-[#eef1f5] overflow-hidden">
                              <div
                                className="h-full rounded-sm transition-all duration-300"
                                style={{ width: `${pct}%`, backgroundColor: SERIES_COLORS[idx] }}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </>
      ) : (
        <section className="rounded-[20px] bg-white border border-[#e4e7ec] py-14 px-6 text-center">
          <p className="text-sm font-semibold text-[#111317]">Select at least two players to begin comparison</p>
          <p className="text-xs text-[#6b7280] mt-1">
            Use the player slots above or click the Compare button on any player row in Player Search.
          </p>
        </section>
      )}
    </div>
  );
};
