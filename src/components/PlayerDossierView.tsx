import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Bookmark,
  FileSpreadsheet,
  GitCompareArrows,
  Loader2,
  MoreHorizontal,
  Printer,
  Search,
  Shield,
  SlidersHorizontal,
  TrendingUp,
  UserRound,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CareerSeasonRow, MLModelOutput, PlayerRecord } from '../types/player';
import {
  computePercentileRank,
  formatContractLong,
  formatGBPCompact,
  formatGBPFull,
  formatWageFull,
} from '../ml/edaStats';
import { exportEnglishPyramidExcel } from '../utils/excelExport';
import { ClubShield, CountryFlag, PlayerBadge } from './VisualBadges';
import { AthleteHumanFrame } from './AthleteHumanFrame';
import { FC27DossierPanel } from './FC27PlayerCard';
import { ContractNegotiationModal, FBRefEditModal } from './PlayerActionModals';
import {
  CHART_AXIS_STROKE,
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
  ChartInlineLegend,
  InstitutionalTooltip,
} from './ChartPrimitives';

interface PlayerDossierViewProps {
  players: PlayerRecord[];
  selectedPlayerId: string;
  onSelectPlayer: (id: string) => void;
  onBackToSearch: () => void;
  mlOutput: MLModelOutput;
  onUpdatePlayer: (id: string, updates: Partial<PlayerRecord>, persistOverride?: boolean) => void;
  isShortlisted: boolean;
  onToggleShortlist: (id: string) => void;
  onAddToCompare: (id: string) => void;
  fc27Mode: boolean;
  onToggleFc27Mode: (next?: boolean) => void;
}

function formatMarketValueLong(millions: number): string {
  if (!Number.isFinite(millions) || millions <= 0) return '£0.0 Million';
  if (millions >= 1) return `£${millions.toFixed(1)} Million`;
  return `£${millions.toFixed(2)} Million`;
}

const CAREER_RECORD_ROWS = [
  { label: 'Goals per 90', extract: (p: PlayerRecord) => p.fbref.glsPer90, fmt: (v: number) => v.toFixed(2) },
  { label: 'Touches in Box', extract: (p: PlayerRecord) => p.fbref.touchesAttPenPer90, fmt: (v: number) => v.toFixed(1) },
  { label: 'Assists per 90', extract: (p: PlayerRecord) => p.fbref.astPer90, fmt: (v: number) => v.toFixed(2) },
  { label: 'Shot Creation per 90', extract: (p: PlayerRecord) => p.fbref.scaPer90, fmt: (v: number) => v.toFixed(2) },
  { label: 'Pass Completion per 90', extract: (p: PlayerRecord) => p.fbref.passCmpPct, fmt: (v: number) => `${v.toFixed(1)}%` },
];

const RADAR_AXES = [
  { metric: 'Goal Threat', extract: (p: PlayerRecord) => p.fbref.npxgPer90, fmt: (v: number) => v.toFixed(2) },
  { metric: 'Creativity', extract: (p: PlayerRecord) => p.fbref.xagPer90, fmt: (v: number) => v.toFixed(2) },
  { metric: 'SCA', extract: (p: PlayerRecord) => p.fbref.scaPer90, fmt: (v: number) => v.toFixed(2) },
  { metric: 'Prog. Pass', extract: (p: PlayerRecord) => p.fbref.prgPPer90, fmt: (v: number) => v.toFixed(2) },
  { metric: 'Prog. Carry', extract: (p: PlayerRecord) => p.fbref.prgCPer90, fmt: (v: number) => v.toFixed(2) },
  { metric: 'Ball Winning', extract: (p: PlayerRecord) => p.fbref.tklIntPer90, fmt: (v: number) => v.toFixed(2) },
  { metric: 'Aerial %', extract: (p: PlayerRecord) => p.fbref.aerWonPct, fmt: (v: number) => `${v.toFixed(1)}%` },
];

