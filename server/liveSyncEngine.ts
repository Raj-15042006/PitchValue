import fs from 'node:fs';
import net from 'node:net';
import type { Response } from 'express';

const ENRICHMENT_CACHE_PATH = '/tmp/pitchvalue_live_enrichment_v1.json';
const FX_CACHE_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const ENRICHMENT_TTL_MS = 1000 * 60 * 90; // 90 minutes per player before background re-sync
const TM_MIN_INTERVAL_MS = 1850; // Strictly < 2 req / 3s to respect Transfermarkt API limits
const FBREF_BACKOFF_MS = 1000 * 60 * 30; // 30m cooldown if direct FBref returns Cloudflare 403
const MAX_SSE_CLIENTS = 100;

export interface LiveEnrichmentRecord {
  espnId: string;
  tmId?: string;
  fbrefUrl?: string;
  photoUrl?: string;
  liveMarketValueGbp?: number;
  tmUpdatedAt?: string;
  livePriceHistory?: Array<{ month: string; marketValue: number; mlPredicted: number }>;
  liveStats?: {
    mp?: number;
    starts?: number;
    minutes?: number;
    goals?: number;
    assists?: number;
    xg?: number;
    xa?: number;
    shots?: number;
    shotsOnTarget?: number;
    scaPer90?: number;
    prgPPer90?: number;
    prgCPer90?: number;
    tklIntPer90?: number;
    passCmpPct?: number;
    touchesAttPenPer90?: number;
    succTakeOnsPer90?: number;
    savePct?: number;
  };
  source: string;
  lastSyncedAt: number;
}

export interface LiveSyncStatus {
  running: boolean;
  fbrefMode: 'gateway' | 'direct' | 'hybrid-fallback';
  lastStatsTickAt: number | null;
  lastFullSyncAt: number | null;
  lastPlayerSyncAt: number | null;
  enrichedPlayersCount: number;
  queueLength: number;
  activeFixturesCount: number;
  eurToGbpRate: number;
  connectedStreams: number;
}

interface PlayerPatchPayload {
  id: string;
  espnId: string;
  photoUrl?: string;
  clubLogoUrl?: string;
  marketValue: number;
  askingPrice: number;
  overall: number;
  form: string;
  sourceTag: string;
  fbref: Record<string, unknown>;
  priceHistory: Array<{ month: string; marketValue: number; mlPredicted: number }>;
  personal?: { fbrefUrl?: string };
  careerHistory?: any[];
}

export interface SyncHostHooks {
  getPlayers: () => any[];
  getDatasetTimestamp: () => number | null;
  rebuildDatasetPayload: () => void;
  runFullDatasetRefresh: () => Promise<void>;
  fetchFplLookup: () => Promise<Map<string, any>>;
  normalizeName: (name: string) => string;
}

const sseClients = new Set<Response>();
const enrichmentMap = new Map<string, LiveEnrichmentRecord>();
const priorityQueue: string[] = [];
const prioritySet = new Set<string>();
const hydratedTmClubs = new Set<string>();

let eurToGbpRate = 0.84;
let eurRateFetchedAt = 0;
let lastTmCallAt = 0;
let tmBackoffUntil = 0;
let fbrefDirectBlockedUntil = 0;
let enrichmentSaveTimer: NodeJS.Timeout | null = null;
let rebuildTimer: NodeJS.Timeout | null = null;
let tickInFlight = false;
let rotationCursor = 0;

let syncStatus: LiveSyncStatus = {
  running: false,
  fbrefMode: 'hybrid-fallback',
  lastStatsTickAt: null,
  lastFullSyncAt: null,
  lastPlayerSyncAt: null,
  enrichedPlayersCount: 0,
  queueLength: 0,
  activeFixturesCount: 0,
  eurToGbpRate: 0.84,
  connectedStreams: 0,
};

