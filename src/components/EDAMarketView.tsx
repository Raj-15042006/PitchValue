import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { LeagueTier, MLModelOutput, PlayerRecord, PositionGroup } from '../types/player';
import {
  computeCorrelationMatrix,
  computeDescriptiveStats,
  computeLeagueTierSummary,
  computeLinearRegression,
  computePositionalSummary,
  computePriceHistogram,
  EDA_METRICS,
  formatGBPCompact,
} from '../ml/edaStats';
import {
  CHART_AXIS_STROKE,
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
  CHART_LABEL_TICK,
  ChartInlineLegend,
  InstitutionalTooltip,
} from './ChartPrimitives';

interface EDAMarketViewProps {
  players: PlayerRecord[];
  mlOutput: MLModelOutput;
  onSelectPlayer: (id: string) => void;
}

const POS_COLORS: Record<PositionGroup, string> = {
  ATT: '#4d7c0f',
  MID: '#2563eb',
  DEF: '#d97706',
  GK: '#7c3aed',
};

const TIERS: Array<'ALL' | LeagueTier> = [
  'ALL',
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

const BIVARIATE_PRESETS = [
  { id: 'age-curve', label: 'Age Curve', x: 'age', y: 'marketValue' },
  { id: 'attack-price', label: 'npxG vs. Price', x: 'npxgPer90', y: 'marketValue' },
  { id: 'wage-value', label: 'Wage Efficiency', x: 'wageWeekly', y: 'marketValue' },
  { id: 'contract-val', label: 'Contract Leverage', x: 'contractMonths', y: 'marketValue' },
];

const MATRIX_IDS = [
  'marketValue',
  'change12mPct',
  'age',
  'overall',
  'contractMonths',
  'wageWeekly',
  'npxgPer90',
  'xagPer90',
  'scaPer90',
  'prgPPer90',
  'tklIntPer90',
];

function corrCellBg(r: number): string {
  const clamped = Math.max(-1, Math.min(1, r));
  if (clamped >= 0) {
    const alpha = 0.06 + clamped * 0.82;
    return `rgba(11, 93, 67, ${alpha.toFixed(2)})`;
  }
  const alpha = 0.06 + Math.abs(clamped) * 0.78;
  return `rgba(185, 28, 28, ${alpha.toFixed(2)})`;
}

export const EDAMarketView: React.FC<EDAMarketViewProps> = ({
  players,
  mlOutput,
  onSelectPlayer,
}) => {
  const [tierFilter, setTierFilter] = useState<'ALL' | LeagueTier>('ALL');
  const [posFilter, setPosFilter] = useState<'ALL' | PositionGroup>('ALL');
  const [histMode, setHistMode] = useState<'count' | 'totalCap'>('count');
  const [xMetricId, setXMetricId] = useState<string>('age');
  const [yMetricId, setYMetricId] = useState<string>('marketValue');

  const scopedPlayers = useMemo(
    () =>
      players.filter((p) => {
        if (tierFilter !== 'ALL' && p.league !== tierFilter) return false;
        if (posFilter !== 'ALL' && p.posGroup !== posFilter) return false;
        return true;
      }),
    [players, tierFilter, posFilter]
  );

  const valueStats = useMemo(
    () => computeDescriptiveStats(scopedPlayers.map((p) => p.marketValue)),
    [scopedPlayers]
  );

  const net12mChange = useMemo(() => {
    return Number(
      scopedPlayers
        .reduce((acc, p) => acc + (mlOutput.valuationsById[p.id]?.valueChange12mGBP ?? 0), 0)
        .toFixed(1)
    );
  }, [scopedPlayers, mlOutput.valuationsById]);

  const histogram = useMemo(() => computePriceHistogram(scopedPlayers), [scopedPlayers]);
  const posSummary = useMemo(
    () =>
      computePositionalSummary(
        tierFilter === 'ALL' ? players : players.filter((p) => p.league === tierFilter)
      ),
    [players, tierFilter]
  );
  const tierSummary = useMemo(() => computeLeagueTierSummary(players), [players]);

  const moversData = useMemo(() => {
    const withChanges = scopedPlayers
      .map((p) => {
        const val = mlOutput.valuationsById[p.id];
        return {
          id: p.id,
          name: p.lastName,
          fullName: p.fullName,
          club: p.club,
          pos: p.pos,
          marketValue: p.marketValue,
          changeGBP: val?.valueChange12mGBP ?? 0,
          changePct: val?.valueChange12mPct ?? 0,
        };
      })
      .sort((a, b) => b.changeGBP - a.changeGBP);

    const topRisers = withChanges.slice(0, 5);
    const topFallers = withChanges.slice(-5).reverse();
    const combinedIds = new Set(topRisers.map((x) => x.id));
    return [...topRisers, ...topFallers.filter((x) => !combinedIds.has(x.id))].sort(
      (a, b) => b.changeGBP - a.changeGBP
    );
  }, [scopedPlayers, mlOutput.valuationsById]);

  const xMetric = EDA_METRICS.find((m) => m.id === xMetricId) ?? EDA_METRICS[2];
  const yMetric = EDA_METRICS.find((m) => m.id === yMetricId) ?? EDA_METRICS[0];

  const bivariate = useMemo(() => {
    const xs = scopedPlayers.map((p) => xMetric.extract(p));
    const ys = scopedPlayers.map((p) => yMetric.extract(p));
    const reg = computeLinearRegression(xs, ys);
    const meanX = xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
    const meanY = ys.length > 0 ? ys.reduce((a, b) => a + b, 0) / ys.length : 0;

    // Stratified sampling favoring top valuations + even distribution across X so visual signal stays crisp
    const maxScatter = 220;
    const sortedIndices = scopedPlayers
      .map((_, i) => i)
      .sort((a, b) => xs[a] - xs[b]);

    let sampledIndices: number[];
    if (sortedIndices.length <= maxScatter) {
      sampledIndices = sortedIndices;
    } else {
      const step = sortedIndices.length / maxScatter;
      sampledIndices = [];
      for (let k = 0; k < maxScatter; k++) {
        sampledIndices.push(sortedIndices[Math.min(sortedIndices.length - 1, Math.floor(k * step))]);
      }
    }

    const points = sampledIndices.map((idx) => {
      const p = scopedPlayers[idx];
      return {
        id: p.id,
        name: p.fullName,
        club: p.club,
        pos: p.pos,
        posGroup: p.posGroup,
        x: xs[idx],
        y: ys[idx],
        trend: Number(Math.max(0, reg.slope * xs[idx] + reg.intercept).toFixed(2)),
      };
    });
    return {
      points,
      reg,
      meanX: Number(meanX.toFixed(2)),
      meanY: Number(meanY.toFixed(2)),
      totalN: scopedPlayers.length,
    };
  }, [scopedPlayers, xMetric, yMetric]);

  // Fair Value Benchmark Chart: Observed Market Value vs Estimated Fair Value
  const calibrationData = useMemo(() => {
    const sorted = [...scopedPlayers].sort((a, b) => b.marketValue - a.marketValue);
    const maxPts = 180;
    const step = sorted.length > maxPts ? sorted.length / maxPts : 1;
    const sampled: PlayerRecord[] = [];
    for (let k = 0; k < Math.min(maxPts, sorted.length); k++) {
      sampled.push(sorted[Math.min(sorted.length - 1, Math.floor(k * step))]);
    }
    return sampled
      .map((p) => {
        const v = mlOutput.valuationsById[p.id];
        const predicted = v?.ensemblePredicted ?? p.marketValue;
        return {
          id: p.id,
          name: p.fullName,
          club: p.club,
          pos: p.pos,
          actual: p.marketValue,
          predicted,
          parity: p.marketValue,
          signal: v?.signal ?? 'Fair Value',
          residualGBP: v?.residualGBP ?? 0,
          residualPct: v?.residualPct ?? 0,
        };
      })
      .sort((a, b) => a.actual - b.actual);
  }, [scopedPlayers, mlOutput.valuationsById]);

  const expiringSummary = useMemo(() => {
    const expiring = scopedPlayers.filter((p) => p.contractMonths <= 12);
    const totalValue = expiring.reduce((acc, p) => acc + p.marketValue, 0);
    return { count: expiring.length, totalValue };
  }, [scopedPlayers]);

  const signalCounts = useMemo(() => {
    let undervalued = 0;
    let fair = 0;
    let overvalued = 0;
    for (const p of scopedPlayers) {
      const sig = mlOutput.valuationsById[p.id]?.signal ?? 'Fair Value';
      if (sig === 'Undervalued') undervalued++;
      else if (sig === 'Overvalued') overvalued++;
      else fair++;
    }
    return { undervalued, fair, overvalued };
  }, [scopedPlayers, mlOutput.valuationsById]);

  const corrMatrix = useMemo(
    () => computeCorrelationMatrix(scopedPlayers, MATRIX_IDS),
    [scopedPlayers]
  );

  return (
    <div className="space-y-6">
      {/* Header & Dual Scope Controls (League Tier + Position) */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#4d7c0f]">Market Intelligence</p>
          <h1 className="text-2xl font-display font-extrabold text-[#111317] tracking-[-0.03em] mt-0.5">
            Market Analytics &amp; Valuation Trends
          </h1>
          <p className="text-xs text-[#6b7280] mt-1">
            Interactive distribution, player metric trends, fair value benchmarks, and correlation analysis across England, Spain, France &amp; Germany.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center gap-0.5 p-1 rounded-[12px] bg-[#e8eaef] border border-[#dce0e8] overflow-x-auto no-scrollbar max-w-full">
            {TIERS.map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setTierFilter(tier)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-[9px] transition-all whitespace-nowrap shrink-0 ${
                  tierFilter === tier
                    ? 'bg-[#111317] text-white shadow-xs'
                    : 'text-[#525866] hover:text-[#111317]'
                }`}
              >
                {tier === 'ALL' ? 'All Tiers' : tier.replace('EFL ', '')}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-0.5 p-1 rounded-[12px] bg-[#e8eaef] border border-[#dce0e8] overflow-x-auto no-scrollbar max-w-full">
            {(['ALL', 'ATT', 'MID', 'DEF', 'GK'] as const).map((grp) => (
              <button
                key={grp}
                type="button"
                onClick={() => setPosFilter(grp)}
                className={`flex-1 sm:flex-none px-2.5 py-1.5 text-xs font-semibold rounded-[9px] transition-all whitespace-nowrap shrink-0 ${
                  posFilter === grp
                    ? 'bg-white text-[#111317] shadow-xs'
                    : 'text-[#525866] hover:text-[#111317]'
                }`}
              >
                {grp === 'ALL' ? 'All Pos' : grp}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 5-Metric Synetica KPI Strip (with Signature Obsidian Market Cap Focal Card) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {[
          {
            label: 'Total Market Cap',
            value: `£${valueStats.totalSum.toLocaleString('en-GB', { maximumFractionDigits: 1 })}M`,
            sub: tierFilter === 'ALL' ? 'England, Spain, France & Germany' : tierFilter,
            dark: true,
          },
          {
            label: 'Mean / Median Value',
            value: `£${valueStats.mean.toFixed(2)}M`,
            sub: `Median £${valueStats.median.toFixed(2)}M`,
          },
          {
            label: 'Dispersion (IQR / SD)',
            value: `£${valueStats.iqr.toFixed(2)}M`,
            sub: `Std Dev £${valueStats.stdDev.toFixed(2)}M`,
          },
          {
            label: 'Expiring Contracts (<=12m)',
            value: `${expiringSummary.count.toLocaleString()}`,
            sub: `£${expiringSummary.totalValue.toFixed(1)}M value at risk`,
            accent: 'text-[#4d7c0f]',
          },
          {
            label: '12-Mo Net Repricing',
            value: `${net12mChange >= 0 ? '+' : ''}£${net12mChange.toFixed(1)}M`,
            sub: `Skewness ${valueStats.skewness.toFixed(2)}`,
            accent: net12mChange >= 0 ? 'text-[#4d7c0f]' : 'text-[#dc2626]',
          },
        ].map((card) => (
          <div
            key={card.label}
            className={
              card.dark
                ? 'rounded-[20px] bg-[#111317] border border-[#232730] shadow-[0_10px_28px_rgba(17,19,23,0.14)] p-4 sm:p-5 text-white'
                : 'rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-4 sm:p-5'
            }
          >
            <p className={`text-xs font-medium ${card.dark ? 'text-[#9ca3af]' : 'text-[#6b7280]'}`}>
              {card.label}
            </p>
            <p
              className={`text-xl font-display font-extrabold font-mono tabular-nums mt-1.5 ${
                card.dark ? 'text-[#c4f85a]' : card.accent ?? 'text-[#111317]'
              }`}
            >
              {card.value}
            </p>
            <p
              className={`text-[11px] mt-1 font-mono tabular-nums ${
                card.dark ? 'text-[#9ca3af]' : 'text-[#6b7280]'
              }`}
            >
              {card.sub}
            </p>
          </div>
        ))}
      </div>

      {/* Row 1: Log-Spaced Valuation Distribution + 12-Month Price Movers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-display font-bold text-[#0f172a]">
                Transfer Value Tier Distribution
              </h2>
              <p className="text-xs text-[#64748b] mt-0.5">
                Log-spaced institutional valuation brackets across selected cohort
              </p>
            </div>
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#e9edf2] border border-[#dce2ea]">
              <button
                type="button"
                onClick={() => setHistMode('count')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all whitespace-nowrap ${
                  histMode === 'count' ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#475569]'
                }`}
              >
                Player Count
              </button>
              <button
                type="button"
                onClick={() => setHistMode('totalCap')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all whitespace-nowrap ${
                  histMode === 'totalCap' ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#475569]'
                }`}
              >
                Market Cap (£M)
              </button>
            </div>
          </div>

          <div className="h-[285px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={histogram} margin={{ top: 22, right: 12, left: -6, bottom: 4 }}>
                <defs>
                  <linearGradient id="histBarGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4d7c0f" stopOpacity={0.95} />
                    <stop offset="100%" stopColor="#147a5a" stopOpacity={0.78} />
                  </linearGradient>
                  <linearGradient id="histCapGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0f172a" stopOpacity={0.92} />
                    <stop offset="100%" stopColor="#334155" stopOpacity={0.78} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
                <XAxis
                  dataKey="range"
                  tick={CHART_AXIS_TICK}
                  axisLine={{ stroke: CHART_AXIS_STROKE }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={CHART_AXIS_TICK}
                  tickFormatter={(v) => (histMode === 'totalCap' ? `£${v}M` : `${v}`)}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload[0]) return null;
                    const d = payload[0].payload;
                    return (
                      <InstitutionalTooltip
                        title={`Valuation Bracket: ${d.range}`}
                        rows={[
                          { label: 'Players', value: d.count.toLocaleString(), color: '#4d7c0f', emphasis: true },
                          { label: 'Bracket Market Cap', value: `£${d.totalCap.toLocaleString()}M`, color: '#0f172a' },
                          { label: 'Average Age', value: `${d.avgAge} yrs` },
                        ]}
                        footnote={d.players ? `Top names: ${d.players}` : undefined}
                      />
                    );
                  }}
                />
                <Bar
                  dataKey={histMode}
                  fill={histMode === 'count' ? 'url(#histBarGrad)' : 'url(#histCapGrad)'}
                  radius={[5, 5, 0, 0]}
                  maxBarSize={44}
                >
                  <LabelList
                    dataKey={histMode}
                    position="top"
                    formatter={(v: unknown) => {
                      const n = Number(v);
                      if (n === 0) return '';
                      return histMode === 'totalCap' ? `£${Math.round(n)}M` : n.toLocaleString();
                    }}
                    style={{
                      fill: '#334155',
                      fontSize: 10.5,
                      fontWeight: 600,
                      fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
                    }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-6 rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-display font-bold text-[#0f172a]">
                12-Month Market Price Movers
              </h2>
              <p className="text-xs text-[#64748b] mt-0.5">
                Largest appreciation &amp; depreciation swings (£M) · Click any bar to inspect dossier
              </p>
            </div>
            <ChartInlineLegend
              items={[
                { label: 'Appreciation', color: '#4d7c0f' },
                { label: 'Depreciation', color: '#b91c1c' },
              ]}
            />
          </div>

          <div className="h-[285px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={moversData} layout="vertical" margin={{ top: 4, right: 56, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} horizontal={false} />
                <XAxis
                  type="number"
                  tick={CHART_AXIS_TICK}
                  tickFormatter={(v) => `${v >= 0 ? '+' : ''}£${v}M`}
                  axisLine={{ stroke: CHART_AXIS_STROKE }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={92}
                  tick={CHART_LABEL_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine x={0} stroke="#94a3b8" strokeWidth={1.2} />
                <Tooltip
                  cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload[0]) return null;
                    const d = payload[0].payload;
                    return (
                      <InstitutionalTooltip
                        title={d.fullName}
                        subtitle={`${d.club} · ${d.pos}`}
                        rows={[
                          {
                            label: '12-Mo Change',
                            value: `${d.changeGBP >= 0 ? '+' : ''}£${d.changeGBP.toFixed(1)}M`,
                            tone: d.changeGBP >= 0 ? 'positive' : 'negative',
                            emphasis: true,
                          },
                          {
                            label: 'Relative Swing',
                            value: `${d.changePct >= 0 ? '+' : ''}${d.changePct.toFixed(1)}%`,
                            tone: d.changePct >= 0 ? 'positive' : 'negative',
                          },
                          { label: 'Current Value', value: formatGBPCompact(d.marketValue) },
                        ]}
                        footnote="Click bar to open full player dossier"
                      />
                    );
                  }}
                />
                <Bar
                  dataKey="changeGBP"
                  radius={[4, 4, 4, 4]}
                  barSize={16}
                  className="cursor-pointer"
                  onClick={(entry) => {
                    if (entry && entry.id) onSelectPlayer(String(entry.id));
                  }}
                >
                  {moversData.map((m) => (
                    <Cell key={m.id} fill={m.changeGBP >= 0 ? '#4d7c0f' : '#b91c1c'} />
                  ))}
                  <LabelList
                    dataKey="changeGBP"
                    position="right"
                    formatter={(v: unknown) => {
                      const n = Number(v);
                      return `${n >= 0 ? '+' : ''}£${n.toFixed(1)}M`;
                    }}
                    style={{
                      fill: '#334155',
                      fontSize: 10.5,
                      fontWeight: 600,
                      fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
                    }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Row 2: Player Metric Explorer + Fair Value Benchmark */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
            <div>
              <h2 className="text-sm font-display font-bold text-[#0f172a]">
                Player Metric Explorer &amp; Trend Line
              </h2>
              <p className="text-xs text-[#64748b] mt-0.5 font-mono tabular-nums">
                r = {bivariate.reg.r.toFixed(2)} · R² ={' '}
                {bivariate.reg.r2.toFixed(3)} · Mean ({bivariate.meanX}, {bivariate.meanY})
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <select
                aria-label="X Axis Metric"
                value={xMetricId}
                onChange={(e) => setXMetricId(e.target.value)}
                className="bg-[#f8fafc] border border-[#dce2ea] rounded-lg px-2.5 py-1.5 text-[#0f172a] font-medium focus:outline-none focus:border-[#4d7c0f]"
              >
                {EDA_METRICS.map((m) => (
                  <option key={m.id} value={m.id}>
                    X: {m.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Y Axis Metric"
                value={yMetricId}
                onChange={(e) => setYMetricId(e.target.value)}
                className="bg-[#f8fafc] border border-[#dce2ea] rounded-lg px-2.5 py-1.5 text-[#0f172a] font-medium focus:outline-none focus:border-[#4d7c0f]"
              >
                {EDA_METRICS.map((m) => (
                  <option key={m.id} value={m.id}>
                    Y: {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[#eef1f5]">
            <div className="flex flex-wrap items-center gap-1.5">
              {BIVARIATE_PRESETS.map((preset) => {
                const isActive = xMetricId === preset.x && yMetricId === preset.y;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setXMetricId(preset.x);
                      setYMetricId(preset.y);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#0f172a] text-white'
                        : 'bg-[#f1f5f9] text-[#475569] hover:text-[#0f172a]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <ChartInlineLegend
              items={[
                { label: 'ATT', color: POS_COLORS.ATT },
                { label: 'MID', color: POS_COLORS.MID },
                { label: 'DEF', color: POS_COLORS.DEF },
                { label: 'GK', color: POS_COLORS.GK },
                { label: 'OLS Trend', color: '#0f172a', dashed: true },
              ]}
            />
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={bivariate.points} margin={{ top: 10, right: 18, bottom: 20, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
                <XAxis
                  type="number"
                  dataKey="x"
                  domain={['auto', 'auto']}
                  tick={CHART_AXIS_TICK}
                  axisLine={{ stroke: CHART_AXIS_STROKE }}
                  tickLine={false}
                  label={{
                    value: `${xMetric.label} (${xMetric.unit})`,
                    position: 'insideBottom',
                    offset: -12,
                    fill: '#475569',
                    fontSize: 11,
                  }}
                />
                <YAxis
                  type="number"
                  dataKey="y"
                  domain={['auto', 'auto']}
                  tick={CHART_AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                  width={50}
                  label={{
                    value: `${yMetric.shortLabel} (${yMetric.unit})`,
                    angle: -90,
                    position: 'insideLeft',
                    fill: '#475569',
                    fontSize: 11,
                  }}
                />
                <ReferenceLine x={bivariate.meanX} stroke="#cbd5e1" strokeDasharray="2 3" />
                <ReferenceLine y={bivariate.meanY} stroke="#cbd5e1" strokeDasharray="2 3" />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3', stroke: '#94a3b8' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload[0]) return null;
                    const d = payload[0].payload;
                    return (
                      <InstitutionalTooltip
                        title={d.name}
                        subtitle={`${d.club} · ${d.pos}`}
                        rows={[
                          { label: xMetric.label, value: `${d.x} ${xMetric.unit}`, emphasis: true },
                          { label: yMetric.label, value: `${d.y} ${yMetric.unit}`, emphasis: true },
                          { label: 'OLS Benchmark', value: `${d.trend} ${yMetric.unit}`, color: '#0f172a' },
                        ]}
                        footnote="Click point to inspect player dossier"
                      />
                    );
                  }}
                />
                <Line
                  type="linear"
                  dataKey="trend"
                  stroke="#0f172a"
                  strokeDasharray="5 4"
                  strokeWidth={1.7}
                  dot={false}
                  isAnimationActive={false}
                />
                <Scatter
                  dataKey="y"
                  className="cursor-pointer"
                  onClick={(entry) => {
                    const payload = entry?.payload as { id?: string } | undefined;
                    if (payload?.id) onSelectPlayer(payload.id);
                  }}
                >
                  {bivariate.points.map((pt) => (
                    <Cell
                      key={pt.id}
                      fill={POS_COLORS[pt.posGroup]}
                      stroke="#ffffff"
                      strokeWidth={0.8}
                      fillOpacity={0.82}
                    />
                  ))}
                </Scatter>
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Fair Value Benchmark Chart: Market Price vs. Estimated Fair Value */}
        <section className="lg:col-span-5 rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-5 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-display font-bold text-[#0f172a]">
                  Market Price vs. Estimated Fair Value
                </h2>
                <p className="text-xs text-[#64748b] mt-0.5">
                  Points above the 45° line signal undervalued transfer targets
                </p>
              </div>
              <ChartInlineLegend
                items={[
                  { label: 'Undervalued', color: '#4d7c0f' },
                  { label: 'Fair', color: '#64748b' },
                  { label: 'Overvalued', color: '#b91c1c' },
                ]}
              />
            </div>

            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={calibrationData} margin={{ top: 10, right: 16, bottom: 20, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
                  <XAxis
                    type="number"
                    dataKey="actual"
                    tick={CHART_AXIS_TICK}
                    tickFormatter={(v) => `£${v}M`}
                    axisLine={{ stroke: CHART_AXIS_STROKE }}
                    tickLine={false}
                    label={{
                      value: 'Observed Market Value (£M)',
                      position: 'insideBottom',
                      offset: -12,
                      fill: '#475569',
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    type="number"
                    dataKey="predicted"
                    tick={CHART_AXIS_TICK}
                    tickFormatter={(v) => `£${v}M`}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                  />
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3', stroke: '#94a3b8' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload[0]) return null;
                      const d = payload[0].payload;
                      return (
                        <InstitutionalTooltip
                          title={d.name}
                          subtitle={`${d.club} · ${d.pos}`}
                          rows={[
                            { label: 'Market Value', value: formatGBPCompact(d.actual) },
                            { label: 'Fair Value', value: formatGBPCompact(d.predicted), color: '#4d7c0f', emphasis: true },
                            {
                              label: 'Valuation Gap',
                              value: `${d.residualGBP >= 0 ? '+' : ''}£${d.residualGBP.toFixed(1)}M (${d.residualPct >= 0 ? '+' : ''}${d.residualPct.toFixed(1)}%)`,
                              tone: d.residualGBP >= 0 ? 'positive' : 'negative',
                              emphasis: true,
                            },
                          ]}
                          footnote={`Signal: ${d.signal} · Click to inspect dossier`}
                        />
                      );
                    }}
                  />
                  <Line
                    type="linear"
                    dataKey="parity"
                    stroke="#0f172a"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Scatter
                    dataKey="predicted"
                    className="cursor-pointer"
                    onClick={(entry) => {
                      const payload = entry?.payload as { id?: string } | undefined;
                      if (payload?.id) onSelectPlayer(payload.id);
                    }}
                  >
                    {calibrationData.map((pt) => (
                      <Cell
                        key={pt.id}
                        fill={
                          pt.signal === 'Undervalued'
                            ? '#4d7c0f'
                            : pt.signal === 'Overvalued'
                            ? '#b91c1c'
                            : '#64748b'
                        }
                        stroke="#ffffff"
                        strokeWidth={0.8}
                        fillOpacity={0.84}
                      />
                    ))}
                  </Scatter>
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="pt-3 mt-2 border-t border-[#eef1f5] grid grid-cols-3 gap-2 text-center font-mono tabular-nums text-xs">
            <div>
              <span className="font-sans text-[11px] text-[#64748b] block">Undervalued</span>
              <span className="font-bold text-[#4d7c0f]">{signalCounts.undervalued.toLocaleString()}</span>
            </div>
            <div>
              <span className="font-sans text-[11px] text-[#64748b] block">Fair Value</span>
              <span className="font-bold text-[#0f172a]">{signalCounts.fair.toLocaleString()}</span>
            </div>
            <div>
              <span className="font-sans text-[11px] text-[#64748b] block">Overvalued</span>
              <span className="font-bold text-[#b91c1c]">{signalCounts.overvalued.toLocaleString()}</span>
            </div>
          </div>
        </section>
      </div>

      {/* Row 3: English Pyramid Capital Architecture + Positional Capital Allocation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-5">
          <h2 className="text-sm font-display font-bold text-[#0f172a]">
            Market Capitalization by League Tier
          </h2>
          <p className="text-xs text-[#64748b] mt-0.5 mb-4">
            Aggregate squad valuation (£M) across all 12 divisions (England, Spain, France &amp; Germany)
          </p>
          <div className="h-[370px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tierSummary} layout="vertical" margin={{ top: 4, right: 64, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} horizontal={false} />
                <XAxis
                  type="number"
                  tick={CHART_AXIS_TICK}
                  tickFormatter={(v) => `£${v}M`}
                  axisLine={{ stroke: CHART_AXIS_STROKE }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="shortName"
                  width={106}
                  tick={CHART_LABEL_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload[0]) return null;
                    const d = payload[0].payload;
                    return (
                      <InstitutionalTooltip
                        title={d.tier}
                        subtitle={`${d.count.toLocaleString()} registered players`}
                        rows={[
                          { label: 'Total Market Cap', value: `£${d.totalCap.toLocaleString()}M`, color: '#4d7c0f', emphasis: true },
                          { label: 'Mean Player Value', value: `£${d.meanValue.toFixed(2)}M` },
                          { label: 'Median Player Value', value: `£${d.medianValue.toFixed(2)}M` },
                          { label: 'Average Weekly Wage', value: `£${d.avgWageK.toFixed(1)}K` },
                        ]}
                      />
                    );
                  }}
                />
                <Bar dataKey="totalCap" radius={[0, 5, 5, 0]} barSize={16}>
                  {tierSummary.map((t, idx) => (
                    <Cell
                      key={t.tier}
                      fill={
                        [
                          '#4d7c0f',
                          '#ea580c',
                          '#dc2626',
                          '#0284c7',
                          '#1d4ed8',
                          '#d97706',
                          '#b91c1c',
                          '#0d9488',
                          '#475569',
                          '#e11d48',
                          '#6366f1',
                          '#94a3b8',
                        ][idx % 12]
                      }
                    />
                  ))}
                  <LabelList
                    dataKey="totalCap"
                    position="right"
                    formatter={(v: unknown) => `£${Math.round(Number(v)).toLocaleString()}M`}
                    style={{
                      fill: '#0f172a',
                      fontSize: 11,
                      fontWeight: 600,
                      fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
                    }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-6 rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-display font-bold text-[#0f172a]">Positional Capital Allocation</h2>
            <p className="text-xs text-[#64748b] mt-0.5 mb-4">
              Market value density, average age, and weekly payroll by tactical unit
              {tierFilter !== 'ALL' ? ` (${tierFilter})` : ''}
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#e4e7ec] text-[#6b7280]">
                    <th className="text-left py-2 font-semibold">Unit</th>
                    <th className="text-right py-2 font-semibold">Count</th>
                    <th className="text-right py-2 font-semibold">Total Cap</th>
                    <th className="text-right py-2 font-semibold">Mean</th>
                    <th className="text-right py-2 font-semibold">Avg Age</th>
                    <th className="text-right py-2 font-semibold">Avg Wage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1f5] font-mono tabular-nums">
                  {posSummary.map((row) => (
                    <tr key={row.group} className="hover:bg-[#f8fafc]">
                      <td className="py-2.5 font-sans font-semibold text-[#0f172a] flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                          style={{ backgroundColor: POS_COLORS[row.group] }}
                        />
                        {row.group}
                      </td>
                      <td className="py-2.5 text-right text-[#475569]">{row.count.toLocaleString()}</td>
                      <td className="py-2.5 text-right text-[#0f172a] font-semibold">
                        £{row.totalValue.toLocaleString('en-GB', { maximumFractionDigits: 1 })}M
                      </td>
                      <td className="py-2.5 text-right text-[#475569]">£{row.avgValue.toFixed(2)}M</td>
                      <td className="py-2.5 text-right text-[#475569]">{row.avgAge.toFixed(1)}</td>
                      <td className="py-2.5 text-right text-[#475569]">£{row.avgWageK}K</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[#eef1f5] text-xs text-[#64748b] leading-relaxed">
            Insight: Attackers and central midfielders drive the highest valuation variance due to npxG/90 and xAG/90 premiums, while defenders retain steadier contract-weighted equity across tiers.
          </div>
        </section>
      </div>

      {/* Row 4: Interactive Metric Correlation Matrix Heatmap */}
      <section className="rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_1px_3px_rgba(16,18,22,0.03)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-display font-bold text-[#0f172a]">
              Feature Correlation Matrix (Pearson r)
            </h2>
            <p className="text-xs text-[#64748b] mt-0.5">
              Click any cell to load that metric pair directly into the Bivariate Explorer above
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono text-[#64748b]">
            <span>-1.0 Inverse</span>
            <div className="w-24 h-2 rounded-full bg-gradient-to-r from-[#b91c1c] via-[#f1f5f9] to-[#4d7c0f] border border-[#e2e8f0]" />
            <span>+1.0 Positive</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[11px] font-mono tabular-nums">
            <thead>
              <tr>
                <th className="p-2 text-left text-[#64748b] font-sans font-semibold">Metric</th>
                {corrMatrix.defs.map((d) => (
                  <th key={d.id} className="p-2 text-center text-[#334155] font-semibold whitespace-nowrap">
                    {d.shortLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {corrMatrix.defs.map((rowDef, rIdx) => (
                <tr key={rowDef.id}>
                  <td className="p-2 text-[#334155] font-sans font-medium whitespace-nowrap border-t border-[#eef1f5]">
                    {rowDef.label}
                  </td>
                  {corrMatrix.matrix[rIdx].map((val, cIdx) => {
                    const colDef = corrMatrix.defs[cIdx];
                    const isDiag = rIdx === cIdx;
                    const isStrong = !isDiag && Math.abs(val) >= 0.52;
                    return (
                      <td
                        key={`${rowDef.id}-${cIdx}`}
                        onClick={() => {
                          if (!isDiag) {
                            setXMetricId(colDef.id);
                            setYMetricId(rowDef.id);
                          }
                        }}
                        title={
                          isDiag
                            ? `${rowDef.label} (1.00)`
                            : `Click to plot ${colDef.label} vs ${rowDef.label} (r = ${val.toFixed(2)})`
                        }
                        style={{ backgroundColor: isDiag ? '#f1f5f9' : corrCellBg(val) }}
                        className={`p-2 text-center border border-white font-semibold transition-opacity ${
                          isDiag
                            ? 'text-[#94a3b8]'
                            : `cursor-pointer hover:opacity-85 ${isStrong ? 'text-white' : 'text-[#0f172a]'}`
                        }`}
                      >
                        {val.toFixed(2)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