export const PlayerDossierView: React.FC<PlayerDossierViewProps> = ({
  players,
  selectedPlayerId,
  onSelectPlayer,
  onBackToSearch,
  mlOutput,
  onUpdatePlayer,
  isShortlisted,
  onToggleShortlist,
  onAddToCompare,
  fc27Mode,
  onToggleFc27Mode,
}) => {
  const player = useMemo(
    () => players.find((p) => p.id === selectedPlayerId) ?? players[0],
    [players, selectedPlayerId]
  );

  const [activeTab, setActiveTab] = useState<'overview' | 'stats' | 'valuation'>('overview');
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const [quickSearch, setQuickSearch] = useState('');
  const [compareId, setCompareId] = useState<string>('PEER_AVG');
  const [trajectoryMode, setTrajectoryMode] = useState<'12m' | 'career'>('12m');
  const [showContractModal, setShowContractModal] = useState(false);
  const [showFbrefModal, setShowFbrefModal] = useState(false);
  const [editingAsking, setEditingAsking] = useState(false);
  const [askingDraft, setAskingDraft] = useState('');
  const [loadingCareer, setLoadingCareer] = useState(false);

  useEffect(() => {
    if (!showMoreMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [showMoreMenu]);

  useEffect(() => {
    if (!player) return;
    setEditingAsking(false);
  }, [player]);

  const syncedFbrefIdsRef = useRef<Set<string>>(new Set());
  const latestPlayerRef = useRef(player);
  latestPlayerRef.current = player;

  // On-demand live FBRef / Transfermarkt / ESPN sync when inspecting a player profile
  useEffect(() => {
    const espnId = player?.espnId;
    const playerId = player?.id;
    if (!espnId || !playerId || syncedFbrefIdsRef.current.has(espnId)) return;

    syncedFbrefIdsRef.current.add(espnId);
    let cancelled = false;

    fetch(`/api/fbref/player/${encodeURIComponent(espnId)}`, { cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.player) return;
        const cur = latestPlayerRef.current;
        if (!cur || cur.id !== playerId) return;
        const livePatch = data.player as Partial<PlayerRecord>;
        onUpdatePlayer(
          playerId,
          {
            photoUrl: livePatch.photoUrl ?? cur.photoUrl,
            clubLogoUrl: livePatch.clubLogoUrl ?? cur.clubLogoUrl,
            marketValue: livePatch.marketValue ?? cur.marketValue,
            askingPrice: livePatch.askingPrice ?? cur.askingPrice,
            form: livePatch.form ?? cur.form,
            sourceTag: livePatch.sourceTag ?? cur.sourceTag,
            fbref: livePatch.fbref ? { ...cur.fbref, ...livePatch.fbref } : cur.fbref,
            priceHistory: livePatch.priceHistory ?? cur.priceHistory,
            personal: livePatch.personal
              ? { ...cur.personal, ...livePatch.personal }
              : cur.personal,
          },
          false
        );
      })
      .catch(() => {
        // Non-fatal: continue with cached player stats
      });

    return () => {
      cancelled = true;
    };
  }, [onUpdatePlayer, player?.espnId, player?.id]);

  // Automatically fetch full live multi-club career history for ESPN players when inspected
  useEffect(() => {
    if (!player?.espnId || player.careerLoaded) {
      setLoadingCareer(false);
      return;
    }
    const espnId = player.espnId;
    const playerId = player.id;
    let cancelled = false;
    setLoadingCareer(true);
    fetch(`/api/players/${encodeURIComponent(espnId)}/career`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const cur = latestPlayerRef.current;
        const baseAge = cur?.age ?? player.age;
        const baseMv = cur?.marketValue ?? player.marketValue;
        const rawSeasons: CareerSeasonRow[] = Array.isArray(data?.seasons) ? data.seasons : [];
        if (rawSeasons.length > 0) {
          const enriched = rawSeasons.map((s) => {
            const yr = s.year || Number(String(s.season).slice(0, 4)) || 2026;
            const computedAge = Math.max(16, Math.min(44, baseAge - (2026 - yr)));
            const yrDiff = Math.max(0, 2026 - yr);
            const histMv =
              yrDiff === 0
                ? baseMv
                : Number(
                    Math.max(
                      0.15,
                      baseMv * Math.pow(computedAge < 24 ? 0.84 : 1.04, Math.min(yrDiff, 6))
                    ).toFixed(2)
                  );
            return {
              ...s,
              age: computedAge,
              marketValueGBP: s.marketValueGBP > 0 ? s.marketValueGBP : histMv,
            };
          });
          onUpdatePlayer(playerId, { careerHistory: enriched, careerLoaded: true }, false);
        } else {
          onUpdatePlayer(playerId, { careerLoaded: true }, false);
        }
      })
      .catch(() => {
        // Keep current season row cleanly if network hiccups
      })
      .finally(() => {
        if (!cancelled) setLoadingCareer(false);
      });
    return () => {
      cancelled = true;
    };
  }, [onUpdatePlayer, player?.age, player?.careerLoaded, player?.espnId, player?.id, player?.marketValue]);


  const quickMatches = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return [];
    return players
      .filter(
        (p) =>
          p.fullName.toLowerCase().includes(q) ||
          p.club.toLowerCase().includes(q) ||
          p.pos.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [players, quickSearch]);

  const val = useMemo(
    () => (player ? mlOutput.getDetailedValuation(player.id) ?? mlOutput.valuationsById[player.id] : undefined),
    [mlOutput, player]
  );

  const peers = useMemo(
    () => (player ? players.filter((p) => p.posGroup === player.posGroup) : []),
    [players, player]
  );

  const benchmarkOptions = useMemo(() => {
    if (!player) return [];
    return peers
      .filter((p) => p.id !== player.id)
      .sort((a, b) => b.marketValue - a.marketValue)
      .slice(0, 75);
  }, [peers, player]);

  // Aggregated chronological career trajectory (market value + goals + assists per season)
  const careerCurveData = useMemo(() => {
    if (!player) return [];
    const bySeason = new Map<
      string,
      { season: string; marketValue: number; goalContrib: number; mp: number; clubs: Set<string> }
    >();
    for (const row of player.careerHistory) {
      const existing = bySeason.get(row.season);
      if (existing) {
        existing.goalContrib += row.goals + row.assists;
        existing.mp += row.mp;
        existing.marketValue = Math.max(existing.marketValue, row.marketValueGBP);
        existing.clubs.add(row.club);
      } else {
        bySeason.set(row.season, {
          season: row.season,
          marketValue: row.marketValueGBP,
          goalContrib: row.goals + row.assists,
          mp: row.mp,
          clubs: new Set([row.club]),
        });
      }
    }
    return Array.from(bySeason.values())
      .sort((a, b) => a.season.localeCompare(b.season))
      .slice(-10)
      .map((item) => ({
        season: item.season.length > 7 ? item.season.slice(2) : item.season,
        fullSeason: item.season,
        marketValue: Number(item.marketValue.toFixed(2)),
        goalContrib: item.goalContrib,
        mp: item.mp,
        clubLabel: Array.from(item.clubs).slice(0, 2).join(' / '),
      }));
  }, [player]);

  if (!player) return null;

  const peerSet = peers.length >= 3 ? peers : players;
  const comparePlayer = compareId === 'PEER_AVG' ? null : players.find((p) => p.id === compareId) ?? null;

  const percentileRows = CAREER_RECORD_ROWS.map((row) => {
    const raw = row.extract(player);
    const peerVals = peerSet.map((p) => row.extract(p));
    const pct = computePercentileRank(raw, peerVals);
    return {
      ...row,
      formatted: row.fmt(raw),
      percentile: pct,
    };
  });

  const radarData = RADAR_AXES.map((axis) => {
    const raw = axis.extract(player);
    const peerVals = peerSet.map((p) => axis.extract(p));
    const p1 = computePercentileRank(raw, peerVals);
    const compRaw = comparePlayer
      ? axis.extract(comparePlayer)
      : peerVals.reduce((a, b) => a + b, 0) / Math.max(peerVals.length, 1);
    const p2 = computePercentileRank(compRaw, peerVals);
    return {
      metric: axis.metric,
      p1,
      p2,
      r1: axis.fmt(raw),
      r2: axis.fmt(compRaw),
    };
  });

  const careerTotals = player.careerHistory.reduce(
    (acc, s) => ({
      mp: acc.mp + s.mp,
      minutes: acc.minutes + s.minutes,
      goals: acc.goals + s.goals,
      assists: acc.assists + s.assists,
      xg: acc.xg + s.xg,
      xag: acc.xag + s.xag,
    }),
    { mp: 0, minutes: 0, goals: 0, assists: 0, xg: 0, xag: 0 }
  );

  const forecastSeries = val?.fiveYearForecast ?? [];
  const lastForecast = forecastSeries[forecastSeries.length - 1];
  const renewalEquityRetention = lastForecast
    ? Number((lastForecast.holdAndRenew - lastForecast.currentContractDecay).toFixed(1))
    : 0;

  const handleToggleTransferList = () => {
    const next =
      player.status === 'Transfer & Loan Listed'
        ? 'Loan Listed'
        : player.status === 'Transfer Listed'
        ? 'First Team Core'
        : 'Transfer Listed';
    onUpdatePlayer(player.id, { status: next });
  };

  const handleCommitAskingPrice = () => {
    const parsed = Number(askingDraft);
    if (!Number.isNaN(parsed) && parsed > 0) {
      onUpdatePlayer(player.id, { askingPrice: Number(parsed.toFixed(2)) });
    }
    setEditingAsking(false);
  };

  const DOSSIER_TABS = [
    { id: 'overview' as const, label: 'Overview & Frame', icon: UserRound },
    { id: 'stats' as const, label: 'Stats & Career', icon: Activity },
    { id: 'valuation' as const, label: 'Transfer Valuation', icon: TrendingUp },
  ];

  return (
    <div className="space-y-5">
      {/* Compact Contextual Navigation Bar (No Stacked Sticky Chrome) */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToSearch}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#525866] hover:text-[#111317] transition-colors whitespace-nowrap self-start"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Player Directory
        </button>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto justify-between sm:justify-end">
          {/* Inline Scout / FC27 OVR Mode Toggle */}
          <div
            role="group"
            aria-label="Player rating display mode"
            className="inline-flex items-center gap-1 p-1 rounded-[11px] bg-[#f2f3f5] border border-[#e4e7ec] shrink-0"
          >
            <button
              type="button"
              onClick={() => onToggleFc27Mode(false)}
              className={`px-2.5 py-1 rounded-[8px] text-xs font-semibold transition-all whitespace-nowrap ${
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
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] text-xs font-semibold transition-all whitespace-nowrap ${
                fc27Mode
                  ? 'bg-[#111317] text-[#c4f85a] shadow-xs'
                  : 'text-[#525866] hover:text-[#111317]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              FC27 OVR
            </button>
          </div>

          {/* Inline Quick Player Switcher */}
          <div className="relative flex-1 sm:flex-none sm:w-60 shrink-0">
            <Search className="w-3.5 h-3.5 text-[#6b7280] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              placeholder="Switch player..."
              className="w-full pl-9 pr-3.5 py-2 rounded-full bg-white border border-[#e4e7ec] hover:border-[#cbd2dc] text-xs text-[#111317] placeholder:text-[#8a909e] focus:outline-none focus:border-[#111317] transition-colors"
            />
            {quickMatches.length > 0 && (
              <div className="absolute right-0 left-0 mt-1.5 rounded-[14px] bg-white border border-[#dce0e8] shadow-[0_14px_34px_rgba(17,19,23,0.12)] divide-y divide-[#eef0f4] overflow-hidden z-40">
                {quickMatches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onSelectPlayer(m.id);
                      setQuickSearch('');
                    }}
                    className="w-full px-3 py-2 text-left text-xs hover:bg-[#f6f7f9] flex items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-[#111317] truncate">{m.fullName}</span>
                    <span className="text-[11px] font-mono text-[#6b7280] shrink-0">
                      {m.pos} · {fc27Mode ? `OVR ${m.overall}` : formatGBPCompact(m.marketValue)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* PERSISTENT PLAYER HERO CARD (IDENTITY + VALUE + TABS + 3 ACTIONS)     */}
      {/* ===================================================================== */}
      <header className="rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-5 sm:p-6 space-y-5">
        {/* Top Band: Focused Identity (Name, Club, Age) + Market Value */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <PlayerBadge player={player} size="lg" />
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <CountryFlag code={player.nationalityCode} name={player.nationalityName} className="w-6 h-4" />
                <h1 className="text-2xl sm:text-[30px] font-display font-extrabold text-[#111317] tracking-[-0.03em] leading-tight">
                  {player.fullName}
                </h1>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <ClubShield clubId={player.club} logoUrl={player.clubLogoUrl} size={20} />
                <p className="text-[15px] font-medium text-[#374151] truncate">
                  {player.club}
                </p>
              </div>
              <div className="flex items-center flex-wrap gap-2 mt-1.5 text-[13.5px] text-[#6b7280] font-mono tabular-nums">
                <span>
                  Age <strong className="font-semibold text-[#111317]">{player.age}</strong>
                </span>
                <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-[7px] bg-[#f4f5f7] border border-[#e4e7ec] text-[11.5px] font-mono font-bold text-[#111317]">
                  {player.pos}
                </span>
                {fc27Mode ? (
                  <span>
                    OVR <strong className="text-[#4d7c0f]">{player.overall}</strong> · POT{' '}
                    <strong className="text-[#111317]">{Math.max(player.overall, player.potential)}</strong>
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Right: Clean Market Value (+ FC27 OVR Block when toggled) */}
          <div className="flex flex-wrap sm:items-center justify-between lg:justify-end gap-5 pt-4 lg:pt-0 border-t lg:border-t-0 border-[#eceef2] shrink-0">
            {fc27Mode && (
              <div className="rounded-[14px] bg-[#111317] border border-[#232730] px-4 py-2.5 flex items-center gap-4 text-white font-mono tabular-nums">
                <div>
                  <span className="text-[10px] text-[#9ca3af] block">FC27 OVR</span>
                  <span className="text-2xl font-display font-extrabold text-[#c4f85a] leading-none">
                    {player.overall}
                  </span>
                </div>
                <div className="pl-3.5 border-l border-[#232730]">
                  <span className="text-[10px] text-[#9ca3af] block">POT</span>
                  <span className="text-2xl font-display font-extrabold text-white leading-none">
                    {Math.max(player.overall, player.potential)}
                  </span>
                </div>
              </div>
            )}

            <div className="lg:text-right">
              <p className="text-xs font-medium text-[#6b7280]">Market Value</p>
              <p className="text-2xl sm:text-[32px] font-display font-extrabold text-[#111317] mt-0.5 tracking-[-0.025em] tabular-nums">
                {formatMarketValueLong(player.marketValue)}
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Rail: 3 Task Tabs (Left) + 3 Primary Actions & Overflow Menu (Right) */}
        <div className="no-print pt-4 border-t border-[#eceef2] flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Task-Based Workspace Tabs (Progressive Disclosure) */}
          <div
            role="tablist"
            aria-label="Player dossier sections"
            className="inline-flex items-center gap-1 p-1 rounded-[12px] bg-[#f2f3f5] border border-[#e4e7ec] overflow-x-auto no-scrollbar self-start max-w-full"
          >
            {DOSSIER_TABS.map((tab) => {
              const active = activeTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[9px] text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#111317] text-white shadow-xs'
                      : 'text-[#525866] hover:text-[#111317]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#c4f85a]' : 'text-[#8a909e]'}`} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* 3 Focused Primary Actions + Compact More Menu (Hick's Law) */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleShortlist(player.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border text-xs font-semibold transition-colors whitespace-nowrap ${
                isShortlisted
                  ? 'bg-[#f3fbe4] border-[#84cc16]/45 text-[#4d7c0f]'
                  : 'bg-white border-[#e4e7ec] hover:bg-[#f6f7f9] text-[#111317]'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" fill={isShortlisted ? 'currentColor' : 'none'} />
              {isShortlisted ? 'Shortlisted' : 'Shortlist'}
            </button>

            <button
              type="button"
              onClick={() => onAddToCompare(player.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-white border border-[#e4e7ec] hover:bg-[#f6f7f9] text-[#111317] text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <GitCompareArrows className="w-3.5 h-3.5 text-[#4d7c0f]" />
              Compare
            </button>

            <button
              type="button"
              onClick={() => setShowContractModal(true)}
              className="px-4 py-2 rounded-[10px] bg-[#111317] hover:bg-[#232730] text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              Negotiate Contract
            </button>

            {/* Secondary Actions Overflow Menu */}
            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => setShowMoreMenu((v) => !v)}
                aria-label="More player actions"
                aria-expanded={showMoreMenu}
                className="p-2 rounded-[10px] bg-white border border-[#e4e7ec] hover:bg-[#f6f7f9] text-[#525866] hover:text-[#111317] transition-colors"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {showMoreMenu && (
                <div className="absolute right-0 mt-1.5 w-48 rounded-[14px] bg-white border border-[#e4e7ec] shadow-[0_14px_34px_rgba(17,19,23,0.14)] p-1.5 z-40 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowFbrefModal(true);
                    }}
                    className="w-full px-3 py-2 rounded-[9px] text-left font-medium text-[#111317] hover:bg-[#f6f7f9] flex items-center gap-2"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#6b7280]" />
                    Edit Scouting Metrics
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      exportEnglishPyramidExcel([player], mlOutput, 'ALL');
                    }}
                    className="w-full px-3 py-2 rounded-[9px] text-left font-medium text-[#111317] hover:bg-[#f6f7f9] flex items-center gap-2"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#4d7c0f]" />
                    Export Player (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      window.print();
                    }}
                    className="w-full px-3 py-2 rounded-[9px] text-left font-medium text-[#111317] hover:bg-[#f6f7f9] flex items-center gap-2"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#6b7280]" />
                    Print / Save PDF
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ===================================================================== */}
      {/* TAB 1: OVERVIEW & NEKA BIOMETRIC HUMAN FRAME                          */}
      {/* ===================================================================== */}
      <section
        id="section-profile"
        className={`space-y-5 ${activeTab === 'overview' ? 'block' : 'hidden print:block'}`}
      >
        {/* FC27 Rating & 6-Attribute Card Showcase (Visible when FC27 OVR Mode is toggled ON) */}
        {fc27Mode && <FC27DossierPanel player={player} fairValue={val?.ensemblePredicted} />}

        {/* NEKA UI Anatomical Athlete Biometric Human Frame — Focal Hero of Overview */}
        <AthleteHumanFrame player={player} peerSet={peerSet} valuation={val} />

        {/* Personal Details & Contract Standing */}
        <div className="rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-6 sm:p-7">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-6 text-sm">
            <div className="space-y-3">
              <h3 className="text-[14px] font-display font-bold text-[#111317] pb-2 border-b border-[#eceef2]">
                Personal Details
              </h3>
              {[
                ['Date of Birth', player.personal.dob],
                ['Birthplace', player.personal.birthplace],
                ['Nationality', player.nationalityName],
                ['Height / Weight', `${player.personal.heightCm} cm (${player.height}) · ${player.personal.weightKg} kg`],
                ['Preferred Foot', player.preferredFoot === 'R' ? 'Right' : 'Left'],
                ['Squad Role', player.squadRole],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-4 py-0.5 text-[13px]">
                  <span className="text-[#6b7280]">{label}</span>
                  <span className="text-[#111317] font-medium text-right">{value}</span>
                </div>
              ))}
            </div>

            <div className="space-y-3">
              <h3 className="text-[14px] font-display font-bold text-[#111317] pb-2 border-b border-[#eceef2]">
                Contract &amp; Market Standing
              </h3>
              <div className="flex items-center justify-between gap-4 py-0.5 text-[13px]">
                <span className="text-[#6b7280]">Status</span>
                <div className="flex items-center gap-2">
                  <span className="text-[#111317] font-semibold">{player.status}</span>
                  <button
                    type="button"
                    onClick={handleToggleTransferList}
                    className="no-print text-[11px] font-semibold text-[#4d7c0f] hover:underline"
                  >
                    Toggle
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-4 py-0.5 text-[13px]">
                <span className="text-[#6b7280]">Weekly Wage</span>
                <span className="text-[#111317] font-mono tabular-nums font-semibold">
                  {formatWageFull(player.wageWeekly)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 py-0.5 text-[13px]">
                <span className="text-[#6b7280]">Contract Remaining</span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    player.contractMonths <= 12 ? 'text-[#dc2626]' : 'text-[#111317]'
                  }`}
                >
                  {formatContractLong(player.contractMonths)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 py-0.5 text-[13px]">
                <span className="text-[#6b7280]">Asking Price</span>
                {editingAsking ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.5"
                      min="0.2"
                      value={askingDraft}
                      onChange={(e) => setAskingDraft(e.target.value)}
                      className="w-20 rounded bg-white border border-[#dce0e8] px-2 py-0.5 text-xs font-mono text-[#111317] focus:outline-none focus:border-[#111317]"
                    />
                    <button
                      type="button"
                      onClick={handleCommitAskingPrice}
                      className="px-2 py-0.5 rounded bg-[#111317] text-white text-[11px] font-semibold"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-[#111317] font-mono tabular-nums font-semibold">
                      {formatGBPFull(player.askingPrice)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAskingDraft(String(player.askingPrice));
                        setEditingAsking(true);
                      }}
                      className="no-print text-[11px] font-semibold text-[#4d7c0f] hover:underline"
                    >
                      Edit
                    </button>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between gap-4 py-0.5 text-[13px]">
                <span className="text-[#6b7280]">Release Clause</span>
                <span className="text-[#374151] font-mono tabular-nums">
                  {player.releaseClause ? formatGBPFull(player.releaseClause) : 'None'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 py-0.5 text-[13px]">
                <span className="text-[#6b7280]">Tracked Interest</span>
                <div className="flex items-center gap-1.5">
                  {player.interestedClubs.map((c) => (
                    <ClubShield key={c} clubId={c} size={22} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* TAB 2: PERFORMANCE & CAREER STATS                                     */}
      {/* ===================================================================== */}
      <section
        id="section-stats"
        className={`space-y-5 ${activeTab === 'stats' ? 'block' : 'hidden print:block'}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-display font-bold text-[#111317] tracking-tight">
              Stats &amp; Career
            </h2>
            <p className="text-xs text-[#6b7280] mt-0.5">
              Per-90 records, positional percentile radar, and season-by-season log
            </p>
          </div>
          <div className="no-print flex items-center gap-2 text-xs">
            <label className="text-[#6b7280] font-medium">Radar Benchmark:</label>
            <select
              value={compareId}
              onChange={(e) => setCompareId(e.target.value)}
              className="bg-white border border-[#e4e7ec] rounded-[10px] px-3 py-1.5 text-[#111317] font-medium focus:outline-none focus:border-[#4d7c0f]"
            >
              <option value="PEER_AVG">{player.posGroup} Positional Average</option>
              {benchmarkOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.pos} · {p.club})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Career Records (5 Core Metrics) + Position Percentile Graph */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-6 rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h3 className="text-[15px] font-display font-bold text-[#111317]">
                    Career Records
                  </h3>
                  <p className="text-xs text-[#6b7280] mt-0.5">
                    {player.fbref.mp} MP · {player.fbref.nineties.toFixed(1)} full 90s vs. {player.posGroup} peers
                  </p>
                </div>
                <span className="text-[11px] font-mono text-[#6b7280]">Value · Pct</span>
              </div>

              <div className="space-y-5">
                {percentileRows.map((row) => {
                  const barColor =
                    row.percentile >= 75
                      ? 'bg-[#4d7c0f]'
                      : row.percentile >= 45
                      ? 'bg-[#475569]'
                      : 'bg-[#d97706]';
                  return (
                    <div key={row.label} className="space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[13.5px] font-medium text-[#111317]">{row.label}</span>
                        <div className="flex items-center gap-3 font-mono tabular-nums">
                          <span className="text-[14px] font-bold text-[#111317]">{row.formatted}</span>
                          <span className="text-xs font-semibold text-[#6b7280] w-9 text-right">
                            {row.percentile}th
                          </span>
                        </div>
                      </div>
                      <div className="h-2 rounded-full bg-[#eef1f5] overflow-hidden">
                        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${row.percentile}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-5 mt-6 border-t border-[#eef1f5] grid grid-cols-4 gap-2 text-center font-mono tabular-nums">
              <div>
                <p className="text-[11px] text-[#6b7280] font-sans">Career Apps</p>
                <p className="text-sm font-bold text-[#111317] mt-0.5">{careerTotals.mp}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#6b7280] font-sans">Goals</p>
                <p className="text-sm font-bold text-[#4d7c0f] mt-0.5">{careerTotals.goals}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#6b7280] font-sans">Assists</p>
                <p className="text-sm font-bold text-[#1d4ed8] mt-0.5">{careerTotals.assists}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#6b7280] font-sans">xG + xAG</p>
                <p className="text-sm font-bold text-[#334155] mt-0.5">
                  {(careerTotals.xg + careerTotals.xag).toFixed(1)}
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-6 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-[15px] font-display font-bold text-[#111317]">
                    Position Percentile Graph
                  </h3>
                  <p className="text-xs text-[#6b7280] mt-0.5">Hover axes for raw per-90 &amp; percentile</p>
                </div>
                <ChartInlineLegend
                  items={[
                    { label: player.lastName, color: '#4d7c0f' },
                    {
                      label: comparePlayer ? comparePlayer.lastName : `${player.posGroup} Avg`,
                      color: '#64748b',
                      dashed: true,
                    },
                  ]}
                />
              </div>

              <div className="h-[320px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart cx="50%" cy="50%" outerRadius="74%" data={radarData}>
                    <PolarGrid stroke="#e2e8f0" gridType="polygon" />
                    <PolarAngleAxis dataKey="metric" tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }} />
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
                        const d = payload[0].payload;
                        return (
                          <InstitutionalTooltip
                            title={d.metric}
                            subtitle="Percentile Rank (Per-90 Raw)"
                            rows={[
                              {
                                label: player.fullName,
                                value: `${d.p1}th (${d.r1})`,
                                color: '#4d7c0f',
                                emphasis: true,
                              },
                              {
                                label: comparePlayer ? comparePlayer.fullName : `${player.posGroup} Peer Avg`,
                                value: `${d.p2}th (${d.r2})`,
                                color: '#64748b',
                              },
                            ]}
                          />
                        );
                      }}
                    />
                    <Radar
                      name={player.lastName}
                      dataKey="p1"
                      stroke="#4d7c0f"
                      fill="#4d7c0f"
                      fillOpacity={0.22}
                      strokeWidth={2.2}
                    />
                    <Radar
                      name={comparePlayer ? comparePlayer.lastName : `${player.posGroup} Avg`}
                      dataKey="p2"
                      stroke="#64748b"
                      fill="#94a3b8"
                      fillOpacity={0.12}
                      strokeWidth={1.6}
                      strokeDasharray="4 3"
                    />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>

        {/* Season by Season Stats Table (10 Core Columns) */}
        <div className="rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#eceef2] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <h3 className="text-[15px] font-display font-bold text-[#111317]">
                Season by Season Stats
              </h3>
              <span className="text-xs text-[#6b7280]">
                ({player.careerHistory.length} {player.careerHistory.length === 1 ? 'Season' : 'Seasons'})
              </span>
              {loadingCareer && (
                <span className="inline-flex items-center gap-1.5 text-xs text-[#4d7c0f] font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Loading full career...
                </span>
              )}
            </div>
            <span className="text-xs font-mono tabular-nums text-[#6b7280]">
              {careerTotals.minutes.toLocaleString()} career mins
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] whitespace-nowrap">
              <thead className="bg-[#fafbfc] border-b border-[#eceef2] text-[#525866]">
                <tr>
                  <th className="text-left py-3 px-5 font-semibold">Season</th>
                  <th className="text-left py-3 px-4 font-semibold">Club</th>
                  <th className="text-left py-3 px-4 font-semibold">Competition</th>
                  <th className="text-right py-3 px-3 font-semibold">MP</th>
                  <th className="text-right py-3 px-3 font-semibold">Starts</th>
                  <th className="text-right py-3 px-4 font-semibold">Minutes Played</th>
                  <th className="text-right py-3 px-3 font-semibold">Goals</th>
                  <th className="text-right py-3 px-3 font-semibold">Assists</th>
                  <th className="text-right py-3 px-3 font-semibold">xG</th>
                  <th className="text-right py-3 px-5 font-semibold">xAG</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef0f4] font-mono tabular-nums">
                {player.careerHistory.map((row, idx) => (
                  <tr key={`${row.season}-${row.club}-${row.competition}-${idx}`} className="hover:bg-[#f8f9fb]">
                    <td className="py-3 px-5 font-semibold text-[#111317]">{row.season}</td>
                    <td className="py-3 px-4 font-sans font-medium text-[#111317]">{row.club}</td>
                    <td className="py-3 px-4 font-sans text-[#6b7280]">{row.competition}</td>
                    <td className="py-3 px-3 text-right text-[#374151]">{row.mp}</td>
                    <td className="py-3 px-3 text-right text-[#374151]">{row.starts}</td>
                    <td className="py-3 px-4 text-right text-[#374151]">{row.minutes.toLocaleString()}</td>
                    <td className="py-3 px-3 text-right text-[#111317] font-bold">{row.goals}</td>
                    <td className="py-3 px-3 text-right text-[#111317] font-semibold">{row.assists}</td>
                    <td className="py-3 px-3 text-right text-[#475569]">{row.xg.toFixed(1)}</td>
                    <td className="py-3 px-5 text-right text-[#475569]">{row.xag.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* TAB 3: TRANSFER VALUATION & 5-YEAR CONTRACT FORECAST                  */}
      {/* ===================================================================== */}
      <section
        id="section-valuation"
        className={`space-y-5 ${activeTab === 'valuation' ? 'block' : 'hidden print:block'}`}
      >
        {/* 3-Card Synetica Valuation KPI Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-6">
            <p className="text-xs font-medium text-[#6b7280]">Market Value</p>
            <p className="text-2xl sm:text-[28px] font-display font-extrabold text-[#111317] mt-2 tracking-tight tabular-nums">
              {formatMarketValueLong(player.marketValue)}
            </p>
            <p
              className={`text-xs font-mono tabular-nums font-medium mt-2 ${
                (val?.valueChange12mPct ?? 0) >= 0 ? 'text-[#4d7c0f]' : 'text-[#dc2626]'
              }`}
            >
              {(val?.valueChange12mPct ?? 0) >= 0 ? '+' : ''}
              {(val?.valueChange12mPct ?? 0).toFixed(1)}% over last 12 months
            </p>
          </div>

          <div className="rounded-[20px] bg-[#111317] border border-[#232730] shadow-[0_10px_28px_rgba(17,19,23,0.14)] p-6 text-white">
            <p className="text-xs font-medium text-[#9ca3af]">Est. Value</p>
            <p className="text-2xl sm:text-[28px] font-display font-extrabold text-[#c4f85a] mt-2 tracking-tight tabular-nums">
              {val ? formatMarketValueLong(val.ensemblePredicted) : '—'}
            </p>
            <p className="text-xs font-mono tabular-nums text-[#9ca3af] mt-2">
              95% CI: {val ? `${formatGBPCompact(val.confidenceLow)} – ${formatGBPCompact(val.confidenceHigh)}` : '—'}
            </p>
          </div>

          <div className="rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-6">
            <p className="text-xs font-medium text-[#6b7280]">Contract &amp; Asking Terms</p>
            <div className="mt-3 space-y-2 text-[13px] font-mono tabular-nums">
              <div className="flex justify-between gap-2">
                <span className="text-[#6b7280] font-sans">Asking Price</span>
                <span className="text-[#111317] font-semibold">{formatGBPCompact(player.askingPrice)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#6b7280] font-sans">Weekly Wage</span>
                <span className="text-[#111317] font-semibold">{formatWageFull(player.wageWeekly)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#6b7280] font-sans">Contract Left</span>
                <span className="text-[#111317] font-semibold">{formatContractLong(player.contractMonths)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* 12-Month Market-Value Trajectory */}
        <div className="rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
            <div>
              <h3 className="text-[15px] font-display font-bold text-[#111317]">
                {trajectoryMode === '12m'
                  ? '12-Month Market-Value Trajectory'
                  : 'Career Market-Value Trajectory'}
              </h3>
              <p className="text-xs text-[#6b7280] mt-0.5">
                {trajectoryMode === '12m'
                  ? 'Observed monthly market price vs. estimated fair value'
                  : 'Season-by-season market curve overlaid with G+A output'}
              </p>
            </div>

            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#e9edf2] border border-[#dce2ea]">
              <button
                type="button"
                onClick={() => setTrajectoryMode('12m')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all whitespace-nowrap ${
                  trajectoryMode === '12m' ? 'bg-white text-[#111317] shadow-xs' : 'text-[#525866]'
                }`}
              >
                12-Month
              </button>
              <button
                type="button"
                onClick={() => setTrajectoryMode('career')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all whitespace-nowrap ${
                  trajectoryMode === 'career' ? 'bg-white text-[#111317] shadow-xs' : 'text-[#525866]'
                }`}
              >
                Career Curve
              </button>
            </div>
          </div>

          <div className="mb-4">
            {trajectoryMode === '12m' ? (
              <ChartInlineLegend
                items={[
                  { label: 'Market Price (£M)', color: '#4d7c0f' },
                  { label: 'Est. Value (£M)', color: '#1d4ed8', dashed: true },
                ]}
              />
            ) : (
              <ChartInlineLegend
                items={[
                  { label: 'Season Market Value (£M)', color: '#4d7c0f' },
                  { label: 'Goals + Assists', color: '#cbd5e1' },
                ]}
              />
            )}
          </div>

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {trajectoryMode === '12m' ? (
                <AreaChart data={player.priceHistory} margin={{ top: 10, right: 16, left: -4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dossierPriceGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4d7c0f" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#4d7c0f" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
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
                    domain={['auto', 'auto']}
                    axisLine={false}
                    tickLine={false}
                    width={56}
                  />
                  <ReferenceLine
                    y={player.marketValue}
                    stroke="#cbd5e1"
                    strokeDasharray="3 3"
                  />
                  <Tooltip
                    cursor={{ stroke: '#94a3b8', strokeDasharray: '3 3' }}
                    content={({ active, payload, label }) => {
                      if (!active || !payload || !payload[0]) return null;
                      const d = payload[0].payload;
                      const gap = d.mlPredicted - d.marketValue;
                      return (
                        <InstitutionalTooltip
                          title={`${player.lastName} · ${label}`}
                          rows={[
                            { label: 'Market Price', value: `£${d.marketValue.toFixed(2)}M`, color: '#4d7c0f', emphasis: true },
                            { label: 'Est. Value', value: `£${d.mlPredicted.toFixed(2)}M`, color: '#1d4ed8' },
                            {
                              label: 'Valuation Gap',
                              value: `${gap >= 0 ? '+' : ''}£${gap.toFixed(2)}M`,
                              tone: gap >= 0 ? 'positive' : 'negative',
                              emphasis: true,
                            },
                          ]}
                        />
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="marketValue"
                    stroke="#4d7c0f"
                    strokeWidth={2.4}
                    fill="url(#dossierPriceGrad)"
                    activeDot={{ r: 5, fill: '#4d7c0f', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="mlPredicted"
                    stroke="#1d4ed8"
                    strokeDasharray="5 4"
                    strokeWidth={1.8}
                    fill="none"
                    activeDot={{ r: 4, fill: '#1d4ed8', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </AreaChart>
              ) : (
                <ComposedChart data={careerCurveData} margin={{ top: 10, right: 12, left: -4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
                  <XAxis
                    dataKey="season"
                    tick={CHART_AXIS_TICK}
                    axisLine={{ stroke: CHART_AXIS_STROKE }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="val"
                    tick={CHART_AXIS_TICK}
                    tickFormatter={(v) => `£${v}M`}
                    axisLine={false}
                    tickLine={false}
                    width={56}
                  />
                  <YAxis
                    yAxisId="ga"
                    orientation="right"
                    allowDecimals={false}
                    tick={CHART_AXIS_TICK}
                    axisLine={false}
                    tickLine={false}
                    width={32}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload[0]) return null;
                      const d = payload[0].payload;
                      return (
                        <InstitutionalTooltip
                          title={`Season ${d.fullSeason}`}
                          subtitle={d.clubLabel}
                          rows={[
                            { label: 'Est. Season Value', value: `£${d.marketValue.toFixed(2)}M`, color: '#4d7c0f', emphasis: true },
                            { label: 'Goals + Assists', value: `${d.goalContrib}`, color: '#64748b' },
                            { label: 'Appearances', value: `${d.mp} MP` },
                          ]}
                        />
                      );
                    }}
                  />
                  <Bar
                    yAxisId="ga"
                    dataKey="goalContrib"
                    fill="#dbe3ec"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Line
                    yAxisId="val"
                    type="monotone"
                    dataKey="marketValue"
                    stroke="#4d7c0f"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#4d7c0f', stroke: '#ffffff', strokeWidth: 1.5 }}
                    activeDot={{ r: 5, fill: '#4d7c0f', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* 5-Season Valuation Forecast */}
        <div className="rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
            <div>
              <h3 className="text-[15px] font-display font-bold text-[#111317]">
                5-Season Valuation
              </h3>
              <p className="text-xs text-[#6b7280] mt-0.5">
                Renewal retention path vs. current contract run-down and breakout corridor
              </p>
            </div>
            {lastForecast && (
              <div className="text-right font-mono tabular-nums">
                <span className="text-[11px] font-sans text-[#6b7280] block">5-Yr Renewal Equity Edge</span>
                <span className="text-sm font-bold text-[#4d7c0f]">
                  +{formatGBPCompact(Math.max(0, renewalEquityRetention))} preserved
                </span>
              </div>
            )}
          </div>

          <div className="mb-4">
            <ChartInlineLegend
              items={[
                { label: 'Breakout (+18%)', color: '#15803d', dashed: true },
                { label: 'Renew (4-Yr Deal)', color: '#4d7c0f' },
                { label: 'Contract Decay', color: '#b91c1c' },
              ]}
            />
          </div>

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={forecastSeries} margin={{ top: 10, right: 16, left: -2, bottom: 4 }}>
                <defs>
                  <linearGradient id="forecastCorridorGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#15803d" stopOpacity={0.14} />
                    <stop offset="95%" stopColor="#15803d" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
                <XAxis
                  dataKey="season"
                  tick={CHART_AXIS_TICK}
                  axisLine={{ stroke: CHART_AXIS_STROKE }}
                  tickLine={false}
                />
                <YAxis
                  tick={CHART_AXIS_TICK}
                  tickFormatter={(v) => `£${v}M`}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  cursor={{ stroke: '#94a3b8', strokeDasharray: '3 3' }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload || !payload[0]) return null;
                    const d = payload[0].payload;
                    return (
                      <InstitutionalTooltip
                        title={`Forecast · ${label}`}
                        subtitle={`Projected Age ${d.age}`}
                        rows={[
                          { label: 'Breakout (+18%)', value: `£${d.optimisticBreakout.toFixed(1)}M`, color: '#15803d' },
                          { label: 'Renew (4-Yr Deal)', value: `£${d.holdAndRenew.toFixed(1)}M`, color: '#4d7c0f', emphasis: true },
                          { label: 'Current Decay', value: `£${d.currentContractDecay.toFixed(1)}M`, color: '#b91c1c' },
                        ]}
                        footnote={`Renewal preserves £${(d.holdAndRenew - d.currentContractDecay).toFixed(1)}M in asset equity`}
                      />
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="optimisticBreakout"
                  stroke="#15803d"
                  strokeDasharray="4 3"
                  strokeWidth={1.6}
                  fill="url(#forecastCorridorGrad)"
                  activeDot={{ r: 4, fill: '#15803d', stroke: '#ffffff', strokeWidth: 2 }}
                />
                <Line
                  type="monotone"
                  dataKey="holdAndRenew"
                  stroke="#4d7c0f"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#4d7c0f', stroke: '#ffffff', strokeWidth: 1.5 }}
                  activeDot={{ r: 5, fill: '#4d7c0f', stroke: '#ffffff', strokeWidth: 2 }}
                />
                <Line
                  type="monotone"
                  dataKey="currentContractDecay"
                  stroke="#b91c1c"
                  strokeWidth={2.1}
                  dot={{ r: 3.5, fill: '#b91c1c', stroke: '#ffffff', strokeWidth: 1.5 }}
                  activeDot={{ r: 5, fill: '#b91c1c', stroke: '#ffffff', strokeWidth: 2 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {showContractModal && (
        <ContractNegotiationModal
          player={player}
          mlOutput={mlOutput}
          onClose={() => setShowContractModal(false)}
          onApply={(updates) => onUpdatePlayer(player.id, updates)}
        />
      )}

      {showFbrefModal && (
        <FBRefEditModal
          player={player}
          onClose={() => setShowFbrefModal(false)}
          onApply={(updates) => onUpdatePlayer(player.id, updates)}
        />
      )}
    </div>
  );
};