function isPrivateOrLocalIp(host: string): boolean {
  const clean = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    clean === 'localhost' ||
    clean.endsWith('.localhost') ||
    clean.endsWith('.local') ||
    clean === '0.0.0.0' ||
    clean === '::1'
  ) {
    return true;
  }
  const ipVer = net.isIP(clean);
  if (ipVer === 4) {
    const parts = clean.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
  }
  if (ipVer === 6) {
    if (clean === '::1' || clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

function validateExternalGatewayUrl(rawUrl: string | undefined): URL | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (isPrivateOrLocalIp(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function sanitizeFbrefProfileUrl(rawUrl: string | undefined, fallbackName: string): string {
  const fallback = `https://fbref.com/en/search/search.fcgi?search=${encodeURIComponent(fallbackName)}`;
  if (!rawUrl) return fallback;
  try {
    const u = new URL(rawUrl);
    if (u.protocol === 'https:' && (u.hostname === 'fbref.com' || u.hostname === 'www.fbref.com')) {
      return u.toString();
    }
  } catch {
    // Fallback cleanly
  }
  return fallback;
}

export function sanitizeHttpsImageUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  try {
    const normalized = trimmed.startsWith('http://') ? trimmed.replace(/^http:\/\//, 'https://') : trimmed;
    const u = new URL(normalized);
    if (u.protocol !== 'https:') return undefined;
    if (isPrivateOrLocalIp(u.hostname)) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

export function loadEnrichmentCacheFromDisk(): void {
  try {
    if (!fs.existsSync(ENRICHMENT_CACHE_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(ENRICHMENT_CACHE_PATH, 'utf-8'));
    if (raw && typeof raw === 'object' && raw.records && typeof raw.records === 'object') {
      for (const [k, v] of Object.entries(raw.records)) {
        if (v && typeof v === 'object' && typeof (v as LiveEnrichmentRecord).espnId === 'string') {
          enrichmentMap.set(k, v as LiveEnrichmentRecord);
        }
      }
      syncStatus.enrichedPlayersCount = enrichmentMap.size;
    }
  } catch {
    // Ignore corrupted enrichment cache and rebuild cleanly
  }
}

function scheduleEnrichmentSave(): void {
  if (enrichmentSaveTimer) return;
  enrichmentSaveTimer = setTimeout(() => {
    enrichmentSaveTimer = null;
    try {
      const obj: Record<string, LiveEnrichmentRecord> = {};
      for (const [k, v] of enrichmentMap.entries()) {
        obj[k] = v;
      }
      fs.writeFileSync(
        ENRICHMENT_CACHE_PATH,
        JSON.stringify({ savedAt: Date.now(), records: obj }),
        { mode: 0o600 }
      );
    } catch {
      // Ignore disk write failure
    }
  }, 5000);
  enrichmentSaveTimer.unref();
}

function scheduleDatasetRebuild(hooks: SyncHostHooks): void {
  if (rebuildTimer) return;
  rebuildTimer = setTimeout(() => {
    rebuildTimer = null;
    hooks.rebuildDatasetPayload();
    broadcastSseEvent('dataset-updated', {
      fetchedAt: hooks.getDatasetTimestamp() ?? Date.now(),
      enrichedPlayersCount: enrichmentMap.size,
    });
  }, 15_000);
  rebuildTimer.unref();
}

export function registerSseClient(res: Response): boolean {
  if (sseClients.size >= MAX_SSE_CLIENTS) {
    return false;
  }
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  sseClients.add(res);
  syncStatus.connectedStreams = sseClients.size;

  const initPayload = JSON.stringify({
    type: 'connected',
    status: getLiveSyncStatus(),
  });
  res.write(`event: status\ndata: ${initPayload}\n\n`);

  const heartbeat = setInterval(() => {
    if (res.writableEnded) {
      clearInterval(heartbeat);
      sseClients.delete(res);
      syncStatus.connectedStreams = sseClients.size;
      return;
    }
    res.write(': heartbeat\n\n');
  }, 25_000);
  heartbeat.unref();

  res.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
    syncStatus.connectedStreams = sseClients.size;
  });

  return true;
}

export function broadcastSseEvent(event: string, data: unknown): void {
  if (sseClients.size === 0) return;
  const serialized = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    if (client.writableEnded) {
      sseClients.delete(client);
      continue;
    }
    try {
      client.write(serialized);
    } catch {
      sseClients.delete(client);
    }
  }
  syncStatus.connectedStreams = sseClients.size;
}

async function refreshEurToGbpRate(): Promise<number> {
  if (Date.now() - eurRateFetchedAt < FX_CACHE_TTL_MS) {
    return eurToGbpRate;
  }
  try {
    const res = await fetch('https://api.frankfurter.app/latest?from=EUR&to=GBP', {
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const json: any = await res.json();
      const rate = Number(json?.rates?.GBP);
      if (Number.isFinite(rate) && rate > 0.65 && rate < 1.15) {
        eurToGbpRate = rate;
        eurRateFetchedAt = Date.now();
        syncStatus.eurToGbpRate = Number(rate.toFixed(4));
      }
    }
  } catch {
    // Keep existing FX rate fallback
  }
  return eurToGbpRate;
}

/**
 * Unwraps FBref HTML comment-hidden tables and extracts standard/shooting/passing/defense stats
 * whenever direct FBref HTML or a configured FBref gateway responds with HTML.
 */
function parseFbrefStatsFromHtml(html: string): {
  fbrefUrl?: string;
  stats?: LiveEnrichmentRecord['liveStats'];
} {
  const unwrapped = html.replace(/<!--/g, '').replace(/-->/g, '');
  const canonicalMatch = unwrapped.match(/<link[^>]+rel="canonical"[^>]+href="(https:\/\/fbref\.com\/en\/players\/[^"]+)"/i);
  const fbrefUrl = canonicalMatch?.[1];

  // Parse first scouting summary table or standard domestic league table row
  const tableMatch =
    unwrapped.match(/<table[^>]+id="stats_standard_dom_lg"[^>]*>([\s\S]*?)<\/table>/i) ||
    unwrapped.match(/<table[^>]+id="stats_standard_ks"[^>]*>([\s\S]*?)<\/table>/i);
  if (!tableMatch) {
    return { fbrefUrl };
  }

  const tbodyMatch = tableMatch[1].match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/i);
  if (!tbodyMatch) {
    return { fbrefUrl };
  }

  const rows = tbodyMatch[1].match(/<tr[^>]*>([\s\S]*?)<\/tr>/gi) || [];
  const latestRow = rows.filter((r) => !r.includes('class="spacer') && !r.includes('thead')).pop();
  if (!latestRow) {
    return { fbrefUrl };
  }

  const readStat = (statName: string): number | undefined => {
    const re = new RegExp(`data-stat="${statName}"[^>]*>([^<]*)<`, 'i');
    const m = latestRow.match(re);
    if (!m) return undefined;
    const cleaned = m[1].replace(/,/g, '').trim();
    if (!cleaned) return undefined;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : undefined;
  };

  const mp = readStat('games');
  const starts = readStat('games_starts');
  const minutes = readStat('minutes');
  const goals = readStat('goals');
  const assists = readStat('assists');
  const xg = readStat('xg');
  const xa = readStat('xg_assist');
  const prgC = readStat('progressive_carries');
  const prgP = readStat('progressive_passes');
  const nineties = minutes && minutes > 0 ? minutes / 90 : 0;

  return {
    fbrefUrl,
    stats: {
      mp,
      starts,
      minutes,
      goals,
      assists,
      xg,
      xa,
      prgCPer90: nineties >= 1 && prgC !== undefined ? Number((prgC / nineties).toFixed(2)) : undefined,
      prgPPer90: nineties >= 1 && prgP !== undefined ? Number((prgP / nineties).toFixed(2)) : undefined,
    },
  };
}

/**
 * Fetches FBref scouting stats either via a configured FBREF_API_URL gateway (server env var)
 * or direct FBref endpoint when not Cloudflare-challenged.
 */
async function fetchFbrefStatsForPlayer(
  fullName: string,
  clubName: string
): Promise<{ fbrefUrl?: string; stats?: LiveEnrichmentRecord['liveStats']; via: 'gateway' | 'direct' | 'blocked' }> {
  const gatewayUrl = validateExternalGatewayUrl(process.env.FBREF_API_URL);
  if (gatewayUrl) {
    syncStatus.fbrefMode = 'gateway';
    try {
      const target = new URL('/player', gatewayUrl);
      target.searchParams.set('name', fullName);
      target.searchParams.set('club', clubName);
      const headers: Record<string, string> = {
        Accept: 'application/json, text/html',
      };
      if (process.env.FBREF_API_KEY) {
        headers.Authorization = `Bearer ${process.env.FBREF_API_KEY}`;
      }
      const res = await fetch(target.toString(), {
        headers,
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data: any = await res.json();
          if (data && typeof data === 'object') {
            return {
              fbrefUrl: typeof data.fbrefUrl === 'string' ? data.fbrefUrl : undefined,
              stats: data.stats || undefined,
              via: 'gateway',
            };
          }
        } else {
          const html = await res.text();
          const parsed = parseFbrefStatsFromHtml(html);
          if (parsed.stats || parsed.fbrefUrl) {
            return { ...parsed, via: 'gateway' };
          }
        }
      }
    } catch {
      // Fall through gracefully
    }
  }

  if (Date.now() < fbrefDirectBlockedUntil) {
    return { via: 'blocked' };
  }

  try {
    const searchUrl = `https://fbref.com/en/search/search.fcgi?search=${encodeURIComponent(fullName)}`;
    const res = await fetch(searchUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (res.status === 403 || res.status === 429) {
      fbrefDirectBlockedUntil = Date.now() + FBREF_BACKOFF_MS;
      syncStatus.fbrefMode = gatewayUrl ? 'gateway' : 'hybrid-fallback';
      return { via: 'blocked' };
    }
    if (res.ok) {
      const html = await res.text();
      if (html.includes('Just a moment...') || html.includes('cf-browser-verification')) {
        fbrefDirectBlockedUntil = Date.now() + FBREF_BACKOFF_MS;
        return { via: 'blocked' };
      }
      syncStatus.fbrefMode = 'direct';
      const parsed = parseFbrefStatsFromHtml(html);
      return { ...parsed, via: 'direct' };
    }
  } catch {
    fbrefDirectBlockedUntil = Date.now() + 1000 * 60 * 5;
  }
  return { via: 'blocked' };
}

async function throttledTmFetchJson(url: string): Promise<any | null> {
  const now = Date.now();
  if (now < tmBackoffUntil) return null;

  const waitMs = Math.max(0, lastTmCallAt + TM_MIN_INTERVAL_MS - now);
  if (waitMs > 0) {
    await new Promise((r) => setTimeout(r, waitMs));
  }
  lastTmCallAt = Date.now();

  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });
    if (res.status === 429) {
      tmBackoffUntil = Date.now() + 12_000;
      return null;
    }
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function clubNamesLooselyMatch(a: string, b: string): boolean {
  const clean = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\b(fc|cf|afc|sc|sv|vfl|vfb|tsg|rc|og|as|us|ac|cd|ud|sd|rcd|real|club|football|1\.|04|05|98|1846|1924|1929)\b/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const ca = clean(a);
  const cb = clean(b);
  if (!ca || !cb) return false;
  if (ca.includes(cb) || cb.includes(ca)) return true;
  const tokensA = ca.split(' ').filter((t) => t.length >= 3);
  const tokensB = cb.split(' ').filter((t) => t.length >= 3);
  return tokensA.some((t) => tokensB.includes(t));
}

function rebuildMonthlyPriceHistory(
  currentValGbp: number,
  tmHistory: Array<{ date?: string; marketValue?: number }> | undefined,
  fxRate: number,
  existingHistory: Array<{ month: string; marketValue: number; mlPredicted: number }>
) {
  if (!Array.isArray(tmHistory) || tmHistory.length === 0) {
    return existingHistory.map((pt, idx) =>
      idx === existingHistory.length - 1
        ? { ...pt, marketValue: currentValGbp }
        : pt
    );
  }
  const sorted = tmHistory
    .filter((h) => typeof h.marketValue === 'number' && h.marketValue > 0 && typeof h.date === 'string')
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const monthCodes = [
    { label: 'Jan 26', iso: '2026-01-31' },
    { label: 'Feb 26', iso: '2026-02-28' },
    { label: 'Mar 26', iso: '2026-03-31' },
    { label: 'Apr 26', iso: '2026-04-30' },
    { label: 'May 26', iso: '2026-05-31' },
    { label: 'Jun 26', iso: '2026-06-30' },
    { label: 'Jul 26', iso: '2026-07-31' },
    { label: 'Aug 26', iso: '2026-08-31' },
    { label: 'Sep 26', iso: '2026-09-30' },
    { label: 'Oct 26', iso: '2026-10-31' },
    { label: 'Nov 26', iso: '2026-11-30' },
    { label: 'Dec 26', iso: '2026-12-31' },
  ];

  return monthCodes.map(({ label, iso }, idx) => {
    if (idx === monthCodes.length - 1) {
      return {
        month: label,
        marketValue: currentValGbp,
        mlPredicted: existingHistory[idx]?.mlPredicted ?? currentValGbp,
      };
    }
    let valEur = sorted[0]?.marketValue ?? 0;
    for (const h of sorted) {
      if (String(h.date) <= iso) valEur = Number(h.marketValue);
    }
    const gbp = valEur > 0 ? Number(Math.max(0.06, (valEur / 1_000_000) * fxRate).toFixed(2)) : existingHistory[idx]?.marketValue ?? currentValGbp;
    return {
      month: label,
      marketValue: gbp,
      mlPredicted: existingHistory[idx]?.mlPredicted ?? gbp,
    };
  });
}

function applyEnrichmentToPlayer(player: any, rec: LiveEnrichmentRecord): PlayerPatchPayload {
  const nextFbref = { ...player.fbref };
  const stats = rec.liveStats;
  if (stats) {
    if (typeof stats.mp === 'number' && stats.mp > nextFbref.mp) nextFbref.mp = stats.mp;
    if (typeof stats.starts === 'number' && stats.starts > nextFbref.starts) nextFbref.starts = stats.starts;
    if (typeof stats.minutes === 'number' && stats.minutes > nextFbref.minutes) {
      nextFbref.minutes = stats.minutes;
      nextFbref.nineties = Number((stats.minutes / 90).toFixed(1));
    }
    const denom90 = Math.max(nextFbref.nineties || 1, 1);
    if (nextFbref.minutes >= 90) {
      if (typeof stats.goals === 'number') {
        nextFbref.glsPer90 = Number((stats.goals / denom90).toFixed(2));
      }
      if (typeof stats.assists === 'number') {
        nextFbref.astPer90 = Number((stats.assists / denom90).toFixed(2));
      }
      if (typeof stats.xg === 'number' && stats.xg > 0) {
        nextFbref.xgPer90 = Number((stats.xg / denom90).toFixed(2));
        nextFbref.npxgPer90 = Number((nextFbref.xgPer90 * 0.88).toFixed(2));
      }
      if (typeof stats.xa === 'number' && stats.xa > 0) {
        nextFbref.xagPer90 = Number((stats.xa / denom90).toFixed(2));
        nextFbref.keyPassesPer90 = Number((nextFbref.xagPer90 * 5.8).toFixed(2));
      }
    }
    if (typeof stats.scaPer90 === 'number') nextFbref.scaPer90 = stats.scaPer90;
    if (typeof stats.prgPPer90 === 'number') nextFbref.prgPPer90 = stats.prgPPer90;
    if (typeof stats.prgCPer90 === 'number') nextFbref.prgCPer90 = stats.prgCPer90;
    if (typeof stats.tklIntPer90 === 'number') nextFbref.tklIntPer90 = stats.tklIntPer90;
    if (typeof stats.passCmpPct === 'number') nextFbref.passCmpPct = stats.passCmpPct;
    if (typeof stats.touchesAttPenPer90 === 'number') nextFbref.touchesAttPenPer90 = stats.touchesAttPenPer90;
    if (typeof stats.succTakeOnsPer90 === 'number') nextFbref.succTakeOnsPer90 = stats.succTakeOnsPer90;
    if (typeof stats.savePct === 'number') nextFbref.savePct = stats.savePct;
  }

  let nextMv = player.marketValue;
  if (typeof rec.liveMarketValueGbp === 'number' && rec.liveMarketValueGbp >= 0.05) {
    nextMv = Number(rec.liveMarketValueGbp.toFixed(2));
  }
  const leverage = player.contractMonths <= 12 ? 0.86 : player.contractMonths >= 36 ? 1.15 : 1.05;
  const nextAsking = Number(Math.max(0.06, nextMv * leverage).toFixed(2));

  const nextHistory =
    Array.isArray(rec.livePriceHistory) && rec.livePriceHistory.length === 12
      ? rec.livePriceHistory
      : Array.isArray(player.priceHistory)
      ? player.priceHistory.map((pt: any, idx: number) =>
          idx === player.priceHistory.length - 1 ? { ...pt, marketValue: nextMv } : pt
        )
      : [];

  const goalContrib = Math.round((nextFbref.glsPer90 + nextFbref.astPer90) * nextFbref.nineties);
  const nextForm =
    goalContrib >= 5 || (player.posGroup === 'GK' && (nextFbref.savePct ?? 70) >= 76)
      ? 'Excellent'
      : nextFbref.starts >= 5
      ? 'Good'
      : player.form;

  const baseTag = String(player.sourceTag || 'ESPN').split(' + Live ')[0];
  const nextSourceTag = `${baseTag} + Live ${rec.source}`;

  player.fbref = nextFbref;
  player.marketValue = nextMv;
  player.askingPrice = nextAsking;
  player.priceHistory = nextHistory;
  player.form = nextForm;
  player.sourceTag = nextSourceTag;

  const safePhoto = sanitizeHttpsImageUrl(rec.photoUrl);
  if (safePhoto) {
    player.photoUrl = safePhoto;
  }

  if (rec.fbrefUrl && player.personal) {
    player.personal.fbrefUrl = sanitizeFbrefProfileUrl(rec.fbrefUrl, player.fullName);
  }
  if (Array.isArray(player.careerHistory) && player.careerHistory[0]) {
    player.careerHistory[0] = {
      ...player.careerHistory[0],
      mp: nextFbref.mp,
      starts: nextFbref.starts,
      minutes: nextFbref.minutes,
      nineties: nextFbref.nineties,
      goals: Math.round(nextFbref.glsPer90 * nextFbref.nineties),
      assists: Math.round(nextFbref.astPer90 * nextFbref.nineties),
      xg: Number((nextFbref.xgPer90 * nextFbref.nineties).toFixed(1)),
      npxg: Number((nextFbref.npxgPer90 * nextFbref.nineties).toFixed(1)),
      xag: Number((nextFbref.xagPer90 * nextFbref.nineties).toFixed(1)),
      marketValueGBP: nextMv,
    };
  }

  return {
    id: player.id,
    espnId: player.espnId,
    photoUrl: player.photoUrl,
    clubLogoUrl: player.clubLogoUrl,
    marketValue: player.marketValue,
    askingPrice: player.askingPrice,
    overall: player.overall,
    form: player.form,
    sourceTag: player.sourceTag,
    fbref: player.fbref,
    priceHistory: player.priceHistory,
    personal: player.personal ? { fbrefUrl: player.personal.fbrefUrl } : undefined,
    careerHistory: player.careerHistory,
  };
}

export function applyAllLiveEnrichments(players: any[]): number {
  let applied = 0;
  for (const player of players) {
    const rec = enrichmentMap.get(String(player.espnId || ''));
    if (rec) {
      applyEnrichmentToPlayer(player, rec);
      applied++;
    }
  }
  syncStatus.enrichedPlayersCount = enrichmentMap.size;
  return applied;
}

export function enqueuePriorityPlayerSync(espnId: string): void {
  const clean = String(espnId || '').replace(/^espn-/, '').trim();
  if (!clean || prioritySet.has(clean)) return;
  prioritySet.add(clean);
  priorityQueue.push(clean);
  syncStatus.queueLength = priorityQueue.length;
}

/**
 * Synchronizes a single player on-demand or from the background scheduler against
 * Transfermarkt Live API, ESPN Athlete Stats API, and FBref (direct or configured gateway).
 */
export async function syncSinglePlayerLive(
  espnId: string,
  hooks: SyncHostHooks,
  fetchFullMarketHistory = false
): Promise<{ player: PlayerPatchPayload; enrichment: LiveEnrichmentRecord } | null> {
  const players = hooks.getPlayers();
  const player = players.find((p) => String(p.espnId) === String(espnId));
  if (!player) return null;

  const existing = enrichmentMap.get(espnId);
  const fxRate = await refreshEurToGbpRate();

  const [fbrefRes, espnAthleteRes] = await Promise.all([
    fetchFbrefStatsForPlayer(player.fullName, player.club),
    fetch(
      `https://site.web.api.espn.com/apis/common/v3/sports/soccer/athletes/${encodeURIComponent(espnId)}/stats`,
      { signal: AbortSignal.timeout(6500) }
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);

  // Extract latest current-season stats from ESPN Athlete Stats
  const liveStats: NonNullable<LiveEnrichmentRecord['liveStats']> = {
    ...(existing?.liveStats || {}),
    ...(fbrefRes.stats || {}),
  };

  try {
    const cat = espnAthleteRes?.categories?.[0];
    const labels: string[] = cat?.labels || [];
    const latestRow = Array.isArray(cat?.statistics) ? cat.statistics[0] : null;
    if (latestRow && Array.isArray(latestRow.stats)) {
      const idx = (lbl: string) => labels.indexOf(lbl);
      const num = (lbl: string) => {
        const i = idx(lbl);
        if (i < 0) return undefined;
        const val = Number(latestRow.stats[i]);
        return Number.isFinite(val) ? val : undefined;
      };
      const starts = num('STRT');
      const app = num('APP');
      const g = num('G');
      const a = num('A');
      const sv = num('SV');
      const ga = num('GA');
      if (app !== undefined) liveStats.mp = Math.max(liveStats.mp ?? 0, app);
      if (starts !== undefined) liveStats.starts = Math.max(liveStats.starts ?? 0, starts);
      if (g !== undefined) liveStats.goals = Math.max(liveStats.goals ?? 0, g);
      if (a !== undefined) liveStats.assists = Math.max(liveStats.assists ?? 0, a);
      if (sv !== undefined && ga !== undefined && sv + ga > 0) {
        liveStats.savePct = Number(Math.min(86, Math.max(62, (sv / (sv + ga)) * 100)).toFixed(1));
      }
    }
  } catch {
    // Ignore malformed athlete stats row
  }

  // Transfermarkt Live Market Value, Photo & Current-Season Stats lookup (throttled)
  let tmId = existing?.tmId;
  let tmClubId: string | undefined;
  let photoUrl = sanitizeHttpsImageUrl(existing?.photoUrl || player.photoUrl);
  let liveMarketValueGbp = existing?.liveMarketValueGbp;
  let tmUpdatedAt = existing?.tmUpdatedAt;
  let livePriceHistory = existing?.livePriceHistory;

  if (!tmId) {
    const searchJson = await throttledTmFetchJson(
      `https://transfermarkt-api.fly.dev/players/search/${encodeURIComponent(player.fullName)}`
    );
    const results: any[] = Array.isArray(searchJson?.results) ? searchJson.results : [];
    const matched =
      results.find((r) => r?.club?.name && clubNamesLooselyMatch(String(r.club.name), player.club)) ||
      results.find((r) => Math.abs(Number(r?.age || 0) - player.age) <= 1) ||
      results[0];

    if (matched?.id) {
      tmId = String(matched.id);
      if (matched?.club?.id) tmClubId = String(matched.club.id);
      if (typeof matched.marketValue === 'number' && matched.marketValue > 0) {
        liveMarketValueGbp = Number(Math.max(0.06, (matched.marketValue / 1_000_000) * fxRate).toFixed(2));
      }
      tmUpdatedAt = typeof searchJson?.updatedAt === 'string' ? searchJson.updatedAt : new Date().toISOString();
    }
  }

  // Hydrate real club squad headshots + market values in 1 call if we have tmClubId and haven't hydrated this club yet
  if (tmClubId && !hydratedTmClubs.has(tmClubId)) {
    hydratedTmClubs.add(tmClubId);
    const clubPlayersJson = await throttledTmFetchJson(
      `https://transfermarkt-api.fly.dev/clubs/${encodeURIComponent(tmClubId)}/players`
    );
    const tmSquad: any[] = Array.isArray(clubPlayersJson?.players) ? clubPlayersJson.players : [];
    if (tmSquad.length > 0) {
      const clubMatches = players.filter((p) => clubNamesLooselyMatch(p.club, player.club));
      for (const teammate of clubMatches) {
        const normMate = hooks.normalizeName(teammate.fullName);
        const tmMate = tmSquad.find((m) => hooks.normalizeName(String(m.name || '')) === normMate);
        if (!tmMate) continue;
        const mateImg = sanitizeHttpsImageUrl(tmMate.imageUrl);
        const mateMv =
          typeof tmMate.marketValue === 'number' && tmMate.marketValue > 0
            ? Number(Math.max(0.06, (tmMate.marketValue / 1_000_000) * fxRate).toFixed(2))
            : undefined;
        const mateId = String(teammate.espnId || '');
        if (!mateId) continue;
        const prevMate = enrichmentMap.get(mateId);
        const nextMateRec: LiveEnrichmentRecord = {
          ...(prevMate || { espnId: mateId, source: 'Transfermarkt', lastSyncedAt: Date.now() }),
          tmId: String(tmMate.id || prevMate?.tmId || ''),
          photoUrl: mateImg || prevMate?.photoUrl,
          liveMarketValueGbp: mateMv ?? prevMate?.liveMarketValueGbp,
          lastSyncedAt: Date.now(),
        };
        enrichmentMap.set(mateId, nextMateRec);
        const matePatch = applyEnrichmentToPlayer(teammate, nextMateRec);
        if (mateId === espnId) {
          photoUrl = sanitizeHttpsImageUrl(mateImg) || photoUrl;
          if (mateMv !== undefined) liveMarketValueGbp = mateMv;
        } else {
          broadcastSseEvent('player-updated', { player: matePatch, syncedAt: Date.now() });
        }
      }
    }
  }

  // If still missing photoUrl, fetch player profile portrait (TM profile -> TheSportsDB cutout/thumb fallback)
  if (!photoUrl && tmId) {
    const profileJson = await throttledTmFetchJson(
      `https://transfermarkt-api.fly.dev/players/${encodeURIComponent(tmId)}/profile`
    );
    photoUrl = sanitizeHttpsImageUrl(profileJson?.imageUrl);
  }
  if (!photoUrl) {
    try {
      const tsdbRes = await fetch(
        `https://www.thesportsdb.com/api/v1/json/123/searchplayers.php?p=${encodeURIComponent(player.fullName)}`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (tsdbRes.ok) {
        const tsdbJson: any = await tsdbRes.json();
        const list: any[] = Array.isArray(tsdbJson?.player) ? tsdbJson.player : [];
        const match =
          list.find((x) => x?.strSport === 'Soccer' && x?.strTeam && clubNamesLooselyMatch(String(x.strTeam), player.club)) ||
          list.find((x) => x?.strSport === 'Soccer');
        photoUrl = sanitizeHttpsImageUrl(match?.strCutout || match?.strThumb || match?.strRender);
      }
    } catch {
      // Optional image enrichment fallback
    }
  }

  if (tmId && fetchFullMarketHistory) {
    const [mvJson, tmStatsJson] = await Promise.all([
      throttledTmFetchJson(`https://transfermarkt-api.fly.dev/players/${encodeURIComponent(tmId)}/market_value`),
      throttledTmFetchJson(`https://transfermarkt-api.fly.dev/players/${encodeURIComponent(tmId)}/stats`),
    ]);
    if (mvJson && typeof mvJson.marketValue === 'number' && mvJson.marketValue > 0) {
      liveMarketValueGbp = Number(Math.max(0.06, (mvJson.marketValue / 1_000_000) * fxRate).toFixed(2));
      tmUpdatedAt = typeof mvJson.updatedAt === 'string' ? mvJson.updatedAt : tmUpdatedAt;
      livePriceHistory = rebuildMonthlyPriceHistory(
        liveMarketValueGbp,
        mvJson.marketValueHistory,
        fxRate,
        player.priceHistory || []
      );
    }
    if (tmStatsJson && Array.isArray(tmStatsJson.stats)) {
      const currentRows = tmStatsJson.stats.filter((s: any) => String(s.seasonId) === '2026' || String(s.seasonId) === '2025');
      if (currentRows.length > 0) {
        const totMp = currentRows.reduce((acc: number, s: any) => acc + Number(s.appearances || 0), 0);
        const totMin = currentRows.reduce((acc: number, s: any) => acc + Number(s.minutesPlayed || 0), 0);
        const totG = currentRows.reduce((acc: number, s: any) => acc + Number(s.goals || 0), 0);
        const totA = currentRows.reduce((acc: number, s: any) => acc + Number(s.assists || 0), 0);
        if (totMp > (liveStats.mp ?? 0)) liveStats.mp = totMp;
        if (totMin > (liveStats.minutes ?? 0)) liveStats.minutes = totMin;
        if (totG > (liveStats.goals ?? 0)) liveStats.goals = totG;
        if (totA > (liveStats.assists ?? 0)) liveStats.assists = totA;
      }
    }
  } else if (tmId && existing && Date.now() - existing.lastSyncedAt > ENRICHMENT_TTL_MS) {
    const mvJson = await throttledTmFetchJson(
      `https://transfermarkt-api.fly.dev/players/${encodeURIComponent(tmId)}/market_value`
    );
    if (mvJson && typeof mvJson.marketValue === 'number' && mvJson.marketValue > 0) {
      liveMarketValueGbp = Number(Math.max(0.06, (mvJson.marketValue / 1_000_000) * fxRate).toFixed(2));
      tmUpdatedAt = typeof mvJson.updatedAt === 'string' ? mvJson.updatedAt : tmUpdatedAt;
      livePriceHistory = rebuildMonthlyPriceHistory(
        liveMarketValueGbp,
        mvJson.marketValueHistory,
        fxRate,
        player.priceHistory || []
      );
    }
  }

  const sources: string[] = [];
  if (fbrefRes.via !== 'blocked') sources.push('FBRef');
  if (tmId) sources.push('Transfermarkt');
  if (espnAthleteRes) sources.push('ESPN');
  const sourceLabel = sources.length > 0 ? sources.join('/') : 'Live';

  const enrichment: LiveEnrichmentRecord = {
    espnId,
    tmId,
    fbrefUrl: fbrefRes.fbrefUrl || existing?.fbrefUrl,
    photoUrl,
    liveMarketValueGbp,
    tmUpdatedAt,
    livePriceHistory,
    liveStats,
    source: sourceLabel,
    lastSyncedAt: Date.now(),
  };

  enrichmentMap.set(espnId, enrichment);
  syncStatus.enrichedPlayersCount = enrichmentMap.size;
  syncStatus.lastPlayerSyncAt = Date.now();

  const patch = applyEnrichmentToPlayer(player, enrichment);
  scheduleEnrichmentSave();
  scheduleDatasetRebuild(hooks);
  broadcastSseEvent('player-updated', { player: patch, syncedAt: enrichment.lastSyncedAt });

  return { player: patch, enrichment };
}

/**
 * Fast 5-minute tick: refreshes FPL expected stats + ESPN live scoreboards across top tiers
 * and pushes updated stats/valuations immediately to connected clients.
 */
export async function runFastLiveStatsTick(hooks: SyncHostHooks): Promise<{ updatedPlayers: number; activeFixtures: number }> {
  const players = hooks.getPlayers();
  if (players.length === 0) return { updatedPlayers: 0, activeFixtures: 0 };

  const fplMap = await hooks.fetchFplLookup();
  const scoreboardSlugs = ['eng.1', 'esp.1', 'ger.1', 'fra.1'];
  const scoreboards = await Promise.all(
    scoreboardSlugs.map((slug) =>
      fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard`, {
        signal: AbortSignal.timeout(7000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
    )
  );

  let activeFixtures = 0;
  for (const sb of scoreboards) {
    const events = Array.isArray(sb?.events) ? sb.events : [];
    for (const ev of events) {
      const state = String(ev?.status?.type?.state || '');
      if (state === 'in' || state === 'post') activeFixtures++;
    }
  }

  let updatedPlayers = 0;
  for (const player of players) {
    if (player.league !== 'Premier League') continue;
    const fpl = fplMap.get(hooks.normalizeName(player.fullName));
    if (!fpl) continue;

    const prevMinutes = Number(player.fbref?.minutes || 0);
    const prevGoals = Math.round((player.fbref?.glsPer90 || 0) * (player.fbref?.nineties || 0));
    const prevAssists = Math.round((player.fbref?.astPer90 || 0) * (player.fbref?.nineties || 0));

    if (fpl.minutes > prevMinutes || fpl.goals > prevGoals || fpl.assists > prevAssists) {
      const nextMinutes = Math.max(prevMinutes, fpl.minutes);
      const nextNineties = Number((nextMinutes / 90).toFixed(1));
      const denom90 = Math.max(nextNineties, 1);
      const nextStarts = Math.max(player.fbref?.starts || 0, fpl.starts);
      const nextMp = Math.max(player.fbref?.mp || 0, nextStarts);

      player.fbref = {
        ...player.fbref,
        mp: nextMp,
        starts: nextStarts,
        minutes: nextMinutes,
        nineties: nextNineties,
        glsPer90: nextMinutes >= 90 ? Number((fpl.goals / denom90).toFixed(2)) : 0,
        astPer90: nextMinutes >= 90 ? Number((fpl.assists / denom90).toFixed(2)) : 0,
        xgPer90: nextMinutes >= 90 ? Number((fpl.xg / denom90).toFixed(2)) : 0,
        npxgPer90: nextMinutes >= 90 ? Number(((fpl.xg * 0.88) / denom90).toFixed(2)) : 0,
        xagPer90: nextMinutes >= 90 ? Number((fpl.xa / denom90).toFixed(2)) : 0,
        savePct:
          player.posGroup === 'GK' && fpl.saves > 0
            ? Number(Math.min(85, Math.max(66, 69 + Math.min(12, fpl.cleanSheets * 1.1))).toFixed(1))
            : player.fbref.savePct,
      };

      // Subtle performance-driven market movement if not overridden by user
      const goalDelta = Math.max(0, fpl.goals - prevGoals) + Math.max(0, fpl.assists - prevAssists) * 0.6;
      if (goalDelta > 0) {
        const boosted = Number(Math.min(180, player.marketValue * (1 + Math.min(0.06, goalDelta * 0.015))).toFixed(2));
        player.marketValue = boosted;
        player.askingPrice = Number((boosted * (player.contractMonths <= 12 ? 0.86 : 1.06)).toFixed(2));
      }

      updatedPlayers++;
    }
  }

  syncStatus.lastStatsTickAt = Date.now();
  syncStatus.activeFixturesCount = activeFixtures;

  if (updatedPlayers > 0) {
    hooks.rebuildDatasetPayload();
    broadcastSseEvent('dataset-updated', {
      fetchedAt: Date.now(),
      updatedPlayers,
      activeFixtures,
    });
  } else {
    broadcastSseEvent('sync-tick', {
      lastStatsTickAt: syncStatus.lastStatsTickAt,
      activeFixtures,
    });
  }

  return { updatedPlayers, activeFixtures };
}

export function getLiveSyncStatus(): LiveSyncStatus {
  return {
    ...syncStatus,
    enrichedPlayersCount: enrichmentMap.size,
    queueLength: priorityQueue.length,
    connectedStreams: sseClients.size,
  };
}

/**
 * Starts the always-on server background scheduler:
 * - Fast 5m stats & fixture tick (FPL + ESPN scoreboards)
 * - Continuous throttled player enrichment loop every 4.5s (Transfermarkt + FBRef + ESPN athlete stats)
 * - Proactive 30m full 244-club dataset refresh
 */
export function startContinuousLiveSync(hooks: SyncHostHooks): void {
  if (syncStatus.running) return;
  syncStatus.running = true;
  loadEnrichmentCacheFromDisk();

  // Continuous throttled player-level market value & stats enrichment (respects upstream rate limits)
  const enrichmentTimer = setInterval(async () => {
    if (tickInFlight) return;
    const players = hooks.getPlayers();
    if (players.length === 0) return;

    tickInFlight = true;
    try {
      let targetId = priorityQueue.shift();
      if (targetId) {
        prioritySet.delete(targetId);
        syncStatus.queueLength = priorityQueue.length;
        await syncSinglePlayerLive(targetId, hooks, true);
        return;
      }

      // Rotate through top 250 players first, then broader pyramid
      const now = Date.now();
      const poolLimit = Math.min(players.length, 400);
      for (let attempts = 0; attempts < 20; attempts++) {
        const idx = (rotationCursor + attempts) % poolLimit;
        const candidate = players[idx];
        const rec = enrichmentMap.get(String(candidate?.espnId || ''));
        if (!rec || now - rec.lastSyncedAt > ENRICHMENT_TTL_MS) {
          rotationCursor = (idx + 1) % poolLimit;
          if (candidate?.espnId) {
            await syncSinglePlayerLive(String(candidate.espnId), hooks, false);
          }
          break;
        }
      }
    } catch {
      // Keep scheduler resilient across transient network blips
    } finally {
      tickInFlight = false;
    }
  }, 4500);
  enrichmentTimer.unref();

  // Fast 5-minute live stats & matchday tick
  const fastTickTimer = setInterval(() => {
    runFastLiveStatsTick(hooks).catch(() => {});
  }, 1000 * 60 * 5);
  fastTickTimer.unref();

  // Proactive 30-minute full 244-club dataset sync
  const fullSyncTimer = setInterval(async () => {
    try {
      await hooks.runFullDatasetRefresh();
      syncStatus.lastFullSyncAt = Date.now();
      broadcastSseEvent('dataset-updated', {
        fetchedAt: syncStatus.lastFullSyncAt,
        enrichedPlayersCount: enrichmentMap.size,
      });
    } catch {
      // Preserve last healthy dataset on temporary upstream timeout
    }
  }, 1000 * 60 * 30);
  fullSyncTimer.unref();

  // Warm up dataset shortly after server boot so background updates begin immediately
  setTimeout(async () => {
    try {
      await hooks.runFullDatasetRefresh();
      syncStatus.lastFullSyncAt = Date.now();
      await runFastLiveStatsTick(hooks);
    } catch {
      // Boot warmup failed transiently; next interval or request retries cleanly
    }
  }, 1500).unref();
}
