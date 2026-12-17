import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Search,
  Shield,
  X,
} from 'lucide-react';
import {
  LeagueTier,
  MLModelOutput,
  PlayerRecord,
  SpecificPosition,
  VALID_POSITIONS,
} from '../types/player';
import { FC27PlayerCard } from './FC27PlayerCard';
import { ClubShield, CountryFlag, PlayerBadge } from './VisualBadges';

interface PlayerSearchViewProps {
  players: PlayerRecord[];
  mlOutput: MLModelOutput;
  onSelectPlayer: (id: string) => void;
  isLoadingLive?: boolean;
  clubCount?: number;
  shortlistIds: Set<string>;
  onToggleShortlist: (id: string) => void;
  compareIds: string[];
  onToggleCompare: (id: string) => void;
  fc27Mode: boolean;
  onToggleFc27Mode: (next?: boolean) => void;
}

type AgeBucket = 'ALL' | 'u21' | '22-25' | '26-29' | '30+';
type IndexBucket = 'ALL' | '85+' | '80-84' | '75-79' | '70-74' | '<70';
type SortField = 'marketValue' | 'fullName' | 'club' | 'pos' | 'overall';

const PAGE_SIZE = 25;

const LEAGUE_OPTIONS: LeagueTier[] = [
  'Premier League',
  'La Liga',
  'Bundesliga',
  'Ligue 1',
  'EFL Championship',
  'Segunda División',
  '2. Bundesliga',
  'Ligue 2',
  'EFL League One',
  '3. Liga',
  'National (Ligue 3)',
  'EFL League Two',
];

