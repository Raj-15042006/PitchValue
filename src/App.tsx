/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bookmark,
  ChevronRight,
  Command,
  FileSpreadsheet,
  GitCompareArrows,
  Loader2,
  Menu,
  Search,
  Shield,
  UserRound,
  X,
} from 'lucide-react';
import { INITIAL_FBREF_PLAYERS } from './data/fbrefPlayers';
import { trainValuationModels } from './ml/valuationEngine';
import { normalizeSpecificPosition, PlayerRecord, positionToGroup } from './types/player';
import { exportEnglishPyramidExcel } from './utils/excelExport';
import { PlayerSearchView } from './components/PlayerSearchView';
import type { ShortlistEntry } from './components/ShortlistDrawer';

const PlayerDossierView = lazy(() =>
  import('./components/PlayerDossierView').then((m) => ({ default: m.PlayerDossierView }))
);
const PlayerCompareView = lazy(() =>
  import('./components/PlayerCompareView').then((m) => ({ default: m.PlayerCompareView }))
);
const EDAMarketView = lazy(() =>
  import('./components/EDAMarketView').then((m) => ({ default: m.EDAMarketView }))
);
const ShortlistDrawer = lazy(() =>
  import('./components/ShortlistDrawer').then((m) => ({ default: m.ShortlistDrawer }))
);
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);

const OVERRIDES_KEY = 'pitchvalue_user_overrides_v3';
const SHORTLIST_KEY = 'pitchvalue_shortlist_v1';
const FC27_MODE_KEY = 'pitchvalue_fc27_mode_v1';

type AppView = 'search' | 'dossier' | 'compare' | 'eda';

const NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  shortLabel: string;
  icon: typeof Search;
}> = [
  { id: 'search', label: 'Player Search', shortLabel: 'Search', icon: Search },
  { id: 'dossier', label: 'Player Profile', shortLabel: 'Profile', icon: UserRound },
  { id: 'compare', label: 'Compare', shortLabel: 'Compare', icon: GitCompareArrows },
  { id: 'eda', label: 'Market Analytics', shortLabel: 'Analytics', icon: BarChart3 },
];

export interface DatasetMeta {
  isLive: boolean;
  clubCount: number;
  fetchedAt: number | null;
  tierCounts: Record<string, number>;
}

function ViewLoadingFallback() {
  return (
    <div className="rounded-[20px] bg-white border border-[#e4e7ec] py-16 px-6 flex items-center justify-center gap-2.5 text-xs text-[#6b7280] font-medium">
      <Loader2 className="w-4 h-4 animate-spin text-[#4d7c0f]" />
      Loading workspace module...
    </div>
  );
}

