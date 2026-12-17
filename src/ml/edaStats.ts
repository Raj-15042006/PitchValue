import { PlayerRecord, PositionGroup } from '../types/player';

export interface DescriptiveStats {
  count: number;
  mean: number;
  median: number;
  stdDev: number;
  min: number;
  max: number;
  q1: number;
  q3: number;
  iqr: number;
  skewness: number;
  totalSum: number;
}

export function computeDescriptiveStats(values: number[]): DescriptiveStats {
  if (values.length === 0) {
    return { count: 0, mean: 0, median: 0, stdDev: 0, min: 0, max: 0, q1: 0, q3: 0, iqr: 0, skewness: 0, totalSum: 0 };
  }

  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const totalSum = sorted.reduce((a, b) => a + b, 0);
  const mean = totalSum / n;

  const percentile = (p: number) => {
    const idx = (n - 1) * p;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  };

  const median = percentile(0.5);
  const q1 = percentile(0.25);
  const q3 = percentile(0.75);
  const variance = sorted.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / n;
  const stdDev = Math.sqrt(variance);
  const m3 = sorted.reduce((acc, v) => acc + Math.pow(v - mean, 3), 0) / n;
  const skewness = stdDev > 1e-6 ? m3 / Math.pow(stdDev, 3) : 0;

  return {
    count: n,
    mean: Number(mean.toFixed(2)),
    median: Number(median.toFixed(2)),
    stdDev: Number(stdDev.toFixed(2)),
    min: Number(sorted[0].toFixed(2)),
    max: Number(sorted[n - 1].toFixed(2)),
    q1: Number(q1.toFixed(2)),
    q3: Number(q3.toFixed(2)),
    iqr: Number((q3 - q1).toFixed(2)),
    skewness: Number(skewness.toFixed(2)),
    totalSum: Number(totalSum.toFixed(1)),
  };
}

export function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  return den > 1e-9 ? Number((num / den).toFixed(2)) : 0;
}

export function computeLinearRegression(xs: number[], ys: number[]): {
  slope: number;
  intercept: number;
  r: number;
  r2: number;
} {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return { slope: 0, intercept: 0, r: 0, r2: 0 };
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += Math.pow(xs[i] - meanX, 2);
  }
  const slope = den > 1e-9 ? num / den : 0;
  const intercept = meanY - slope * meanX;
  const r = pearsonCorrelation(xs, ys);
  return {
    slope: Number(slope.toFixed(3)),
    intercept: Number(intercept.toFixed(3)),
    r,
    r2: Number((r * r).toFixed(3)),
  };
}

export interface EDAMetricDef {
  id: string;
  label: string;
  shortLabel: string;
  unit: string;
  extract: (p: PlayerRecord) => number;
}

export const EDA_METRICS: EDAMetricDef[] = [
  { id: 'marketValue', label: 'Market Value', shortLabel: 'Value', unit: '£M', extract: (p) => p.marketValue },
  {
    id: 'change12mPct',
    label: '12-Mo Price Change',
    shortLabel: '12m %',
    unit: '%',
    extract: (p) => {
      const start = p.priceHistory[0]?.marketValue ?? p.marketValue;
      return Number((((p.marketValue - start) / Math.max(start, 0.5)) * 100).toFixed(1));
    },
  },
  { id: 'age', label: 'Age', shortLabel: 'Age', unit: 'yrs', extract: (p) => p.age },
  { id: 'overall', label: 'Performance Index', shortLabel: 'OVR', unit: 'pts', extract: (p) => p.overall },
  { id: 'contractMonths', label: 'Contract Left', shortLabel: 'Contr', unit: 'mo', extract: (p) => p.contractMonths },
  { id: 'wageWeekly', label: 'Weekly Wage', shortLabel: 'Wage', unit: '£k', extract: (p) => Number((p.wageWeekly / 1000).toFixed(1)) },
  { id: 'npxgPer90', label: 'npxG / 90', shortLabel: 'npxG', unit: '/90', extract: (p) => p.fbref.npxgPer90 },
  { id: 'xagPer90', label: 'xAG / 90', shortLabel: 'xAG', unit: '/90', extract: (p) => p.fbref.xagPer90 },
  { id: 'scaPer90', label: 'SCA / 90', shortLabel: 'SCA', unit: '/90', extract: (p) => p.fbref.scaPer90 },
  { id: 'prgPPer90', label: 'Prog. Passes / 90', shortLabel: 'PrgP', unit: '/90', extract: (p) => p.fbref.prgPPer90 },
  { id: 'prgCPer90', label: 'Prog. Carries / 90', shortLabel: 'PrgC', unit: '/90', extract: (p) => p.fbref.prgCPer90 },
  { id: 'tklIntPer90', label: 'Tackles+Int / 90', shortLabel: 'Tkl+Int', unit: '/90', extract: (p) => p.fbref.tklIntPer90 },
  { id: 'nineties', label: '90s Played', shortLabel: '90s', unit: '90s', extract: (p) => p.fbref.nineties },
];