function stripDiacritics(value: string): string {
  return value.replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function formatMarketValueLong(millions: number): string {
  if (millions >= 1) {
    return `£${millions.toFixed(1)} Million`;
  }
  return `£${millions.toFixed(2)} Million`;
}

export const PlayerSearchView: React.FC<PlayerSearchViewProps> = ({
  players,
  mlOutput,
  onSelectPlayer,
  isLoadingLive = false,
  shortlistIds,
  onToggleShortlist,
  compareIds,
  onToggleCompare,
  fc27Mode,
  onToggleFc27Mode,
}) => {
  const [query, setQuery] = useState('');
  const [leagueFilter, setLeagueFilter] = useState<'ALL' | LeagueTier>('ALL');
  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [positionFilter, setPositionFilter] = useState<'ALL' | SpecificPosition>('ALL');
  const [ageFilter, setAgeFilter] = useState<AgeBucket>('ALL');
  const [indexFilter, setIndexFilter] = useState<IndexBucket>('ALL');
  const [sortField, setSortField] = useState<SortField>('marketValue');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState<number>(1);

  const compareSet = useMemo(() => new Set(compareIds), [compareIds]);

  const availableCountries = useMemo(() => {
    return Array.from(new Set(players.map((p) => p.nationalityName).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b)
    );
  }, [players]);

  useEffect(() => {
    setPage(1);
  }, [query, leagueFilter, countryFilter, positionFilter, ageFilter, indexFilter, sortField, sortDir, fc27Mode]);

  const hasActiveFilters =
    query.trim() !== '' ||
    leagueFilter !== 'ALL' ||
    countryFilter !== 'ALL' ||
    positionFilter !== 'ALL' ||
    ageFilter !== 'ALL' ||
    indexFilter !== 'ALL';

  const resetFilters = () => {
    setQuery('');
    setLeagueFilter('ALL');
    setCountryFilter('ALL');
    setPositionFilter('ALL');
    setAgeFilter('ALL');
    setIndexFilter('ALL');
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDir(field === 'fullName' || field === 'club' || field === 'pos' ? 'asc' : 'desc');
    }
  };

  const deferredQuery = useDeferredValue(query);

  const results = useMemo(() => {
    const q = stripDiacritics(deferredQuery.trim());

    const filtered = players.filter((p) => {
      if (leagueFilter !== 'ALL' && p.league !== leagueFilter) return false;
      if (countryFilter !== 'ALL' && p.nationalityName !== countryFilter) return false;
      if (positionFilter !== 'ALL' && p.pos !== positionFilter) return false;

      if (ageFilter === 'u21' && p.age > 21) return false;
      if (ageFilter === '22-25' && (p.age < 22 || p.age > 25)) return false;
      if (ageFilter === '26-29' && (p.age < 26 || p.age > 29)) return false;
      if (ageFilter === '30+' && p.age < 30) return false;

      if (indexFilter === '85+' && p.overall < 85) return false;
      if (indexFilter === '80-84' && (p.overall < 80 || p.overall > 84)) return false;
      if (indexFilter === '75-79' && (p.overall < 75 || p.overall > 79)) return false;
      if (indexFilter === '70-74' && (p.overall < 70 || p.overall > 74)) return false;
      if (indexFilter === '<70' && p.overall >= 70) return false;

      if (!q) return true;
      return (
        stripDiacritics(p.fullName).includes(q) ||
        stripDiacritics(p.club).includes(q) ||
        stripDiacritics(p.league).includes(q) ||
        p.pos.toLowerCase().includes(q) ||
        stripDiacritics(p.nationalityName).includes(q)
      );
    });

    const effectiveSortField: SortField =
      fc27Mode && sortField === 'marketValue' ? 'overall' : sortField;

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (effectiveSortField) {
        case 'marketValue':
          cmp = a.marketValue - b.marketValue;
          break;
        case 'overall':
          cmp = a.overall - b.overall || a.marketValue - b.marketValue;
          break;
        case 'fullName':
          cmp = a.fullName.localeCompare(b.fullName);
          break;
        case 'club':
          cmp = a.club.localeCompare(b.club);
          break;
        case 'pos':
          cmp = a.pos.localeCompare(b.pos);
          break;
      }
      return sortDir === 'desc' ? -cmp : cmp;
    });
  }, [
    ageFilter,
    countryFilter,
    deferredQuery,
    fc27Mode,
    indexFilter,
    leagueFilter,
    players,
    positionFilter,
    sortDir,
    sortField,
  ]);

  const totalPages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedResults = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return results.slice(start, start + PAGE_SIZE);
  }, [results, safePage]);

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return null;
    return sortDir === 'desc' ? (
      <ArrowDown className="w-3.5 h-3.5 text-[#4d7c0f] inline-block ml-1 -mt-0.5" />
    ) : (
      <ArrowUp className="w-3.5 h-3.5 text-[#4d7c0f] inline-block ml-1 -mt-0.5" />
    );
  };

  return (
    <div className="space-y-5">
      {/* Unified Synetica Header Card: Search + Scout/FC27 Toggle + 4 Core Filters */}
      <header className="rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-5 sm:p-6 space-y-5">
        {/* Top Row: Pill Search Bar + View Mode Toggle */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="relative w-full md:max-w-[520px]">
            <Search className="w-[17px] h-[17px] text-[#6b7280] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search player, club, league, position, or country..."
              aria-label="Search players"
              className="w-full h-11 pl-11 pr-10 rounded-full bg-[#f4f5f7] hover:bg-[#eceef2] focus:bg-white border border-[#e4e7ec] focus:border-[#111317] text-sm text-[#111317] placeholder:text-[#8a909e] focus:outline-none focus:ring-3 focus:ring-[#111317]/6 transition-all"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#6b7280] hover:text-[#111317] hover:bg-[#e4e7ec]/60 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between md:justify-end gap-3 shrink-0">
            {(isLoadingLive || hasActiveFilters) && (
              <div className="flex items-center gap-2 text-xs text-[#6b7280] font-mono tabular-nums">
                {isLoadingLive ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4d7c0f]" />
                    Syncing
                  </span>
                ) : null}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="font-sans font-semibold text-[#4d7c0f] hover:underline"
                  >
                    Reset
                  </button>
                )}
              </div>
            )}

            {/* Matching Inline Scout / FC27 OVR Mode Toggle */}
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
          </div>
        </div>

        {/* Bottom Filter Rail: League · Country · Position · Age · Performance Index */}
        <div className="pt-4 border-t border-[#eceef2] grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {/* League */}
          <div className="space-y-1.5 col-span-2 md:col-span-1">
            <label
              htmlFor="filter-league"
              className="block text-xs font-medium text-[#6b7280]"
            >
              League
            </label>
            <div className="relative">
              <select
                id="filter-league"
                value={leagueFilter}
                onChange={(e) => setLeagueFilter(e.target.value as 'ALL' | LeagueTier)}
                className={`w-full appearance-none rounded-[11px] px-3.5 py-2.5 pr-9 text-[13px] font-medium focus:outline-none transition-colors cursor-pointer ${
                  leagueFilter !== 'ALL'
                    ? 'bg-white border border-[#111317] text-[#111317]'
                    : 'bg-[#f8f9fb] hover:bg-white border border-[#e4e7ec] hover:border-[#cbd2dc] focus:border-[#111317] text-[#111317]'
                }`}
              >
                <option value="ALL">All Leagues</option>
                {LEAGUE_OPTIONS.map((league) => (
                  <option key={league} value={league}>
                    {league}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-[#6b7280] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Country */}
          <div className="space-y-1.5">
            <label
              htmlFor="filter-country"
              className="block text-xs font-medium text-[#6b7280]"
            >
              Country
            </label>
            <div className="relative">
              <select
                id="filter-country"
                value={countryFilter}
                onChange={(e) => setCountryFilter(e.target.value)}
                className={`w-full appearance-none rounded-[11px] px-3.5 py-2.5 pr-9 text-[13px] font-medium focus:outline-none transition-colors cursor-pointer ${
                  countryFilter !== 'ALL'
                    ? 'bg-white border border-[#111317] text-[#111317]'
                    : 'bg-[#f8f9fb] hover:bg-white border border-[#e4e7ec] hover:border-[#cbd2dc] focus:border-[#111317] text-[#111317]'
                }`}
              >
                <option value="ALL">All Countries</option>
                {availableCountries.map((country) => (
                  <option key={country} value={country}>
                    {country}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-[#6b7280] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Position */}
          <div className="space-y-1.5">
            <label
              htmlFor="filter-position"
              className="block text-xs font-medium text-[#6b7280]"
            >
              Position
            </label>
            <div className="relative">
              <select
                id="filter-position"
                value={positionFilter}
                onChange={(e) => setPositionFilter(e.target.value as 'ALL' | SpecificPosition)}
                className={`w-full appearance-none rounded-[11px] px-3.5 py-2.5 pr-9 text-[13px] font-medium focus:outline-none transition-colors cursor-pointer ${
                  positionFilter !== 'ALL'
                    ? 'bg-white border border-[#111317] text-[#111317]'
                    : 'bg-[#f8f9fb] hover:bg-white border border-[#e4e7ec] hover:border-[#cbd2dc] focus:border-[#111317] text-[#111317]'
                }`}
              >
                <option value="ALL">All Positions</option>
                {VALID_POSITIONS.map((pos) => (
                  <option key={pos} value={pos}>
                    {pos}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-[#6b7280] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Age */}
          <div className="space-y-1.5">
            <label
              htmlFor="filter-age"
              className="block text-xs font-medium text-[#6b7280]"
            >
              Age
            </label>
            <div className="relative">
              <select
                id="filter-age"
                value={ageFilter}
                onChange={(e) => setAgeFilter(e.target.value as AgeBucket)}
                className={`w-full appearance-none rounded-[11px] px-3.5 py-2.5 pr-9 text-[13px] font-medium focus:outline-none transition-colors cursor-pointer ${
                  ageFilter !== 'ALL'
                    ? 'bg-white border border-[#111317] text-[#111317]'
                    : 'bg-[#f8f9fb] hover:bg-white border border-[#e4e7ec] hover:border-[#cbd2dc] focus:border-[#111317] text-[#111317]'
                }`}
              >
                <option value="ALL">All Ages</option>
                <option value="u21">21 &amp; Under</option>
                <option value="22-25">22 – 25</option>
                <option value="26-29">26 – 29</option>
                <option value="30+">30 &amp; Over</option>
              </select>
              <ChevronDown className="w-4 h-4 text-[#6b7280] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Performance Index */}
          <div className="space-y-1.5">
            <label
              htmlFor="filter-index"
              className="block text-xs font-medium text-[#6b7280]"
            >
              Performance Index
            </label>
            <div className="relative">
              <select
                id="filter-index"
                value={indexFilter}
                onChange={(e) => setIndexFilter(e.target.value as IndexBucket)}
                className={`w-full appearance-none rounded-[11px] px-3.5 py-2.5 pr-9 text-[13px] font-medium focus:outline-none transition-colors cursor-pointer ${
                  indexFilter !== 'ALL'
                    ? 'bg-white border border-[#111317] text-[#111317]'
                    : 'bg-[#f8f9fb] hover:bg-white border border-[#e4e7ec] hover:border-[#cbd2dc] focus:border-[#111317] text-[#111317]'
                }`}
              >
                <option value="ALL">All Ratings</option>
                <option value="85+">85+ (Elite)</option>
                <option value="80-84">80 – 84</option>
                <option value="75-79">75 – 79</option>
                <option value="70-74">70 – 74</option>
                <option value="<70">Under 70</option>
              </select>
              <ChevronDown className="w-4 h-4 text-[#6b7280] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>
      </header>

      {/* Main Player Directory: Clean 4-Column Table (or FC27 Card Grid when FC27 OVR Mode is ON) */}
      <section
        className={`rounded-[20px] border overflow-hidden transition-colors ${
          fc27Mode
            ? 'bg-[#0f1116] border-[#232730] shadow-[0_14px_38px_rgba(17,19,23,0.18)]'
            : 'bg-white border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)]'
        }`}
      >
        {results.length === 0 ? (
          <div className="py-16 text-center px-6">
            <p className={`text-sm font-semibold ${fc27Mode ? 'text-white' : 'text-[#111317]'}`}>
              No players match the selected filters
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className={`mt-4 px-4 py-2 rounded-[11px] text-xs font-semibold transition-colors ${
                fc27Mode
                  ? 'bg-[#c4f85a] text-[#111317] hover:bg-[#d3fc7c]'
                  : 'bg-[#111317] text-white hover:bg-[#232730]'
              }`}
            >
              Reset Filters
            </button>
          </div>
        ) : fc27Mode ? (
          <>
            <div className="px-6 py-4 border-b border-[#232730] bg-[#14171f] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-white font-display font-bold">
                <Shield className="w-4 h-4 text-[#c4f85a]" />
                <span>FC27 OVR Ratings</span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono tabular-nums text-[#9ca3af]">
                <span>
                  <strong className="text-[#c4f85a]">
                    {results.filter((p) => p.overall >= 85).length}
                  </strong>{' '}
                  Iconic 85+
                </span>
                <span>
                  <strong className="text-[#ebd082]">
                    {results.filter((p) => p.overall >= 75 && p.overall < 85).length}
                  </strong>{' '}
                  Gold 75–84
                </span>
                <span>
                  <strong className="text-[#cbd5e1]">
                    {results.filter((p) => p.overall >= 65 && p.overall < 75).length}
                  </strong>{' '}
                  Silver 65–74
                </span>
                <span>
                  <strong className="text-[#d3a173]">
                    {results.filter((p) => p.overall < 65).length}
                  </strong>{' '}
                  Bronze &lt;65
                </span>
              </div>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              {paginatedResults.map((player) => {
                const val = mlOutput.valuationsById[player.id];
                return (
                  <FC27PlayerCard
                    key={player.id}
                    player={player}
                    fairValue={val?.ensemblePredicted}
                    compact
                    isShortlisted={shortlistIds.has(player.id)}
                    isCompared={compareSet.has(player.id)}
                    onSelect={() => onSelectPlayer(player.id)}
                    onToggleShortlist={() => onToggleShortlist(player.id)}
                    onToggleCompare={() => onToggleCompare(player.id)}
                  />
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="px-6 py-3.5 border-t border-[#232730] bg-[#14171f] flex items-center justify-end gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] bg-[#1c202a] border border-[#2d3342] hover:bg-[#252a37] disabled:opacity-40 disabled:pointer-events-none text-white font-medium transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev
                  </button>
                  <span className="font-mono tabular-nums text-[#d1d5db] px-2">
                    Page {safePage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] bg-[#1c202a] border border-[#2d3342] hover:bg-[#252a37] disabled:opacity-40 disabled:pointer-events-none text-white font-medium transition-colors"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            {/* Mobile Clean 4-Field List (< 640px) */}
            <div className="sm:hidden divide-y divide-[#eef0f4]">
              {paginatedResults.map((player) => (
                <button
                  key={player.id}
                  type="button"
                  onClick={() => onSelectPlayer(player.id)}
                  className="w-full px-5 py-4 text-left hover:bg-[#f8f9fb] active:bg-[#f2f3f5] transition-colors flex items-center justify-between gap-3.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <PlayerBadge player={player} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <CountryFlag code={player.nationalityCode} name={player.nationalityName} className="w-4 h-2.5" />
                        <p className="text-[14.5px] font-display font-bold text-[#111317] truncate">
                          {player.fullName}
                        </p>
                      </div>
                      <div className="text-xs text-[#525866] mt-0.5 truncate flex items-center gap-1.5">
                        <ClubShield clubId={player.club} logoUrl={player.clubLogoUrl} size={14} />
                        <span className="truncate">
                          {player.club} · <span className="font-mono font-semibold text-[#111317]">{player.pos}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[13.5px] font-display font-bold tabular-nums text-[#111317]">
                      {formatMarketValueLong(player.marketValue)}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-[#9ca3af]" />
                  </div>
                </button>
              ))}
            </div>

            {/* Desktop & Tablet Refined 4-Column Directory Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full table-fixed">
                <thead className="bg-[#fafbfc] border-b border-[#eceef2]">
                  <tr className="text-[#525866]">
                    <th className="w-[36%] text-left py-3.5 px-6 font-display font-semibold text-[13px] tracking-[-0.01em]">
                      <button
                        type="button"
                        onClick={() => handleSort('fullName')}
                        className={`hover:text-[#111317] transition-colors ${
                          sortField === 'fullName' ? 'text-[#111317]' : ''
                        }`}
                      >
                        Name{renderSortIcon('fullName')}
                      </button>
                    </th>
                    <th className="w-[28%] text-left py-3.5 px-4 font-display font-semibold text-[13px] tracking-[-0.01em]">
                      <button
                        type="button"
                        onClick={() => handleSort('club')}
                        className={`hover:text-[#111317] transition-colors ${
                          sortField === 'club' ? 'text-[#111317]' : ''
                        }`}
                      >
                        Club{renderSortIcon('club')}
                      </button>
                    </th>
                    <th className="w-[14%] text-center py-3.5 px-4 font-display font-semibold text-[13px] tracking-[-0.01em]">
                      <button
                        type="button"
                        onClick={() => handleSort('pos')}
                        className={`hover:text-[#111317] transition-colors ${
                          sortField === 'pos' ? 'text-[#111317]' : ''
                        }`}
                      >
                        Position{renderSortIcon('pos')}
                      </button>
                    </th>
                    <th className="w-[22%] text-right py-3.5 px-6 font-display font-semibold text-[13px] tracking-[-0.01em]">
                      <button
                        type="button"
                        onClick={() => handleSort('marketValue')}
                        className={`hover:text-[#111317] transition-colors ${
                          sortField === 'marketValue' ? 'text-[#111317]' : ''
                        }`}
                      >
                        Market Value{renderSortIcon('marketValue')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef0f4]">
                  {paginatedResults.map((player) => (
                    <tr
                      key={player.id}
                      onClick={() => onSelectPlayer(player.id)}
                      className="group hover:bg-[#f8f9fb] cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-6 text-left">
                        <div className="flex items-center gap-3.5 min-w-0">
                          <PlayerBadge player={player} size="sm" />
                          <div className="flex items-center gap-2 min-w-0">
                            <CountryFlag
                              code={player.nationalityCode}
                              name={player.nationalityName}
                              className="w-[18px] h-3"
                            />
                            <span className="text-[14.5px] font-display font-bold text-[#111317] group-hover:text-[#4d7c0f] transition-colors truncate">
                              {player.fullName}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-left">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ClubShield clubId={player.club} logoUrl={player.clubLogoUrl} size={22} />
                          <div className="min-w-0">
                            <p className="text-[14px] font-medium text-[#111317] truncate">{player.club}</p>
                            <p className="text-[11px] text-[#6b7280] truncate">{player.league}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="inline-flex items-center justify-center min-w-[44px] px-2.5 py-1 rounded-[8px] bg-[#f4f5f7] border border-[#e4e7ec] text-[12px] font-mono font-bold text-[#111317] group-hover:bg-[#111317] group-hover:border-[#111317] group-hover:text-[#c4f85a] transition-colors">
                          {player.pos}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <span className="text-[14.5px] font-display font-bold tabular-nums text-[#111317]">
                            {formatMarketValueLong(player.marketValue)}
                          </span>
                          <ChevronRight className="w-4 h-4 text-[#cbd2dc] group-hover:text-[#111317] group-hover:translate-x-0.5 transition-all shrink-0" />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Quiet Pagination Footer */}
            {totalPages > 1 && (
              <div className="px-7 py-3.5 border-t border-[#eceef2] bg-[#fafbfc] flex items-center justify-end gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] bg-white border border-[#dce0e8] hover:bg-[#f2f3f5] disabled:opacity-40 disabled:pointer-events-none text-[#111317] font-medium transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev
                  </button>
                  <span className="font-mono tabular-nums text-[#525866] px-2">
                    Page {safePage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] bg-white border border-[#dce0e8] hover:bg-[#f2f3f5] disabled:opacity-40 disabled:pointer-events-none text-[#111317] font-medium transition-colors"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
};