function loadOverrides(): Record<string, Partial<PlayerRecord>> {
  try {
    const raw = window.localStorage.getItem(OVERRIDES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed as Record<string, Partial<PlayerRecord>>;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function loadShortlist(): ShortlistEntry[] {
  try {
    const raw = window.localStorage.getItem(SHORTLIST_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as ShortlistEntry[];
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

function sanitizePlayerPositions(player: PlayerRecord): PlayerRecord {
  const pos = normalizeSpecificPosition(player.pos);
  const secondaryPos = player.secondaryPos
    ? normalizeSpecificPosition(player.secondaryPos)
    : undefined;
  return {
    ...player,
    pos,
    secondaryPos: secondaryPos && secondaryPos !== pos ? secondaryPos : undefined,
    posGroup: positionToGroup(pos),
  };
}

function applySavedOverrides(
  base: PlayerRecord[],
  overrides: Record<string, Partial<PlayerRecord>>
): PlayerRecord[] {
  return base.map((p) =>
    sanitizePlayerPositions(overrides[p.id] ? { ...p, ...overrides[p.id] } : p)
  );
}

export default function App() {
  const [players, setPlayers] = useState<PlayerRecord[]>(() =>
    applySavedOverrides(INITIAL_FBREF_PLAYERS, loadOverrides())
  );
  const [activeView, setActiveView] = useState<AppView>('search');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('m-rashford');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [shortlist, setShortlist] = useState<ShortlistEntry[]>(() => loadShortlist());
  const [showShortlist, setShowShortlist] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [showCommand, setShowCommand] = useState<boolean>(false);
  const [fc27Mode, setFc27Mode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(FC27_MODE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [isLoadingLive, setIsLoadingLive] = useState<boolean>(true);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [datasetMeta, setDatasetMeta] = useState<DatasetMeta>({
    isLive: false,
    clubCount: 0,
    fetchedAt: null,
    tierCounts: {},
  });

  const shortlistIdSet = useMemo(() => new Set(shortlist.map((s) => s.playerId)), [shortlist]);

  // Global Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommand((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleToggleFc27Mode = useCallback((next?: boolean) => {
    setFc27Mode((prev) => {
      const resolved = typeof next === 'boolean' ? next : !prev;
      try {
        window.localStorage.setItem(FC27_MODE_KEY, resolved ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return resolved;
    });
  }, []);

  const persistShortlist = useCallback((next: ShortlistEntry[]) => {
    setShortlist(next);
    try {
      window.localStorage.setItem(SHORTLIST_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const handleToggleShortlist = useCallback((playerId: string) => {
    setShortlist((prev) => {
      const exists = prev.some((e) => e.playerId === playerId);
      const next = exists
        ? prev.filter((e) => e.playerId !== playerId)
        : [{ playerId, priority: 'Primary Target' as const, note: '', addedAt: Date.now() }, ...prev];
      try {
        window.localStorage.setItem(SHORTLIST_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const handleUpdateShortlistEntry = useCallback((playerId: string, patch: Partial<ShortlistEntry>) => {
    setShortlist((prev) => {
      const next = prev.map((e) => (e.playerId === playerId ? { ...e, ...patch } : e));
      try {
        window.localStorage.setItem(SHORTLIST_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const handleToggleCompare = useCallback((playerId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(playerId)) {
        return prev.filter((id) => id !== playerId);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), playerId];
      }
      return [...prev, playerId];
    });
  }, []);

  const handleAddAndOpenCompare = useCallback((playerId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(playerId)) return prev;
      if (prev.length >= 3) return [playerId, prev[0], prev[1]];
      return [playerId, ...prev];
    });
    setActiveView('compare');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const pendingLivePatchesRef = useRef<Map<string, Partial<PlayerRecord>>>(new Map());
  const selectedIdRef = useRef<string>(selectedPlayerId);
  const compareIdsRef = useRef<string[]>(compareIds);
  useEffect(() => {
    selectedIdRef.current = selectedPlayerId;
  }, [selectedPlayerId]);
  useEffect(() => {
    compareIdsRef.current = compareIds;
  }, [compareIds]);

  const fetchLiveDataset = useCallback(async (forceRefresh = false, silent = false) => {
    if (!silent) {
      setIsLoadingLive(true);
      setLiveError(null);
    }
    try {
      const res = await fetch(
        forceRefresh ? '/api/players?v=9&refresh=true' : '/api/players?v=9',
        { cache: 'no-cache' }
      );
      if (res.status === 429) {
        if (silent) return;
        const retrySec = res.headers.get('Retry-After');
        throw new Error(
          retrySec
            ? `Rate limit active. Please wait ${retrySec}s before refreshing again.`
            : 'Rate limit active. Please wait briefly before refreshing again.'
        );
      }
      if (!res.ok) throw new Error(`Live dataset endpoint returned HTTP ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data.players) || data.players.length === 0) {
        throw new Error('Live dataset returned empty player list');
      }
      const overrides = loadOverrides();
      const hydrated = applySavedOverrides(data.players as PlayerRecord[], overrides);

      // Non-blocking transition keeps mobile & desktop UI responsive during large roster hydration
      startTransition(() => {
        pendingLivePatchesRef.current.clear();
        setPlayers(hydrated);
        setDatasetMeta({
          isLive: true,
          clubCount: Number(data.clubCount || 244),
          fetchedAt: Number(data.fetchedAt || Date.now()),
          tierCounts: data.tierCounts || {},
        });
        setSelectedPlayerId((prev) => (hydrated.some((p) => p.id === prev) ? prev : hydrated[0].id));
        setCompareIds((prev) => {
          const valid = prev.filter((id) => hydrated.some((p) => p.id === id));
          if (valid.length >= 2) return valid;
          const topTwo = [...hydrated]
            .sort((a, b) => b.marketValue - a.marketValue)
            .slice(0, 2)
            .map((p) => p.id);
          return valid.length === 1
            ? [valid[0], topTwo.find((id) => id !== valid[0]) ?? topTwo[0]]
            : topTwo;
        });
      });
    } catch (err) {
      if (!silent) {
        setLiveError(err instanceof Error ? err.message : 'Unable to reach live league API');
      }
    } finally {
      if (!silent) {
        setIsLoadingLive(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchLiveDataset(false, false);
  }, [fetchLiveDataset]);

  // Real-time SSE live update stream + silent periodic fallback sync
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;

    const flushPendingPatches = () => {
      if (pendingLivePatchesRef.current.size === 0) return;
      const snapshot = new Map(pendingLivePatchesRef.current);
      pendingLivePatchesRef.current.clear();
      const overrides = loadOverrides();

      startTransition(() => {
        setPlayers((prev) =>
          prev.map((p) => {
            const patch = snapshot.get(p.id);
            if (!patch) return p;
            const merged: PlayerRecord = {
              ...p,
              ...patch,
              personal: patch.personal ? { ...p.personal, ...patch.personal } : p.personal,
              fbref: patch.fbref ? { ...p.fbref, ...patch.fbref } : p.fbref,
            };
            return sanitizePlayerPositions(overrides[p.id] ? { ...merged, ...overrides[p.id] } : merged);
          })
        );
      });
    };

    const source = new EventSource('/api/stream');

    source.addEventListener('player-updated', (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data);
        const patch = parsed?.player as Partial<PlayerRecord> | undefined;
        if (!patch?.id) return;

        pendingLivePatchesRef.current.set(patch.id, patch);

        // Apply immediately when the user is actively inspecting or comparing this player
        const isWatched =
          patch.id === selectedIdRef.current || compareIdsRef.current.includes(patch.id);
        if (isWatched) {
          flushPendingPatches();
        }
      } catch {
        // Ignore malformed SSE event payload
      }
    });

    source.addEventListener('dataset-updated', () => {
      fetchLiveDataset(false, true);
    });

    const batchFlushInterval = window.setInterval(flushPendingPatches, 90_000);
    const fallbackPollInterval = window.setInterval(() => {
      fetchLiveDataset(false, true);
    }, 5 * 60_000);

    return () => {
      source.close();
      window.clearInterval(batchFlushInterval);
      window.clearInterval(fallbackPollInterval);
    };
  }, [fetchLiveDataset]);

  useEffect(() => {
    if (players.length > 0 && !players.some((p) => p.id === selectedPlayerId)) {
      setSelectedPlayerId(players[0].id);
    }
    if (players.length >= 2 && compareIds.length === 0) {
      const topTwo = [...players]
        .sort((a, b) => b.marketValue - a.marketValue)
        .slice(0, 2)
        .map((p) => p.id);
      setCompareIds(topTwo);
    }
  }, [players, selectedPlayerId, compareIds.length]);

  const mlOutput = useMemo(() => trainValuationModels(players), [players]);

  const handleOpenPlayer = useCallback((id: string) => {
    setSelectedPlayerId(id);
    setActiveView('dossier');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleUpdatePlayer = useCallback(
    (id: string, updates: Partial<PlayerRecord>, persistOverride = true) => {
      setPlayers((prev) => prev.map((p) => (p.id === id ? { ...p, ...updates } : p)));
      if (persistOverride) {
        try {
          const current = loadOverrides();
          const { careerHistory: _ch, careerLoaded: _cl, ...lightUpdates } = updates;
          if (Object.keys(lightUpdates).length > 0) {
            current[id] = { ...(current[id] || {}), ...lightUpdates };
            window.localStorage.setItem(OVERRIDES_KEY, JSON.stringify(current));
          }
        } catch {
          // Ignore storage quota errors
        }
      }
    },
    []
  );

  const handleGlobalExcelDownload = useCallback(() => {
    if (datasetMeta.isLive) {
      const link = document.createElement('a');
      link.href = '/api/export/excel?tier=ALL';
      link.download = 'PitchValue_All_Leagues.xlsx';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      exportEnglishPyramidExcel(players, mlOutput, 'ALL');
    }
  }, [datasetMeta.isLive, mlOutput, players]);

  const activePlayerSummary = useMemo(() => {
    const found = players.find((p) => p.id === selectedPlayerId);
    return found ? { name: found.fullName, club: found.club, pos: found.pos } : null;
  }, [players, selectedPlayerId]);
  const activePlayerName = activePlayerSummary?.name ?? null;

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeView)?.label ?? 'Workspace';

  const navigateTo = useCallback((view: AppView) => {
    setActiveView(view);
    setMobileNavOpen(false);
  }, []);

  const SidebarBody = (
    <div className="flex flex-col h-full justify-between p-4">
      <div className="space-y-6">
        {/* Brand Lockup */}
        <div className="flex items-center justify-between px-2 pt-1">
          <button
            type="button"
            onClick={() => navigateTo('search')}
            className="inline-flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111317] rounded-lg whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-[9px] bg-[#111317] flex items-center justify-center shrink-0">
              <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" aria-hidden="true">
                <rect x="3" y="10" width="3.5" height="7" rx="1" fill="#ffffff" />
                <rect x="8.25" y="6" width="3.5" height="11" rx="1" fill="#c4f85a" />
                <rect x="13.5" y="3" width="3.5" height="14" rx="1" fill="#ffffff" />
              </svg>
            </span>
            <span className="text-[17px] font-display font-extrabold tracking-[-0.03em] text-[#111317]">
              PitchValue
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-lg text-[#6b7280] hover:text-[#111317] hover:bg-[#f2f3f5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Primary Workspace Navigation */}
        <nav aria-label="Primary navigation" className="space-y-1">
          <p className="px-3 pb-1.5 text-[11px] font-medium text-[#8a909e]">Workspace</p>
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            const Icon = item.icon;
            return (
              <div key={item.id}>
                <button
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-[12px] text-[13px] transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#111317] text-white font-semibold'
                      : 'text-[#525866] hover:bg-[#f2f3f5] hover:text-[#111317] font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[#c4f85a]' : 'text-[#8a909e]'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'compare' && compareIds.length > 0 && (
                    <span
                      className={`font-mono tabular-nums text-[11px] ${
                        isActive ? 'text-[#c4f85a]' : 'text-[#8a909e]'
                      }`}
                    >
                      {compareIds.length}
                    </span>
                  )}
                </button>
                {item.id === 'dossier' && activePlayerSummary && (
                  <button
                    type="button"
                    onClick={() => navigateTo('dossier')}
                    className="w-full text-left pl-9 pr-3 py-1 text-[11px] text-[#6b7280] hover:text-[#111317] truncate transition-colors"
                    title={`Active player: ${activePlayerSummary.name} (${activePlayerSummary.club})`}
                  >
                    {activePlayerSummary.name} · <span className="font-mono">{activePlayerSummary.pos}</span>
                  </button>
                )}
              </div>
            );
          })}
        </nav>

        {/* Quiet Workspace Utilities */}
        <div className="space-y-1 pt-3 border-t border-[#eceef2]">
          {/* FC27 OVR Rating View Toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={fc27Mode}
            onClick={() => handleToggleFc27Mode()}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-[12px] text-[13px] transition-colors whitespace-nowrap ${
              fc27Mode
                ? 'bg-[#111317] text-white font-semibold'
                : 'text-[#525866] hover:bg-[#f2f3f5] hover:text-[#111317] font-medium'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <Shield className={`w-4 h-4 ${fc27Mode ? 'text-[#c4f85a]' : 'text-[#8a909e]'}`} />
              <span>FC27 OVR View</span>
            </span>
            <span
              className={`inline-flex items-center w-8 h-4.5 rounded-full p-0.5 transition-colors ${
                fc27Mode ? 'bg-[#c4f85a] justify-end' : 'bg-[#d1d5db] justify-start'
              }`}
              aria-hidden="true"
            >
              <span className="w-3.5 h-3.5 rounded-full bg-[#111317] shadow-xs" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              setShowShortlist(true);
            }}
            className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-[12px] text-[13px] font-medium text-[#525866] hover:bg-[#f2f3f5] hover:text-[#111317] transition-colors whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-2.5">
              <Bookmark
                className="w-4 h-4 text-[#4d7c0f]"
                fill={shortlist.length > 0 ? '#4d7c0f' : 'none'}
              />
              Shortlist
            </span>
            <span className="font-mono tabular-nums text-[11px] font-semibold text-[#111317]">
              {shortlist.length}
            </span>
          </button>

        </div>
      </div>

      {isLoadingLive ? (
        <div className="px-3 pt-3 border-t border-[#eceef2] text-[11px] text-[#8a909e] font-mono tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <Loader2 className="w-3 h-3 animate-spin text-[#4d7c0f]" />
            Syncing...
          </span>
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f2f3f5] text-[#111317] flex">
      {/* Desktop Left Sidebar (236px fixed rail) */}
      <aside className="no-print hidden lg:flex lg:flex-col w-[236px] shrink-0 bg-white border-r border-[#e4e7ec] sticky top-0 h-screen">
        {SidebarBody}
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileNavOpen && (
        <div
          className="no-print fixed inset-0 z-50 lg:hidden flex bg-[#111317]/45 backdrop-blur-[2px]"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            className="w-[264px] max-w-[82vw] h-full bg-white border-r border-[#e4e7ec] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {SidebarBody}
          </aside>
        </div>
      )}

      {/* Main Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Clean Contextual Breadcrumb Top Header */}
        <header className="no-print sticky top-0 z-30 h-14 sm:h-16 bg-white/92 backdrop-blur-md border-b border-[#e4e7ec] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-1 rounded-[10px] text-[#525866] hover:text-[#111317] hover:bg-[#f2f3f5]"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-[13px] min-w-0">
              <button
                type="button"
                onClick={() => setActiveView('search')}
                className="text-[#8a909e] hover:text-[#111317] font-medium whitespace-nowrap shrink-0 transition-colors"
              >
                PitchValue
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-[#c7cdd8] shrink-0" />
              <span
                className={`whitespace-nowrap truncate ${
                  activeView === 'dossier' && activePlayerName
                    ? 'text-[#8a909e] font-medium hidden sm:inline'
                    : 'text-[#111317] font-semibold'
                }`}
              >
                {activeNavLabel}
              </span>
              {activeView === 'dossier' && activePlayerName && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-[#c7cdd8] shrink-0 hidden sm:inline" />
                  <span className="text-[#111317] font-semibold truncate">{activePlayerName}</span>
                </>
              )}
            </nav>
          </div>

          {/* Right Actions: Quick Jump (on non-search views) + Single Primary Export CTA */}
          <div className="flex items-center gap-2 shrink-0">
            {activeView !== 'search' && (
              <button
                type="button"
                onClick={() => setShowCommand(true)}
                aria-label="Global quick search"
                className="inline-flex items-center gap-2 px-3 py-2 rounded-[10px] bg-[#f2f3f5] hover:bg-[#e7e9ee] border border-transparent hover:border-[#dce0e8] text-[#525866] hover:text-[#111317] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Command className="w-3.5 h-3.5 text-[#8a909e]" />
                <span className="hidden md:inline">Quick jump...</span>
                <span className="hidden sm:inline font-mono text-[10.5px] text-[#8a909e] pl-1">Ctrl+K</span>
              </button>
            )}

            {/* Mobile-only shortlist access when sidebar is collapsed */}
            <button
              type="button"
              onClick={() => setShowShortlist(true)}
              aria-label="Open recruitment shortlist"
              className="lg:hidden inline-flex items-center gap-1 px-2.5 py-2 rounded-[10px] bg-[#f2f3f5] hover:bg-[#e7e9ee] text-[#111317] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Bookmark className="w-3.5 h-3.5 text-[#4d7c0f]" fill={shortlist.length > 0 ? '#4d7c0f' : 'none'} />
              <span className="font-mono tabular-nums text-[11px]">{shortlist.length}</span>
            </button>

            <button
              type="button"
              onClick={handleGlobalExcelDownload}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2 rounded-[10px] bg-[#111317] hover:bg-[#232730] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111317] focus-visible:ring-offset-2"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#c4f85a]" />
              <span className="hidden sm:inline">Export Excel</span>
              <span className="sm:hidden">Export</span>
            </button>
          </div>
        </header>

        {/* Main Content Canvas */}
        <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          {liveError && (
            <div className="no-print mb-5 rounded-[14px] bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span>
                {datasetMeta.isLive
                  ? `Sync notice: ${liveError}`
                  : `Live league roster sync notice: ${liveError}. Showing local starter dataset.`}
              </span>
              <button
                type="button"
                onClick={() => fetchLiveDataset(false)}
                className="px-3 py-1.5 rounded-[9px] bg-[#111317] text-white font-semibold hover:bg-[#232730] shrink-0 transition-colors self-start sm:self-auto"
              >
                Retry Sync
              </button>
            </div>
          )}

          {activeView === 'search' && (
          <PlayerSearchView
            players={players}
            mlOutput={mlOutput}
            onSelectPlayer={handleOpenPlayer}
            isLoadingLive={isLoadingLive}
            clubCount={datasetMeta.clubCount}
            shortlistIds={shortlistIdSet}
            onToggleShortlist={handleToggleShortlist}
            compareIds={compareIds}
            onToggleCompare={handleToggleCompare}
            fc27Mode={fc27Mode}
            onToggleFc27Mode={handleToggleFc27Mode}
          />
        )}

        <Suspense fallback={<ViewLoadingFallback />}>
          {activeView === 'dossier' && (
            <PlayerDossierView
              players={players}
              selectedPlayerId={selectedPlayerId}
              onSelectPlayer={handleOpenPlayer}
              onBackToSearch={() => setActiveView('search')}
              mlOutput={mlOutput}
              onUpdatePlayer={handleUpdatePlayer}
              isShortlisted={shortlistIdSet.has(selectedPlayerId)}
              onToggleShortlist={handleToggleShortlist}
              onAddToCompare={handleAddAndOpenCompare}
              fc27Mode={fc27Mode}
              onToggleFc27Mode={handleToggleFc27Mode}
            />
          )}

          {activeView === 'compare' && (
            <PlayerCompareView
              players={players}
              mlOutput={mlOutput}
              compareIds={compareIds}
              onSetCompareIds={setCompareIds}
              onSelectPlayer={handleOpenPlayer}
              shortlistIds={shortlistIdSet}
              onToggleShortlist={handleToggleShortlist}
              fc27Mode={fc27Mode}
              onToggleFc27Mode={handleToggleFc27Mode}
            />
          )}

          {activeView === 'eda' && (
            <EDAMarketView
              players={players}
              mlOutput={mlOutput}
              onSelectPlayer={handleOpenPlayer}
            />
          )}

        </Suspense>
        </main>
      </div>

      {/* Lazy-Loaded Recruitment Shortlist & Transfer Budget Drawer */}
      {showShortlist && (
        <Suspense fallback={null}>
          <ShortlistDrawer
            isOpen={showShortlist}
            onClose={() => setShowShortlist(false)}
            entries={shortlist}
            players={players}
            mlOutput={mlOutput}
            onRemove={handleToggleShortlist}
            onUpdateEntry={handleUpdateShortlistEntry}
            onClearAll={() => persistShortlist([])}
            onOpenPlayer={handleOpenPlayer}
            onComparePlayers={(ids) => {
              setCompareIds(ids);
              setActiveView('compare');
            }}
          />
        </Suspense>
      )}

      {/* Lazy-Loaded Global Command Palette (Ctrl+K / Cmd+K) */}
      {showCommand && (
        <Suspense fallback={null}>
          <CommandPalette
            isOpen={showCommand}
            onClose={() => setShowCommand(false)}
            players={players}
            mlOutput={mlOutput}
            onSelectPlayer={handleOpenPlayer}
            onNavigate={(view) => navigateTo(view)}
            onOpenShortlist={() => setShowShortlist(true)}
            onExportExcel={handleGlobalExcelDownload}
          />
        </Suspense>
      )}
    </div>
  );
}