export function computeCorrelationMatrix(players: PlayerRecord[], metricIds: string[]) {
  const defs = metricIds
    .map((id) => EDA_METRICS.find((m) => m.id === id))
    .filter((d): d is EDAMetricDef => Boolean(d));

  const vectors = defs.map((d) => players.map((p) => d.extract(p)));
  const matrix = defs.map((_, i) => defs.map((_, j) => pearsonCorrelation(vectors[i], vectors[j])));
  return { defs, matrix };
}

export function computePriceHistogram(players: PlayerRecord[]) {
  const bins = [
    { range: '<£0.5M', min: 0, max: 0.5, count: 0, totalCap: 0, avgAge: 0, topPlayers: [] as Array<{ name: string; mv: number }> },
    { range: '£0.5–1M', min: 0.5, max: 1, count: 0, totalCap: 0, avgAge: 0, topPlayers: [] as Array<{ name: string; mv: number }> },
    { range: '£1–3M', min: 1, max: 3, count: 0, totalCap: 0, avgAge: 0, topPlayers: [] as Array<{ name: string; mv: number }> },
    { range: '£3–8M', min: 3, max: 8, count: 0, totalCap: 0, avgAge: 0, topPlayers: [] as Array<{ name: string; mv: number }> },
    { range: '£8–20M', min: 8, max: 20, count: 0, totalCap: 0, avgAge: 0, topPlayers: [] as Array<{ name: string; mv: number }> },
    { range: '£20–45M', min: 20, max: 45, count: 0, totalCap: 0, avgAge: 0, topPlayers: [] as Array<{ name: string; mv: number }> },
    { range: '£45M+', min: 45, max: 9999, count: 0, totalCap: 0, avgAge: 0, topPlayers: [] as Array<{ name: string; mv: number }> },
  ];

  for (const p of players) {
    const b = bins.find((bin) => p.marketValue >= bin.min && p.marketValue < bin.max) ?? bins[bins.length - 1];
    b.count += 1;
    b.totalCap += p.marketValue;
    b.avgAge += p.age;
    b.topPlayers.push({ name: p.fullName, mv: p.marketValue });
  }

  return bins.map((b) => {
    const sortedTop = [...b.topPlayers].sort((a, b2) => b2.mv - a.mv);
    const preview = sortedTop.slice(0, 4).map((x) => x.name).join(', ');
    const remainder = Math.max(0, b.count - 4);
    return {
      range: b.range,
      count: b.count,
      totalCap: Number(b.totalCap.toFixed(1)),
      avgAge: b.count > 0 ? Number((b.avgAge / b.count).toFixed(1)) : 0,
      players: remainder > 0 ? `${preview} +${remainder.toLocaleString()} more` : preview,
    };
  });
}

export function computeLeagueTierSummary(players: PlayerRecord[]) {
  const tiers = [
    { tier: 'Premier League', shortName: 'Premier League' },
    { tier: 'La Liga', shortName: 'La Liga' },
    { tier: 'Bundesliga', shortName: 'Bundesliga' },
    { tier: 'Ligue 1', shortName: 'Ligue 1' },
    { tier: 'EFL Championship', shortName: 'Championship' },
    { tier: 'Segunda División', shortName: 'Segunda Div.' },
    { tier: '2. Bundesliga', shortName: '2. Bundesliga' },
    { tier: 'Ligue 2', shortName: 'Ligue 2' },
    { tier: 'EFL League One', shortName: 'League One' },
    { tier: '3. Liga', shortName: '3. Liga' },
    { tier: 'National (Ligue 3)', shortName: 'National (L3)' },
    { tier: 'EFL League Two', shortName: 'League Two' },
  ] as const;

  return tiers.map(({ tier, shortName }) => {
    const subset = players.filter((p) => p.league === tier);
    const stats = computeDescriptiveStats(subset.map((p) => p.marketValue));
    const avgAge = subset.length > 0 ? Number((subset.reduce((a, p) => a + p.age, 0) / subset.length).toFixed(1)) : 0;
    const avgWageK = subset.length > 0 ? Number((subset.reduce((a, p) => a + p.wageWeekly, 0) / subset.length / 1000).toFixed(1)) : 0;
    return {
      tier,
      shortName,
      count: subset.length,
      totalCap: stats.totalSum,
      meanValue: stats.mean,
      medianValue: stats.median,
      avgAge,
      avgWageK,
    };
  });
}

export function computePositionalSummary(players: PlayerRecord[]) {
  const groups: PositionGroup[] = ['ATT', 'MID', 'DEF', 'GK'];
  return groups.map((group) => {
    const subset = players.filter((p) => p.posGroup === group);
    const values = subset.map((p) => p.marketValue);
    const stats = computeDescriptiveStats(values);
    const avgAge = subset.length > 0 ? Number((subset.reduce((a, p) => a + p.age, 0) / subset.length).toFixed(1)) : 0;
    const avgWage =
      subset.length > 0 ? Math.round(subset.reduce((a, p) => a + p.wageWeekly, 0) / subset.length / 1000) : 0;
    return {
      group,
      count: subset.length,
      totalValue: stats.totalSum,
      avgValue: stats.mean,
      medianValue: stats.median,
      avgAge,
      avgWageK: avgWage,
    };
  });
}

export function computePercentileRank(playerValue: number, peerValues: number[]): number {
  if (peerValues.length <= 1) return 50;
  let below = 0;
  let equal = 0;
  for (const v of peerValues) {
    if (v < playerValue) below++;
    else if (v === playerValue) equal++;
  }
  const pct = ((below + 0.5 * equal) / peerValues.length) * 100;
  return Math.max(1, Math.min(99, Math.round(pct)));
}

export function formatGBPCompact(millions: number): string {
  if (millions >= 1) {
    return `£${millions.toFixed(1)}M`;
  }
  return `£${Math.round(millions * 1000)}K`;
}

export function formatGBPFull(millions: number): string {
  const full = Math.round(millions * 1_000_000);
  return `£${full.toLocaleString('en-GB')}`;
}

export function formatWageCompact(weekly: number): string {
  if (weekly >= 1000) {
    const k = weekly / 1000;
    return Number.isInteger(k) ? `£${k}K` : `£${k.toFixed(1)}K`;
  }
  return `£${weekly}`;
}

export function formatWageFull(weekly: number): string {
  return `£${weekly.toLocaleString('en-GB')} p/w`;
}

export function formatContractShort(months: number): string {
  const yrs = Math.floor(months / 12);
  const rem = months % 12;
  if (yrs <= 0) return `${rem}m`;
  if (rem === 0) return `${yrs}y`;
  return `${yrs}y ${rem}m`;
}

export function formatContractLong(months: number): string {
  const yrs = Math.floor(months / 12);
  const rem = months % 12;
  if (yrs <= 0) return `${rem}mth`;
  if (rem === 0) return `${yrs}yr`;
  return `${yrs}yr ${rem}mth`;
}
