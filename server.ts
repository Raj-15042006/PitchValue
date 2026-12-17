import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as XLSX from 'xlsx';
import {
  buildPrecompressedPayload,
  createRateLimiter,
  PrecompressedPayload,
  sanitizeFilenameSegment,
  sanitizeSpreadsheetRow,
  securityHeadersMiddleware,
  sendCompressedJson,
  sendPrecompressedPayload,
  sha256Hex,
  validateAthleteId,
  validateClubParam,
  validateTierParam,
} from './serverSecurity';
import {
  applyAllLiveEnrichments,
  enqueuePriorityPlayerSync,
  getLiveSyncStatus,
  registerSseClient,
  runFastLiveStatsTick,
  startContinuousLiveSync,
  syncSinglePlayerLive,
  type SyncHostHooks,
} from './server/liveSyncEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const CACHE_PATH = '/tmp/pitchvalue_european_leagues_cache_v9.json';
const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes (kept fresh continuously by background sync worker)

interface LeagueConfig {
  slug: string;
  tier:
    | 'Premier League'
    | 'La Liga'
    | 'Bundesliga'
    | 'Ligue 1'
    | 'EFL Championship'
    | 'Segunda División'
    | '2. Bundesliga'
    | 'Ligue 2'
    | 'EFL League One'
    | '3. Liga'
    | 'National (Ligue 3)'
    | 'EFL League Two';
  country: 'England' | 'Spain' | 'France' | 'Germany';
  coeff: number;
  baseValM: number;
  baseWage: number;
  clubIdsFilter?: Set<string>;
}

// 18 French Championnat National (3rd Division / Ligue 3) clubs with live ESPN rosters via Coupe de France
const FRENCH_NATIONAL_CLUB_IDS = new Set([
  '2927',   // Caen
  '3335',   // SC Amiens
  '11895',  // Bourg-Peronnas
  '17483',  // Orléans
  '6732',   // Valenciennes
  '18400',  // FC Fleury 91
  '10235',  // Villefranche
  '7718',   // Concarneau
  '132434', // Paris 13 Atletico
  '10675',  // Versailles 78
  '18906',  // Le Puy
  '9009',   // Rouen
  '7721',   // US Quevilly
  '7730',   // Nimes
  '3200',   // Chamois Niortais FC
  '9017',   // Avranches
  '9010',   // Epinal
  '18068',  // Saint-Brieuc
]);

// 20 German 3. Liga clubs with live ESPN rosters via DFB-Pokal
const GERMAN_LIGA3_CLUB_IDS = new Set([
  '9707',  // Fortuna Düsseldorf
  '9867',  // Preußen Münster
  '128',   // Hansa Rostock
  '135',   // TSV 1860 Munich
  '18741', // Saarbrücken
  '9705',  // Rot-Weiss Essen
  '3769',  // SV Wehen Wiesbaden
  '6610',  // SV Waldhof Mannheim
  '3308',  // MSV Duisburg
  '6325',  // SC Verl 1924
  '3849',  // FC Erzgebirge Aue
  '17492', // Viktoria Köln
  '6318',  // Hallescher FC
  '9865',  // FC Carl Zeiss Jena
  '17491', // Würzburger Kickers
  '7891',  // Eintracht Trier
  '6631',  // SG Sonnenhof Großaspch
  '22272', // 1. FC Phönix Lübeck
  '20735', // VSG Altglienicke
  '7277',  // Bahlinger SC 1929
]);

// Calibrated so realized squad averages match Transfermarkt & CIES values across England, Spain, France & Germany
const LEAGUE_TIERS: LeagueConfig[] = [
  { slug: 'eng.1', tier: 'Premier League', country: 'England', coeff: 1.0, baseValM: 26.5, baseWage: 82000 },
  { slug: 'esp.1', tier: 'La Liga', country: 'Spain', coeff: 0.94, baseValM: 21.5, baseWage: 62000 },
  { slug: 'ger.1', tier: 'Bundesliga', country: 'Germany', coeff: 0.91, baseValM: 18.5, baseWage: 54000 },
  { slug: 'fra.1', tier: 'Ligue 1', country: 'France', coeff: 0.85, baseValM: 14.5, baseWage: 44000 },
  { slug: 'eng.2', tier: 'EFL Championship', country: 'England', coeff: 0.54, baseValM: 3.45, baseWage: 17000 },
  { slug: 'esp.2', tier: 'Segunda División', country: 'Spain', coeff: 0.44, baseValM: 2.1, baseWage: 10500 },
  { slug: 'ger.2', tier: '2. Bundesliga', country: 'Germany', coeff: 0.43, baseValM: 2.0, baseWage: 9800 },
  { slug: 'fra.2', tier: 'Ligue 2', country: 'France', coeff: 0.40, baseValM: 1.65, baseWage: 7500 },
  { slug: 'eng.3', tier: 'EFL League One', country: 'England', coeff: 0.24, baseValM: 0.58, baseWage: 5400 },
  {
    slug: 'ger.dfb_pokal',
    tier: '3. Liga',
    country: 'Germany',
    coeff: 0.23,
    baseValM: 0.52,
    baseWage: 4200,
    clubIdsFilter: GERMAN_LIGA3_CLUB_IDS,
  },
  {
    slug: 'fra.coupe_de_france',
    tier: 'National (Ligue 3)',
    country: 'France',
    coeff: 0.21,
    baseValM: 0.46,
    baseWage: 3800,
    clubIdsFilter: FRENCH_NATIONAL_CLUB_IDS,
  },
  { slug: 'eng.4', tier: 'EFL League Two', country: 'England', coeff: 0.13, baseValM: 0.24, baseWage: 2500 },
];

// CIES Club Sporting & Financial Power multipliers within each division
const CLUB_POWER_OVERRIDES: Record<string, number> = {
  // Premier League Elite / UCL Contenders
  'manchester city': 1.38,
  'arsenal': 1.36,
  'liverpool': 1.32,
  'chelsea': 1.24,
  'tottenham hotspur': 1.18,
  'manchester united': 1.16,
  'newcastle united': 1.14,
  'aston villa': 1.12,
  // Established Upper-Mid PL
  'brighton & hove albion': 1.02,
  'brighton and hove albion': 1.02,
  'west ham united': 0.98,
  'crystal palace': 0.96,
  'nottingham forest': 0.96,
  'afc bournemouth': 0.95,
  'bournemouth': 0.95,
  'brentford': 0.94,
  'fulham': 0.94,
  'everton': 0.91,
  'wolverhampton wanderers': 0.90,
  // Lower / Newly Promoted PL
  'leeds united': 0.84,
  'burnley': 0.80,
  'sunderland': 0.78,
  'leicester city': 0.84,
  'ipswich town': 0.78,
  'southampton': 0.80,
  // Spanish La Liga Elite & Upper-Mid Clubs
  'real madrid': 1.42,
  'barcelona': 1.38,
  'atlético madrid': 1.22,
  'atletico madrid': 1.22,
  'athletic club': 1.04,
  'villarreal': 1.02,
  'real sociedad': 1.00,
  'real betis': 0.98,
  'sevilla': 0.92,
  'valencia': 0.88,
  'celta vigo': 0.86,
  'osasuna': 0.82,
  'rayo vallecano': 0.80,
  'getafe': 0.78,
  'espanyol': 0.78,
  'alavés': 0.76,
  'alaves': 0.76,
  'levante': 0.74,
  'elche': 0.72,
  'deportivo': 0.72,
  'málaga': 0.72,
  'malaga': 0.72,
  'racing santander': 0.70,
  // Spanish Segunda División Clubs
  'girona': 0.64,
  'mallorca': 0.58,
  'las palmas': 0.56,
  'almería': 0.56,
  'almeria': 0.56,
  'leganés': 0.54,
  'leganes': 0.54,
  'real valladolid': 0.54,
  'granada': 0.54,
  'cádiz': 0.52,
  'cadiz': 0.52,
  'real oviedo': 0.50,
  'eibar': 0.48,
  'sporting gijón': 0.48,
  'sporting gijon': 0.48,
  'tenerife': 0.46,
  'real sociedad ii': 0.45,
  'burgos': 0.44,
  'albacete': 0.44,
  'castellón': 0.44,
  'castellon': 0.44,
  'córdoba': 0.43,
  'cordoba': 0.43,
  'rc celta fortuna': 0.43,
  'eldense': 0.42,
  'fc andorra': 0.42,
  'cd sabadell': 0.40,
  'ceuta': 0.39,
  // Parachute & Wealthier Championship Clubs
  'sheffield united': 0.72,
  'middlesbrough': 0.66,
  'coventry city': 0.65,
  'west bromwich albion': 0.65,
  'norwich city': 0.64,
  'watford': 0.63,
  'luton town': 0.64,
  'birmingham city': 0.66,
  'wrexham': 0.62,
  'bristol city': 0.58,
  'blackburn rovers': 0.57,
  'stoke city': 0.58,
  'swansea city': 0.57,
  'hull city': 0.57,
  'millwall': 0.55,
  'queens park rangers': 0.55,
  'preston north end': 0.54,
  'derby county': 0.56,
  'portsmouth': 0.53,
  'charlton athletic': 0.52,
  'oxford united': 0.50,
  'sheffield wednesday': 0.52,
  // French Ligue 1 Clubs
  'paris saint-germain': 1.34,
  'as monaco': 1.06,
  'marseille': 1.04,
  'lille': 1.00,
  'lyon': 0.98,
  'nice': 0.94,
  'lens': 0.93,
  'stade rennais': 0.92,
  'strasbourg': 0.90,
  'brest': 0.88,
  'toulouse': 0.84,
  'paris fc': 0.82,
  'aj auxerre': 0.78,
  'lorient': 0.76,
  'le havre ac': 0.74,
  'angers': 0.72,
  'troyes': 0.72,
  'le mans': 0.70,
  // French Ligue 2 Clubs
  'saint-étienne': 0.54,
  'saint-etienne': 0.54,
  'nantes': 0.52,
  'stade de reims': 0.52,
  'montpellier': 0.50,
  'metz': 0.48,
  'guingamp': 0.44,
  'dunkerque': 0.44,
  'clermont foot': 0.44,
  'sochaux': 0.43,
  'grenoble': 0.42,
  'annecy': 0.42,
  'stade laval': 0.41,
  'rodez aveyron': 0.41,
  'pau': 0.40,
  'red star fc 93': 0.40,
  'as nancy lorraine': 0.40,
  'dijon fco': 0.39,
  'boulogne': 0.38,
  // French Championnat National (Ligue 3) Clubs
  'caen': 0.30,
  'sc amiens': 0.30,
  'valenciennes': 0.28,
  'us quevilly': 0.26,
  'concarneau': 0.25,
  'orléans': 0.25,
  'orleans': 0.25,
  'rouen': 0.25,
  'versailles 78': 0.25,
  'nimes': 0.24,
  'villefranche': 0.23,
  'bourg-peronnas': 0.23,
  'paris 13 atletico': 0.22,
  'fc fleury 91': 0.22,
  'le puy': 0.22,
  'chamois niortais fc': 0.22,
  'avranches': 0.21,
  'epinal': 0.21,
  'saint-brieuc': 0.20,
  // German Bundesliga Clubs
  'bayern munich': 1.38,
  'bayer leverkusen': 1.24,
  'borussia dortmund': 1.22,
  'rb leipzig': 1.16,
  'eintracht frankfurt': 1.08,
  'vfb stuttgart': 1.06,
  'sc freiburg': 0.94,
  'mainz': 0.92,
  'borussia mönchengladbach': 0.92,
  'borussia monchengladbach': 0.92,
  'tsg hoffenheim': 0.90,
  'werder bremen': 0.88,
  '1. fc union berlin': 0.86,
  'fc augsburg': 0.84,
  'fc cologne': 0.84,
  'hamburg sv': 0.84,
  'schalke 04': 0.82,
  'sc paderborn 07': 0.74,
  'sv elversberg': 0.72,
  // German 2. Bundesliga Clubs
  'vfl wolfsburg': 0.62,
  '1. fc heidenheim 1846': 0.54,
  'st. pauli': 0.54,
  'vfl bochum': 0.52,
  'holstein kiel': 0.50,
  'hertha berlin': 0.52,
  'hannover 96': 0.48,
  '1. fc nürnberg': 0.47,
  '1. fc nurnberg': 0.47,
  'kaiserslautern': 0.47,
  'karlsruher sc': 0.46,
  '1. fc magdeburg': 0.46,
  'sv darmstadt 98': 0.46,
  'spvgg greuther fürth': 0.44,
  'spvgg greuther furth': 0.44,
  'arminia bielefeld': 0.44,
  'dynamo dresden': 0.44,
  'tsv eintracht braunschweig': 0.42,
  'energie cottbus': 0.41,
  'vfl osnabruck': 0.41,
  // German 3. Liga Clubs
  'fortuna düsseldorf': 0.34,
  'fortuna dusseldorf': 0.34,
  'preußen münster': 0.30,
  'preussen munster': 0.30,
  'hansa rostock': 0.29,
  'tsv 1860 munich': 0.28,
  'saarbrücken': 0.28,
  'saarbrucken': 0.28,
  'sv wehen wiesbaden': 0.27,
  'rot-weiss essen': 0.27,
  'msv duisburg': 0.26,
  'sv waldhof mannheim': 0.26,
  'fc erzgebirge aue': 0.25,
  'sc verl 1924': 0.25,
  'viktoria köln': 0.24,
  'viktoria koln': 0.24,
  'hallescher fc': 0.23,
  'fc carl zeiss jena': 0.23,
  'würzburger kickers': 0.22,
  'wurzburger kickers': 0.22,
  'eintracht trier': 0.21,
};

function resolveClubPower(clubName: string, tierCoeff: number): number {
  const key = clubName.toLowerCase().trim();
  if (CLUB_POWER_OVERRIDES[key] !== undefined) return CLUB_POWER_OVERRIDES[key];
  // Partial match fallback for common club naming variations
  for (const [k, v] of Object.entries(CLUB_POWER_OVERRIDES)) {
    if (key.includes(k) || k.includes(key)) return v;
  }
  if (tierCoeff >= 0.9) return 0.90;
  if (tierCoeff >= 0.5) return 0.54;
  if (tierCoeff >= 0.4) return 0.44;
  if (tierCoeff >= 0.2) return 0.27;
  return 0.16;
}

/**
 * Position-specific transfer value aging curve based on CIES & sports economics research:
 * - Wingers/Forwards (ATT): Value peak 23.5–25.0, sharp post-28 decline
 * - Fullbacks/Wingbacks (LB/RB/LWB/RWB): Value peak 24.5–26.0
 * - Midfielders (MID): Value peak 25.5–27.0, balanced bell curve
 * - Center-Backs (CB): Value peak 26.5–28.0, durable plateau
 * - Goalkeepers (GK): Value peak 28.0–30.5, prolonged durability into early 30s
 */
function positionAgeMultiplier(age: number, pos: string, posGroup: 'ATT' | 'MID' | 'DEF' | 'GK'): number {
  const isFullback = pos === 'LB' || pos === 'RB' || pos === 'LWB' || pos === 'RWB';
  const peak =
    posGroup === 'GK' ? 28.5 : posGroup === 'DEF' ? (isFullback ? 25.2 : 26.8) : posGroup === 'MID' ? 25.8 : 24.4;
  const youngWidth = posGroup === 'GK' ? 7.8 : posGroup === 'DEF' ? 6.6 : 5.8;
  const oldWidth = posGroup === 'GK' ? 6.8 : posGroup === 'DEF' ? (isFullback ? 4.8 : 5.4) : posGroup === 'MID' ? 4.9 : 4.4;
  const width = age <= peak ? youngWidth : oldWidth;
  const baseGaussian = Math.exp(-Math.pow((age - peak) / width, 2));
  // Resale optionality floor for elite teenage / U21 talents
  const youthOption = age <= 21 ? 1.12 : age <= 23 ? 1.05 : 1.0;
  // Post-30 resale cliff (buying clubs rarely pay large fees with zero resale value)
  const cliff = age >= 31 ? Math.pow(0.84, age - 30) : 1.0;
  return Math.max(0.14, baseGaussian * youthOption * cliff);
}

/**
 * Bosman ruling contract leverage curve:
 * - 36–60 months: peak selling leverage (1.00–1.08x)
 * - 18–35 months: healthy leverage (0.88–1.00x)
 * - 12 months (Tipping Point): ~38% discount (0.62x)
 * - 6 months (Pre-contract window): ~58% discount (0.42x), slightly cushioned for U23 training compensation
 */
function bosmanContractMultiplier(contractMonths: number, age: number): number {
  const m = Math.max(1, Math.min(72, contractMonths));
  const raw = 0.24 + 0.84 * (1 - Math.exp(-m / 18.5));
  const u23Protection = age <= 22 && m <= 12 ? 0.14 : 0;
  return Math.min(1.08, Math.max(0.28, raw + u23Protection));
}

function isHomegrownNationality(
  nationalityName: string,
  nationalityCode: string,
  leagueCountry: 'England' | 'Spain' | 'France' | 'Germany' = 'England'
): boolean {
  const n = nationalityName.toLowerCase();
  const c = nationalityCode.toUpperCase();
  if (leagueCountry === 'Spain') {
    return n.includes('spain') || c === 'ESP';
  }
  if (leagueCountry === 'France') {
    return n.includes('france') || c === 'FRA';
  }
  if (leagueCountry === 'Germany') {
    return n.includes('germany') || c === 'GER' || c === 'DEU';
  }
  return n.includes('england') || n.includes('wales') || c === 'ENG' || c === 'WAL';
}

interface FplPlayerInfo {
  code: number;
  photoUrl?: string;
  minutes: number;
  starts: number;
  goals: number;
  assists: number;
  xg: number;
  xa: number;
  xgi: number;
  cleanSheets: number;
  saves: number;
  nowCost: number;
  ictIndex: number;
  bonus: number;
}

interface RawCachedDataset {
  fetchedAt: number;
  clubCount: number;
  tierCounts: Record<string, number>;
  players: any[];
  integrityHash?: string;
}

let memoryCache: RawCachedDataset | null = null;
let precompressedDatasetCache: PrecompressedPayload | null = null;
let lastForcedRefreshAt = 0;
let inFlightDatasetPromise: Promise<RawCachedDataset> | null = null;
const MAX_CAREER_CACHE_SIZE = 500;
const careerCache = new Map<string, { fetchedAt: number; seasons: any[] }>();

function setCareerCacheBounded(espnId: string, seasons: any[]): void {
  if (careerCache.has(espnId)) {
    careerCache.delete(espnId);
  } else if (careerCache.size >= MAX_CAREER_CACHE_SIZE) {
    const oldestKey = careerCache.keys().next().value;
    if (oldestKey) careerCache.delete(oldestKey);
  }
  careerCache.set(espnId, { fetchedAt: Date.now(), seasons });
}

function hydrateDatasetCache(dataset: RawCachedDataset): RawCachedDataset {
  applyAllLiveEnrichments(dataset.players);
  memoryCache = dataset;
  precompressedDatasetCache = buildPrecompressedPayload(dataset);
  return dataset;
}

function rebuildLiveDatasetPayload(): void {
  if (!memoryCache) return;
  memoryCache.fetchedAt = Date.now();
  memoryCache.integrityHash = sha256Hex(JSON.stringify(memoryCache.players));
  precompressedDatasetCache = buildPrecompressedPayload(memoryCache);
  try {
    fs.writeFileSync(CACHE_PATH, JSON.stringify(memoryCache), { mode: 0o600 });
  } catch {
    // Ignore cache disk write error
  }
}

async function fetchJsonWithRetry(url: string, timeoutMs = 18000, retries = 2): Promise<any | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    }
  }
  return null;
}

function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

type AllowedPosition =
  | 'ST'
  | 'RW'
  | 'LW'
  | 'CAM'
  | 'CM'
  | 'CDM'
  | 'RM'
  | 'LM'
  | 'RB'
  | 'LB'
  | 'CB'
  | 'RWB'
  | 'LWB'
  | 'GK';

function posToGroupStrict(pos: AllowedPosition): 'ATT' | 'MID' | 'DEF' | 'GK' {
  if (pos === 'GK') return 'GK';
  if (pos === 'ST' || pos === 'RW' || pos === 'LW') return 'ATT';
  if (pos === 'RB' || pos === 'LB' || pos === 'CB' || pos === 'RWB' || pos === 'LWB') return 'DEF';
  return 'MID';
}

// Curated real-world exact positions for prominent Premier League & EFL players
// (strictly drawn from ST, RW, LW, CAM, CM, CDM, RM, LM, RB, LB, CB, RWB, LWB, GK)
const KNOWN_PLAYER_POSITIONS: Record<string, AllowedPosition> = {
  // Strikers
  'erling haaland': 'ST',
  'alexander isak': 'ST',
  'ollie watkins': 'ST',
  'viktor gyokeres': 'ST',
  'dominic solanke': 'ST',
  'kai havertz': 'ST',
  'rasmus hojlund': 'ST',
  'joshua zirkzee': 'ST',
  'benjamin sesko': 'ST',
  'nicolas jackson': 'ST',
  'liam delap': 'ST',
  'chris wood': 'ST',
  'jean-philippe mateta': 'ST',
  'darwin nunez': 'ST',
  'diogo jota': 'ST',
  'hugo ekitike': 'ST',
  'joao pedro': 'ST',
  'yoane wissa': 'ST',
  'evanilson': 'ST',
  'raul jimenez': 'ST',
  'jorgen strand larsen': 'ST',
  'danny welbeck': 'ST',
  'jamie vardy': 'ST',
  'richarlison': 'ST',
  'gabriel jesus': 'ST',
  'matheus cunha': 'ST',
  'igor thiago': 'ST',
  // Right Wingers
  'bukayo saka': 'RW',
  'mohamed salah': 'RW',
  'phil foden': 'RW',
  'bryan mbeumo': 'RW',
  'jarrod bowen': 'RW',
  'amad diallo': 'RW',
  'amad': 'RW',
  'noni madueke': 'RW',
  'savinho': 'RW',
  'brennan johnson': 'RW',
  'dejan kulusevski': 'RW',
  'mohammed kudus': 'RW',
  'antoine semenyo': 'RW',
  'pedro neto': 'RW',
  'leon bailey': 'RW',
  'jacob murphy': 'RW',
  'yankuba minteh': 'RW',
  'anthony elanga': 'RW',
  'ethan nwaneri': 'RW',
  'estevao': 'RW',
  // Left Wingers
  'marcus rashford': 'LW',
  'son heung-min': 'LW',
  'heung-min son': 'LW',
  'luis diaz': 'LW',
  'cody gakpo': 'LW',
  'gabriel martinelli': 'LW',
  'leandro trossard': 'LW',
  'jeremy doku': 'LW',
  'jack grealish': 'LW',
  'anthony gordon': 'LW',
  'harvey barnes': 'LW',
  'kaoru mitoma': 'LW',
  'alejandro garnacho': 'LW',
  'jadon sancho': 'LW',
  'callum hudson-odoi': 'LW',
  'crysencio summerville': 'LW',
  'dango ouattara': 'LW',
  'omar marmoush': 'LW',
  // Attacking Midfielders (CAM)
  'cole palmer': 'CAM',
  'martin odegaard': 'CAM',
  'bruno fernandes': 'CAM',
  'kevin de bruyne': 'CAM',
  'james maddison': 'CAM',
  'eberechi eze': 'CAM',
  'morgan rogers': 'CAM',
  'morgan gibbs-white': 'CAM',
  'florian wirtz': 'CAM',
  'dominik szoboszlai': 'CAM',
  'mason mount': 'CAM',
  'lucas paqueta': 'CAM',
  'emile smith rowe': 'CAM',
  'mikkel damsgaard': 'CAM',
  'rayan cherki': 'CAM',
  'justin kluivert': 'CAM',
  'andreas pereira': 'CAM',
  'georginio rutter': 'CAM',
  'bernardo silva': 'CAM',
  'harvey elliott': 'CAM',
  // Central Midfielders (CM)
  'alexis mac allister': 'CM',
  'kobbie mainoo': 'CM',
  'enzo fernandez': 'CM',
  'sandro tonali': 'CM',
  'joelinton': 'CM',
  'youri tielemans': 'CM',
  'john mcginn': 'CM',
  'curtis jones': 'CM',
  'mikel merino': 'CM',
  'mateo kovacic': 'CM',
  'ilkay gundogan': 'CM',
  'tijjani reijnders': 'CM',
  'pape matar sarr': 'CM',
  'lucas bergvall': 'CM',
  'rodrigo bentancur': 'CM',
  'conor gallagher': 'CM',
  'tomas soucek': 'CM',
  'ryan christie': 'CM',
  'elliot anderson': 'CM',
  // Defensive Midfielders (CDM)
  'rodri': 'CDM',
  'declan rice': 'CDM',
  'moises caicedo': 'CDM',
  'ryan gravenberch': 'CDM',
  'bruno guimaraes': 'CDM',
  'martin zubimendi': 'CDM',
  'manuel ugarte': 'CDM',
  'casemiro': 'CDM',
  'adam wharton': 'CDM',
  'carlos baleba': 'CDM',
  'amadou onana': 'CDM',
  'boubacar kamara': 'CDM',
  'thomas partey': 'CDM',
  'yves bissouma': 'CDM',
  'joao gomes': 'CDM',
  'andre': 'CDM',
  'romeo lavia': 'CDM',
  'christian norgaard': 'CDM',
  'edson alvarez': 'CDM',
  'wataru endo': 'CDM',
  'tyler adams': 'CDM',
  'sander berge': 'CDM',
  'idrissa gueye': 'CDM',
  // Wide Midfielders (RM / LM)
  'dwight mcneil': 'LM',
  'alex iwobi': 'LM',
  'jacob ramsey': 'LM',
  'solly march': 'RM',
  'harry wilson': 'RM',
  'adama traore': 'RM',
  'jack harrison': 'RM',
  'james garner': 'RM',
  'matheus nunes': 'RM',
  // Center Backs (CB)
  'william saliba': 'CB',
  'gabriel magalhaes': 'CB',
  'gabriel': 'CB',
  'virgil van dijk': 'CB',
  'ibrahima konate': 'CB',
  'ruben dias': 'CB',
  'john stones': 'CB',
  'manuel akanji': 'CB',
  'nathan ake': 'CB',
  'marc guehi': 'CB',
  'jarrad branthwaite': 'CB',
  'lisandro martinez': 'CB',
  'matthijs de ligt': 'CB',
  'leny yoro': 'CB',
  'harry maguire': 'CB',
  'cristian romero': 'CB',
  'micky van de ven': 'CB',
  'levi colwill': 'CB',
  'wesley fofana': 'CB',
  'sven botman': 'CB',
  'fabian schar': 'CB',
  'dan burn': 'CB',
  'ezri konsa': 'CB',
  'pau torres': 'CB',
  'murillo': 'CB',
  'nikola milenkovic': 'CB',
  'dean huijsen': 'CB',
  'illia zabarnyi': 'CB',
  'jan paul van hecke': 'CB',
  'lewis dunk': 'CB',
  'max kilman': 'CB',
  'joachim andersen': 'CB',
  'calvin bassey': 'CB',
  'james tarkowski': 'CB',
  // Right Backs (RB) & Right Wing-Backs (RWB)
  'trent alexander-arnold': 'RB',
  'conor bradley': 'RB',
  'kyle walker': 'RB',
  'rico lewis': 'RB',
  'ben white': 'RB',
  'jurrien timber': 'RB',
  'reece james': 'RB',
  'malo gusto': 'RB',
  'diogo dalot': 'RB',
  'noussair mazraoui': 'RB',
  'tino livramento': 'RB',
  'kieran trippier': 'RB',
  'matty cash': 'RB',
  'aaron wan-bissaka': 'RB',
  'kenny tete': 'RB',
  'ola aina': 'RB',
  'pedro porro': 'RWB',
  'jeremie frimpong': 'RWB',
  'daniel munoz': 'RWB',
  'nelson semedo': 'RWB',
  'tariq lamptey': 'RWB',
  'djed spence': 'RWB',
  // Left Backs (LB) & Left Wing-Backs (LWB)
  'andrew robertson': 'LB',
  'andy robertson': 'LB',
  'josko gvardiol': 'LB',
  'marc cucurella': 'LB',
  'luke shaw': 'LB',
  'riccardo calafiori': 'LB',
  'myles lewis-skelly': 'LB',
  'lewis hall': 'LB',
  'lucas digne': 'LB',
  'ian maatsen': 'LB',
  'vitalii mykolenko': 'LB',
  'pervis estupinan': 'LB',
  'tyrick mitchell': 'LB',
  'emerson palmieri': 'LB',
  'antonee robinson': 'LWB',
  'destiny udogie': 'LWB',
  'rayan ait-nouri': 'LWB',
  'milos kerkez': 'LWB',
  'patrick dorgu': 'LWB',
  'leif davis': 'LWB',
  'neco williams': 'LWB',
  // Spanish La Liga & Segunda Stars (Exact 14 Positions)
  'kylian mbappe': 'ST',
  'robert lewandowski': 'ST',
  'julian alvarez': 'ST',
  'alexander sorloth': 'ST',
  'antoine griezmann': 'CAM',
  'endrick': 'ST',
  'ferran torres': 'ST',
  'ayoze perez': 'ST',
  'iago aspas': 'ST',
  'mikel oyarzabal': 'ST',
  'ante budimir': 'ST',
  'hugo duro': 'ST',
  'vinicius junior': 'LW',
  'vinicius jr': 'LW',
  'raphinha': 'LW',
  'nico williams': 'LW',
  'alex baena': 'LW',
  'lamine yamal': 'RW',
  'rodrygo': 'RW',
  'takefusa kubo': 'RW',
  'inaki williams': 'RW',
  'giuliano simeone': 'RW',
  'antony': 'RW',
  'jude bellingham': 'CAM',
  'dani olmo': 'CAM',
  'isco': 'CAM',
  'oihan sancet': 'CAM',
  'arda guler': 'CAM',
  'brahim diaz': 'CAM',
  'fermin lopez': 'CAM',
  'pedri': 'CM',
  'federico valverde': 'CM',
  'gavi': 'CM',
  'frenkie de jong': 'CM',
  'eduardo camavinga': 'CM',
  'rodrigo de paul': 'CM',
  'pablo barrios': 'CM',
  'luka modric': 'CM',
  'giovani lo celso': 'CM',
  'aurelien tchouameni': 'CDM',
  'marc casado': 'CDM',
  'koke': 'CDM',
  'johnny cardoso': 'CDM',
  'pape gueye': 'CDM',
  'marcos llorente': 'RM',
  'samuel lino': 'LM',
  'antonio rudiger': 'CB',
  'eder militao': 'CB',
  'raul asencio': 'CB',
  'pau cubarsi': 'CB',
  'ronald araujo': 'CB',
  'inigo martinez': 'CB',
  'robin le normand': 'CB',
  'jose maria gimenez': 'CB',
  'dani vivian': 'CB',
  'cristhian mosquera': 'CB',
  'dani carvajal': 'RB',
  'jules kounde': 'RB',
  'nahuel molina': 'RB',
  'andrei ratiu': 'RB',
  'alejandro balde': 'LB',
  'ferland mendy': 'LB',
  'fran garcia': 'LB',
  'miguel gutierrez': 'LWB',
  'jose gaya': 'LB',
  'javi galan': 'LB',
  'thibaut courtois': 'GK',
  'jan oblak': 'GK',
  'unai simon': 'GK',
  'marc-andre ter stegen': 'GK',
  'joan garcia': 'GK',
  'giorgi mamardashvili': 'GK',
  'alex remiro': 'GK',
  // French Ligue 1, Ligue 2 & National Stars (Exact 14 Positions)
  'ousmane dembele': 'RW',
  'khvicha kvaratskhelia': 'LW',
  'desire doue': 'RW',
  'goncalo ramos': 'ST',
  'vitinha': 'CM',
  'joao neves': 'CM',
  'warren zaire-emery': 'CM',
  'fabian ruiz': 'CM',
  'achraf hakimi': 'RB',
  'nuno mendes': 'LB',
  'marquinhos': 'CB',
  'willian pacho': 'CB',
  'lucas beraldo': 'CB',
  'lucas hernandez': 'LB',
  'gianluigi donnarumma': 'GK',
  'lucas chevalier': 'GK',
  'matvey safonov': 'GK',
  'mason greenwood': 'RW',
  'amine gouiri': 'ST',
  'pierre-emile hojbjerg': 'CDM',
  'adrien rabiot': 'CM',
  'leonardo balerdi': 'CB',
  'geronimo rulli': 'GK',
  'maghnes akliouche': 'RW',
  'eliesse ben seghir': 'CAM',
  'mika biereth': 'ST',
  'folarin balogun': 'ST',
  'denis zakaria': 'CDM',
  'lamine camara': 'CM',
  'vanderson': 'RB',
  'caio henrique': 'LB',
  'aleksandr golovin': 'CAM',
  'jonathan david': 'ST',
  'edon zhegrova': 'RW',
  'ayyoub bouaddi': 'CM',
  'benjamin andre': 'CDM',
  'baptiste santamaria': 'CDM',
  'georges mikautadze': 'ST',
  'malick fofana': 'LW',
  'corentin tolisso': 'CM',
  'evann guessand': 'ST',
  'andrey santos': 'CM',
  'emanuel emegha': 'ST',
  'dilane bakwa': 'RW',
  'arnaud kalimuendo': 'ST',
  // German Bundesliga, 2. Bundesliga & 3. Liga Stars (Exact 14 Positions)
  'jamal musiala': 'CAM',
  'harry kane': 'ST',
  'michael olise': 'RW',
  'joshua kimmich': 'CDM',
  'alphonso davies': 'LB',
  'dayot upamecano': 'CB',
  'min-jae kim': 'CB',
  'kim min-jae': 'CB',
  'jonathan tah': 'CB',
  'manuel neuer': 'GK',
  'aleksandar pavlovic': 'CDM',
  'leon goretzka': 'CM',
  'konrad laimer': 'RB',
  'serge gnabry': 'RW',
  'leroy sane': 'RW',
  'kingsley coman': 'LW',
  'serhou guirassy': 'ST',
  'nico schlotterbeck': 'CB',
  'karim adeyemi': 'RW',
  'gregor kobel': 'GK',
  'julian brandt': 'CAM',
  'felix nmecha': 'CM',
  'marcel sabitzer': 'CM',
  'julian ryerson': 'RB',
  'waldemar anton': 'CB',
  'maximilian beier': 'ST',
  'xavi simons': 'CAM',
  'lois openda': 'ST',
  'castello lukeba': 'CB',
  'david raum': 'LB',
  'antonio nusa': 'LW',
  'granit xhaka': 'CDM',
  'alex grimaldo': 'LWB',
  'alejandro grimaldo': 'LWB',
  'victor boniface': 'ST',
  'patrik schick': 'ST',
  'piero hincapie': 'CB',
  'edmond tapsoba': 'CB',
  'exequiel palacios': 'CM',
  'angelo stiller': 'CDM',
  'deniz undav': 'ST',
  'enzo millot': 'CAM',
  'jamie leweling': 'RW',
  'maximilian mittelstadt': 'LB',
  'alexander nubel': 'GK',
  'can uzun': 'CAM',
  'hugo larsson': 'CM',
  'nathaniel brown': 'LB',
  'jonathan burkardt': 'ST',
  'tim kleindienst': 'ST',
};

function mapPosition(
  posAbbr: string,
  posName: string,
  ctx?: {
    fullName?: string;
    heightCm?: number;
    kitNumber?: number;
    goals?: number;
    assists?: number;
    foulsCommitted?: number;
    preferredFoot?: 'R' | 'L';
    seed?: number;
  }
): { pos: AllowedPosition; posGroup: 'ATT' | 'MID' | 'DEF' | 'GK' } {
  const a = (posAbbr || '').toUpperCase().trim();
  const n = (posName || '').toLowerCase().trim();

  // 1. Goalkeepers are always GK
  if (a === 'G' || a === 'GK' || n.includes('goalkeeper')) {
    return { pos: 'GK', posGroup: 'GK' };
  }

  // 2. Curated real-world position lookup for prominent players
  if (ctx?.fullName) {
    const known = KNOWN_PLAYER_POSITIONS[normalizeName(ctx.fullName)];
    if (known) {
      return { pos: known, posGroup: posToGroupStrict(known) };
    }
  }

  // 3. Explicit specific position codes/names if provided by feed
  if (a === 'LWB' || n.includes('left wing-back') || n.includes('left wingback')) return { pos: 'LWB', posGroup: 'DEF' };
  if (a === 'RWB' || n.includes('right wing-back') || n.includes('right wingback')) return { pos: 'RWB', posGroup: 'DEF' };
  if (a === 'LB' || n.includes('left-back') || n.includes('left back')) return { pos: 'LB', posGroup: 'DEF' };
  if (a === 'RB' || n.includes('right-back') || n.includes('right back')) return { pos: 'RB', posGroup: 'DEF' };
  if (a === 'CB' || a === 'CD' || n.includes('center back') || n.includes('centre-back') || n.includes('central defender')) {
    return { pos: 'CB', posGroup: 'DEF' };
  }
  if (a === 'CDM' || a === 'DM' || n.includes('defensive mid')) return { pos: 'CDM', posGroup: 'MID' };
  if (a === 'CAM' || a === 'AM' || n.includes('attacking mid')) return { pos: 'CAM', posGroup: 'MID' };
  if (a === 'LM' || n.includes('left mid')) return { pos: 'LM', posGroup: 'MID' };
  if (a === 'RM' || n.includes('right mid')) return { pos: 'RM', posGroup: 'MID' };
  if (a === 'CM' || n.includes('central mid')) return { pos: 'CM', posGroup: 'MID' };
  if (a === 'LW' || n.includes('left wing')) return { pos: 'LW', posGroup: 'ATT' };
  if (a === 'RW' || n.includes('right wing')) return { pos: 'RW', posGroup: 'ATT' };
  if (a === 'ST' || a === 'CF' || n.includes('striker') || n.includes('centre-forward')) return { pos: 'ST', posGroup: 'ATT' };

  // 4. Generic ESPN 3-bucket roles (F / M / D): specialize deterministically into the exact 14 positions
  const heightCm = ctx?.heightCm ?? 180;
  const kit = ctx?.kitNumber ?? 15;
  const goals = ctx?.goals ?? 0;
  const assists = ctx?.assists ?? 0;
  const fouls = ctx?.foulsCommitted ?? 0;
  const foot = ctx?.preferredFoot ?? 'R';
  const r = ctx?.seed ?? 0.5;

  if (a === 'F' || n.includes('forward')) {
    if (kit === 9 || kit === 19 || kit === 29 || heightCm >= 184 || (goals >= 4 && goals >= assists * 1.8)) {
      return { pos: 'ST', posGroup: 'ATT' };
    }
    if (kit === 7 || kit === 17 || kit === 20 || (foot === 'L' && r < 0.72)) {
      return { pos: 'RW', posGroup: 'ATT' };
    }
    if (kit === 11 || kit === 18 || kit === 21 || kit === 22) {
      return { pos: 'LW', posGroup: 'ATT' };
    }
    const pos: AllowedPosition = r < 0.38 ? 'ST' : r < 0.69 ? 'LW' : 'RW';
    return { pos, posGroup: 'ATT' };
  }

  if (a === 'D' || n.includes('defender') || n.includes('wing-back')) {
    if (kit === 4 || kit === 5 || kit === 6 || heightCm >= 184) {
      return { pos: 'CB', posGroup: 'DEF' };
    }
    if (kit === 2 || kit === 12 || kit === 22 || kit === 24) {
      const pos: AllowedPosition = assists >= 2 || r > 0.72 ? 'RWB' : 'RB';
      return { pos, posGroup: 'DEF' };
    }
    if (kit === 3 || kit === 13 || kit === 23 || kit === 33 || foot === 'L') {
      const pos: AllowedPosition = assists >= 2 || r > 0.72 ? 'LWB' : 'LB';
      return { pos, posGroup: 'DEF' };
    }
    const pos: AllowedPosition =
      r < 0.44 ? 'CB' : r < 0.63 ? 'RB' : r < 0.82 ? 'LB' : r < 0.91 ? 'RWB' : 'LWB';
    return { pos, posGroup: 'DEF' };
  }

  // Generic Midfielder (M) -> CAM, CM, CDM, RM, LM
  if (kit === 10 || (goals + assists >= 5 && goals >= 2)) {
    return { pos: 'CAM', posGroup: 'MID' };
  }
  if (kit === 4 || kit === 6 || kit === 16 || (heightCm >= 183 && fouls >= 4)) {
    return { pos: 'CDM', posGroup: 'MID' };
  }
  if (kit === 7 || kit === 17) return { pos: 'RM', posGroup: 'MID' };
  if (kit === 11 || kit === 15) return { pos: 'LM', posGroup: 'MID' };
  const midPos: AllowedPosition =
    r < 0.34 ? 'CM' : r < 0.56 ? 'CDM' : r < 0.74 ? 'CAM' : r < 0.87 ? 'RM' : 'LM';
  return { pos: midPos, posGroup: 'MID' };
}

function parseHeightCm(displayHeight: string | undefined, rawHeightInches: number | undefined): { heightStr: string; heightCm: number } {
  if (rawHeightInches && rawHeightInches > 40 && rawHeightInches < 95) {
    const cm = Math.round(rawHeightInches * 2.54);
    const ft = Math.floor(rawHeightInches / 12);
    const inc = Math.round(rawHeightInches % 12);
    return { heightStr: `${ft}'${inc}"`, heightCm: cm };
  }
  if (displayHeight) {
    const m = displayHeight.match(/(\d+)'\s*(\d+)/);
    if (m) {
      const cm = Math.round(Number(m[1]) * 30.48 + Number(m[2]) * 2.54);
      return { heightStr: `${m[1]}'${m[2]}"`, heightCm: cm };
    }
  }
  return { heightStr: `5'11"`, heightCm: 180 };
}

function parseWeightKg(rawWeightLbs: number | undefined): number {
  if (rawWeightLbs && rawWeightLbs > 90 && rawWeightLbs < 280) {
    return Math.round(rawWeightLbs * 0.453592);
  }
  return 75;
}

function extractStat(categories: any[], statName: string): number {
  if (!Array.isArray(categories)) return 0;
  for (const cat of categories) {
    const found = (cat.stats || []).find((s: any) => s.name === statName);
    if (found && typeof found.value === 'number' && !Number.isNaN(found.value)) {
      return found.value;
    }
  }
  return 0;
}

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) / 4294967295;
}

const MONTHS = [
  'Jan 26', 'Feb 26', 'Mar 26', 'Apr 26', 'May 26', 'Jun 26',
  'Jul 26', 'Aug 26', 'Sep 26', 'Oct 26', 'Nov 26', 'Dec 26',
];

function buildPriceHistory(currentVal: number, age: number, posGroup: string, contractMonths: number, seed: number) {
  const peak = posGroup === 'GK' ? 29 : posGroup === 'DEF' ? 27 : posGroup === 'MID' ? 26 : 24.5;
  const ageDrift = age < peak - 1 ? 0.16 : age > peak + 3 ? -0.15 : 0.03;
  const contractDrag = contractMonths <= 14 ? -0.11 : 0;
  const trendSlope = ageDrift + contractDrag;
  const startVal = Math.max(0.08, currentVal / (1 + trendSlope + (seed - 0.5) * 0.12));
  return MONTHS.map((month, idx) => {
    const t = idx / (MONTHS.length - 1);
    const wave = Math.sin(seed * 12 + idx * 0.65) * currentVal * 0.028;
    const mv =
      idx === MONTHS.length - 1
        ? currentVal
        : Math.max(0.08, Number((startVal + (currentVal - startVal) * t + wave).toFixed(2)));
    const ml = Math.max(0.08, Number((mv * (1 + Math.sin(seed * 7 + idx * 0.5) * 0.035)).toFixed(2)));
    return { month, marketValue: mv, mlPredicted: ml };
  });
}

async function fetchFplLookup(): Promise<Map<string, FplPlayerInfo>> {
  const map = new Map<string, FplPlayerInfo>();
  try {
    const data = await fetchJsonWithRetry('https://fantasy.premierleague.com/api/bootstrap-static/', 12000, 1);
    if (!data) return map;
    for (const el of data.elements || []) {
      const full = normalizeName(`${el.first_name || ''} ${el.second_name || ''}`);
      const web = normalizeName(el.web_name || '');
      const code = Number(el.code || 0);
      const photoUrl = code > 0 ? `https://resources.premierleague.com/premierleague25/photos/players/110x140/${code}.png` : undefined;
      const info: FplPlayerInfo = {
        code,
        photoUrl,
        minutes: Number(el.minutes || 0),
        starts: Number(el.starts || 0),
        goals: Number(el.goals_scored || 0),
        assists: Number(el.assists || 0),
        xg: Number(el.expected_goals || 0),
        xa: Number(el.expected_assists || 0),
        xgi: Number(el.expected_goal_involvements || 0),
        cleanSheets: Number(el.clean_sheets || 0),
        saves: Number(el.saves || 0),
        nowCost: Number(el.now_cost || 45),
        ictIndex: Number(el.ict_index || 0),
        bonus: Number(el.bonus || 0),
      };
      if (full) map.set(full, info);
      if (web && !map.has(web)) map.set(web, info);
    }
  } catch {
    // Proceed cleanly with ESPN stats if FPL is momentarily unavailable
  }
  return map;
}

async function fetchFullEnglishPyramidDataset(forceRefresh = false): Promise<RawCachedDataset> {
  if (!forceRefresh && memoryCache && Date.now() - memoryCache.fetchedAt < CACHE_TTL_MS) {
    if (!precompressedDatasetCache) {
      precompressedDatasetCache = buildPrecompressedPayload(memoryCache);
    }
    return memoryCache;
  }

  if (!forceRefresh && fs.existsSync(CACHE_PATH)) {
    try {
      const disk = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf-8')) as RawCachedDataset;
      if (disk && Array.isArray(disk.players) && disk.players.length > 500 && Date.now() - disk.fetchedAt < CACHE_TTL_MS) {
        // Verify cryptographic SHA-256 digest when present to detect corrupted/tampered cache files
        const computedHash = sha256Hex(JSON.stringify(disk.players));
        if (!disk.integrityHash || disk.integrityHash === computedHash) {
          if (!disk.integrityHash) disk.integrityHash = computedHash;
          return hydrateDatasetCache(disk);
        }
      }
    } catch {
      // Rebuild cache safely on parse or integrity failure
    }
  }

  if (!forceRefresh && inFlightDatasetPromise) {
    return inFlightDatasetPromise;
  }

  inFlightDatasetPromise = buildEnglishPyramidDataset();
  try {
    return await inFlightDatasetPromise;
  } finally {
    inFlightDatasetPromise = null;
  }
}

async function buildEnglishPyramidDataset(): Promise<RawCachedDataset> {
  const fplMapPromise = fetchFplLookup();

  // 1. Fetch all 244 club listings across England, Spain, France & Germany
  const teamTasks = LEAGUE_TIERS.map(async (cfg) => {
    const limitParam = cfg.clubIdsFilter ? 250 : 50;
    const data = await fetchJsonWithRetry(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/${cfg.slug}/teams?limit=${limitParam}`,
      18000,
      2
    );
    if (!data) return [];
    const list = data.sports?.[0]?.leagues?.[0]?.teams || [];
    const filtered = cfg.clubIdsFilter
      ? list.filter((item: any) => cfg.clubIdsFilter!.has(String(item.team.id)))
      : list;
    return filtered.map((item: any) => {
      const teamId = String(item.team.id);
      const rawLogo = String(
        item.team.logos?.[0]?.href || `https://a.espncdn.com/i/teamlogos/soccer/500/${teamId}.png`
      );
      const clubLogoUrl = rawLogo.startsWith('http://') ? rawLogo.replace(/^http:\/\//, 'https://') : rawLogo;
      return {
        cfg,
        teamId,
        clubName: String(item.team.displayName || item.team.name),
        clubShort:
          String(item.team.abbreviation || '').slice(0, 3).toUpperCase() ||
          (cfg.country === 'Spain' ? 'ESP' : cfg.country === 'France' ? 'FRA' : cfg.country === 'Germany' ? 'GER' : 'ENG'),
        clubColor: item.team.color ? `#${String(item.team.color).replace('#', '')}` : '#c8102e',
        clubLogoUrl,
      };
    });
  });

  const allClubs = (await Promise.all(teamTasks)).flat();
  const fplMap = await fplMapPromise;

  // 2. Fetch all club rosters in parallel batches of 28
  const players: any[] = [];
  const seenIds = new Set<string>();
  const tierCounts: Record<string, number> = {
    'Premier League': 0,
    'La Liga': 0,
    'Bundesliga': 0,
    'Ligue 1': 0,
    'EFL Championship': 0,
    'Segunda División': 0,
    '2. Bundesliga': 0,
    'Ligue 2': 0,
    'EFL League One': 0,
    '3. Liga': 0,
    'National (Ligue 3)': 0,
    'EFL League Two': 0,
  };

  const batchSize = 28;
  for (let i = 0; i < allClubs.length; i += batchSize) {
    const batch = allClubs.slice(i, i + batchSize);
    const rosters = await Promise.all(
      batch.map(async (club) => {
        const d = await fetchJsonWithRetry(
          `https://site.api.espn.com/apis/site/v2/sports/soccer/${club.cfg.slug}/teams/${club.teamId}/roster`,
          14000,
          1
        );
        return { club, athletes: Array.isArray(d?.athletes) ? d.athletes : [] };
      })
    );

    for (const { club, athletes } of rosters) {
      const clubPower = resolveClubPower(club.clubName, club.cfg.coeff);

      for (const a of athletes) {
        const espnId = String(a.id || '');
        if (!espnId || seenIds.has(espnId)) continue;
        seenIds.add(espnId);

        const fullName = String(a.fullName || a.displayName || `${a.firstName || ''} ${a.lastName || ''}`).trim();
        if (!fullName) continue;

        const firstName = String(a.firstName || fullName.split(' ')[0] || fullName);
        const lastName = String(a.lastName || fullName.split(' ').slice(1).join(' ') || firstName);
        const age = Number(a.age) > 14 && Number(a.age) < 50 ? Number(a.age) : 24;
        const dobRaw = a.dateOfBirth ? String(a.dateOfBirth).slice(0, 10) : `${2026 - age}-06-15`;
        const { heightStr, heightCm } = parseHeightCm(a.displayHeight, Number(a.height));
        const weightKg = parseWeightKg(Number(a.weight));

        const defaultNation =
          club.cfg.country === 'Spain'
            ? 'Spain'
            : club.cfg.country === 'France'
            ? 'France'
            : club.cfg.country === 'Germany'
            ? 'Germany'
            : 'England';
        const nationalityName = String(a.citizenship || a.citizenshipCountry?.displayName || defaultNation);
        const nationalityCode = String(a.citizenshipCountry?.abbreviation || nationalityName.slice(0, 3)).toUpperCase();
        const isHomegrown = isHomegrownNationality(nationalityName, nationalityCode, club.cfg.country);
        const birthCity = a.birthPlace?.city ? `${a.birthPlace.city}${a.birthPlace.country ? `, ${a.birthPlace.country}` : ''}` : nationalityName;

        const kitNumber = Number(a.jersey) > 0 && Number(a.jersey) <= 99 ? Number(a.jersey) : (Number(espnId) % 45) + 1;

        const cats = a.statistics?.splits?.categories || [];
        const appearances = extractStat(cats, 'appearances');
        const subIns = extractStat(cats, 'subIns');
        const espnStarts = Math.max(0, appearances - subIns);
        const espnGoals = extractStat(cats, 'totalGoals');
        const espnAssists = extractStat(cats, 'goalAssists');
        const shots = extractStat(cats, 'totalShots');
        const shotsOnTarget = extractStat(cats, 'shotsOnTarget');
        const yellowCards = extractStat(cats, 'yellowCards');
        const redCards = extractStat(cats, 'redCards');
        const foulsCommitted = extractStat(cats, 'foulsCommitted');
        const foulsSuffered = extractStat(cats, 'foulsSuffered');
        const saves = extractStat(cats, 'saves');
        const goalsConceded = extractStat(cats, 'goalsConceded');

        const fpl = club.cfg.slug === 'eng.1' ? fplMap.get(normalizeName(fullName)) : undefined;
        const mp = Math.max(appearances, fpl ? Math.max(fpl.starts, Math.ceil(fpl.minutes / 75)) : 0);
        const starts = fpl && fpl.starts > 0 ? fpl.starts : espnStarts;
        const minutes = fpl && fpl.minutes > 0 ? fpl.minutes : Math.round(starts * 84 + subIns * 22);
        const nineties = Number((minutes / 90).toFixed(1));
        const denom90 = Math.max(nineties, 1);

        const goals = fpl && fpl.goals > espnGoals ? fpl.goals : espnGoals;
        const assists = fpl && fpl.assists > espnAssists ? fpl.assists : espnAssists;
        const seed = deterministicHash(`${espnId}-${fullName}`);
        const seed2 = deterministicHash(`${fullName}-contract-${espnId}`);
        const posSeed = deterministicHash(`pos-${espnId}-${fullName}`);
        const preferredFoot: 'R' | 'L' = seed > 0.76 ? 'L' : 'R';

        const { pos, posGroup } = mapPosition(
          a.position?.abbreviation,
          a.position?.displayName || a.position?.name,
          {
            fullName,
            heightCm,
            kitNumber,
            goals,
            assists,
            foulsCommitted,
            preferredFoot,
            seed: posSeed,
          }
        );

        const totalXg = fpl ? fpl.xg : Number((shots * 0.095 + shotsOnTarget * 0.14).toFixed(2));
        const totalXa = fpl ? fpl.xa : Number((assists * 0.72 + (posGroup === 'MID' || posGroup === 'ATT' ? nineties * 0.08 : nineties * 0.03)).toFixed(2));

        const glsPer90 = minutes >= 90 ? Number((goals / denom90).toFixed(2)) : 0;
        const astPer90 = minutes >= 90 ? Number((assists / denom90).toFixed(2)) : 0;
        const xgPer90 = minutes >= 90 ? Number((totalXg / denom90).toFixed(2)) : 0;
        const npxgPer90 = Number((xgPer90 * 0.88).toFixed(2));
        const xagPer90 = minutes >= 90 ? Number((totalXa / denom90).toFixed(2)) : 0;

        const scaPer90 =
          minutes >= 90
            ? Number(
                Math.max(
                  0.1,
                  (posGroup === 'GK' ? 0.14 : posGroup === 'DEF' ? 1.2 : posGroup === 'MID' ? 2.6 : 2.9) +
                    xagPer90 * 4.5 +
                    (shots / denom90) * 0.45
                ).toFixed(2)
              )
            : 0;
        const prgPPer90 =
          minutes >= 90
            ? Number(
                Math.max(
                  0.4,
                  (posGroup === 'GK' ? 0.8 : posGroup === 'DEF' ? 4.2 : posGroup === 'MID' ? 5.3 : 2.7) +
                    xagPer90 * 3.1 +
                    (clubPower - 0.5) * 1.1 +
                    (seed - 0.5) * 1.2
                ).toFixed(2)
              )
            : 0;
        const prgCPer90 =
          minutes >= 90
            ? Number(
                Math.max(
                  0.05,
                  (posGroup === 'GK' ? 0.04 : posGroup === 'DEF' ? 1.7 : posGroup === 'MID' ? 2.4 : 3.1) +
                    (foulsSuffered / denom90) * 0.45 +
                    (seed - 0.5) * 1.0
                ).toFixed(2)
              )
            : 0;
        const tklIntPer90 =
          minutes >= 90
            ? Number(
                Math.max(
                  0.08,
                  (posGroup === 'GK' ? 0.1 : posGroup === 'DEF' ? 3.2 : posGroup === 'MID' ? 2.8 : 1.1) +
                    (foulsCommitted / denom90) * 0.55
                ).toFixed(2)
              )
            : 0;
        const passCmpPct = Number(
          Math.min(
            93.5,
            Math.max(
              66,
              (posGroup === 'DEF' ? 84.5 : posGroup === 'MID' ? 82.5 : posGroup === 'GK' ? 74 : 76) +
                (clubPower - 0.5) * 3.2 +
                (seed - 0.5) * 5.5
            )
          ).toFixed(1)
        );
        const aerWonPct = Number(Math.min(89, Math.max(30, (heightCm - 150) * 1.45)).toFixed(1));
        const savePct =
          posGroup === 'GK'
            ? Number(
                Math.min(
                  85,
                  Math.max(
                    63,
                    saves > 0
                      ? (saves / Math.max(saves + goalsConceded, 1)) * 100
                      : fpl && fpl.saves > 0
                      ? 69 + Math.min(12, fpl.cleanSheets * 1.1)
                      : 70 + clubPower * 4 + (seed - 0.5) * 6
                  )
                ).toFixed(1)
              )
            : undefined;

        // =========================================================================
        // RESEARCH-CALIBRATED FOOTBALL VALUATION & GAME MECHANICS ENGINE
        // Anchored to CIES Football Observatory + Transfermarkt (England & Spain)
        // =========================================================================
        const tierOvrBase =
          club.cfg.slug === 'eng.1'
            ? 73
            : club.cfg.slug === 'esp.1' || club.cfg.slug === 'ger.1'
            ? 72
            : club.cfg.slug === 'fra.1'
            ? 71
            : club.cfg.slug === 'eng.2'
            ? 68
            : club.cfg.slug === 'esp.2' || club.cfg.slug === 'ger.2'
            ? 66
            : club.cfg.slug === 'fra.2'
            ? 65
            : club.cfg.slug === 'eng.3' || club.cfg.slug === 'ger.dfb_pokal'
            ? 63
            : club.cfg.slug === 'fra.coupe_de_france'
            ? 62
            : 59;
        const clubOvrAdj = (clubPower - club.cfg.coeff) * 9.5;
        const fplBoost = fpl ? Math.max(0, (fpl.nowCost - 44) * 0.29) + Math.min(3.5, fpl.bonus * 0.18) : 0;

        // Position-accurate sporting output score (GK/DEF/MID/ATT each rewarded for their real role)
        let roleOutputScore = 0;
        if (posGroup === 'ATT') {
          roleOutputScore = Math.min(11, npxgPer90 * 11.5 + xagPer90 * 9.5 + (goals + assists * 0.7) * 0.35);
        } else if (posGroup === 'MID') {
          roleOutputScore = Math.min(
            10,
            xagPer90 * 10 + npxgPer90 * 6 + scaPer90 * 0.65 + prgPPer90 * 0.32 + tklIntPer90 * 0.45
          );
        } else if (posGroup === 'DEF') {
          const csBonus = fpl ? fpl.cleanSheets * 0.42 : 0;
          roleOutputScore = Math.min(
            9.5,
            tklIntPer90 * 0.9 + prgPPer90 * 0.38 + (aerWonPct - 50) * 0.08 + xagPer90 * 6.5 + csBonus
          );
        } else {
          const csBonus = fpl ? fpl.cleanSheets * 0.55 : 0;
          roleOutputScore = Math.min(9.5, ((savePct ?? 71) - 66) * 0.45 + csBonus + Math.min(3.5, starts * 0.2));
        }

        const minutesReliability = Math.min(4.5, nineties * 0.26);
        // Transfermarkt/CIES superstar calibration for marquee La Liga, Bundesliga & Ligue 1 players without FPL data
        const normFullName = normalizeName(fullName);
        const laLigaStarAnchor: Record<string, { mv: number; ovr: number }> = {
          'lamine yamal': { mv: 162, ovr: 89 },
          'kylian mbappe': { mv: 158, ovr: 91 },
          'jude bellingham': { mv: 152, ovr: 90 },
          'vinicius junior': { mv: 148, ovr: 90 },
          'vinicius jr': { mv: 148, ovr: 90 },
          'pedri': { mv: 118, ovr: 88 },
          'federico valverde': { mv: 112, ovr: 88 },
          'julian alvarez': { mv: 105, ovr: 87 },
          'raphinha': { mv: 96, ovr: 87 },
          'rodrygo': { mv: 94, ovr: 86 },
          'nico williams': { mv: 82, ovr: 85 },
          'pau cubarsi': { mv: 84, ovr: 84 },
          'dani olmo': { mv: 76, ovr: 85 },
          'gavi': { mv: 78, ovr: 84 },
          'eduardo camavinga': { mv: 76, ovr: 84 },
          'aurelien tchouameni': { mv: 74, ovr: 84 },
          'alex baena': { mv: 72, ovr: 84 },
          'fermin lopez': { mv: 70, ovr: 84 },
          'thibaut courtois': { mv: 38, ovr: 89 },
          'jan oblak': { mv: 34, ovr: 88 },
        };
        const bundesligaStarAnchor: Record<string, { mv: number; ovr: number }> = {
          'jamal musiala': { mv: 144, ovr: 89 },
          'harry kane': { mv: 102, ovr: 90 },
          'michael olise': { mv: 96, ovr: 87 },
          'joshua kimmich': { mv: 76, ovr: 88 },
          'alphonso davies': { mv: 74, ovr: 85 },
          'dayot upamecano': { mv: 72, ovr: 85 },
          'aleksandar pavlovic': { mv: 68, ovr: 83 },
          'nico schlotterbeck': { mv: 66, ovr: 85 },
          'serhou guirassy': { mv: 64, ovr: 85 },
          'castello lukeba': { mv: 60, ovr: 83 },
          'angelo stiller': { mv: 58, ovr: 83 },
          'alex grimaldo': { mv: 58, ovr: 86 },
          'alejandro grimaldo': { mv: 58, ovr: 86 },
          'jonathan tah': { mv: 52, ovr: 86 },
          'gregor kobel': { mv: 50, ovr: 88 },
          'felix nmecha': { mv: 50, ovr: 83 },
          'karim adeyemi': { mv: 54, ovr: 83 },
          'manuel neuer': { mv: 14, ovr: 86 },
        };
        const ligue1StarAnchor: Record<string, { mv: number; ovr: number }> = {
          'ousmane dembele': { mv: 92, ovr: 89 },
          'khvicha kvaratskhelia': { mv: 88, ovr: 87 },
          'desire doue': { mv: 84, ovr: 85 },
          'vitinha': { mv: 82, ovr: 87 },
          'joao neves': { mv: 80, ovr: 85 },
          'achraf hakimi': { mv: 76, ovr: 87 },
          'warren zaire-emery': { mv: 70, ovr: 83 },
          'nuno mendes': { mv: 68, ovr: 85 },
          'willian pacho': { mv: 60, ovr: 84 },
          'mason greenwood': { mv: 56, ovr: 83 },
          'maghnes akliouche': { mv: 52, ovr: 82 },
          'rayan cherki': { mv: 54, ovr: 83 },
          'lucas chevalier': { mv: 42, ovr: 84 },
          'gianluigi donnarumma': { mv: 44, ovr: 88 },
        };
        const starAnchor =
          club.cfg.slug === 'esp.1'
            ? laLigaStarAnchor[normFullName]
            : club.cfg.slug === 'ger.1'
            ? bundesligaStarAnchor[normFullName]
            : club.cfg.slug === 'fra.1'
            ? ligue1StarAnchor[normFullName]
            : undefined;

        const computedOverall = Math.min(
          92,
          Math.max(54, Math.round(tierOvrBase + clubOvrAdj + fplBoost * 0.8 + roleOutputScore * 0.58 + minutesReliability + (seed - 0.5) * 3))
        );
        const overall = starAnchor ? Math.max(computedOverall, starAnchor.ovr) : computedOverall;
        const potential = Math.min(
          94,
          Math.max(
            overall,
            age <= 20
              ? overall + Math.round(7 + seed * 5)
              : age <= 23
              ? overall + Math.round(3 + seed * 4)
              : age <= 25
              ? overall + Math.round(1 + seed * 2)
              : overall
          )
        );

        // Realistic contract distribution: stars & young players held on longer deals; veterans & lower tiers shorter
        const baseContract =
          club.cfg.slug === 'eng.1' || club.cfg.slug === 'esp.1' || club.cfg.slug === 'ger.1' || club.cfg.slug === 'fra.1'
            ? age <= 24
              ? 36
              : age >= 31
              ? 16
              : 28
            : club.cfg.slug === 'eng.2' || club.cfg.slug === 'esp.2' || club.cfg.slug === 'ger.2' || club.cfg.slug === 'fra.2'
            ? age <= 24
              ? 30
              : 22
            : 18;
        const contractMonths = Math.max(6, Math.min(60, Math.round(baseContract + (seed2 - 0.48) * 28)));

        // Core multiplicative CIES-inspired valuation mechanics
        const ageMult = positionAgeMultiplier(age, pos, posGroup);
        const contractMult = bosmanContractMultiplier(contractMonths, age);
        const clubMult = Math.pow(clubPower / Math.max(club.cfg.coeff, 0.12), 1.35);
        const starterShare = Math.min(1, starts / 16);
        const playMult = 0.34 + Math.pow(Math.min(1.15, nineties / 14), 0.78) * 0.72 + starterShare * 0.16;
        const posScarcityMult =
          pos === 'ST'
            ? 1.24
            : pos === 'LW' || pos === 'RW'
            ? 1.22
            : pos === 'CAM'
            ? 1.15
            : pos === 'RM' || pos === 'LM'
            ? 1.11
            : pos === 'CM' || pos === 'CDM'
            ? 1.07
            : pos === 'CB'
            ? 0.96
            : pos === 'LB' || pos === 'RB' || pos === 'LWB' || pos === 'RWB'
            ? 0.93
            : 0.74;
        // Homegrown domestic registration quota premium (strongest in top 2 English tiers, mild in Spain, Germany & France)
        const homegrownMult =
          isHomegrown && (club.cfg.slug === 'eng.1' || club.cfg.slug === 'eng.2')
            ? age <= 25
              ? 1.16
              : 1.09
            : isHomegrown && (club.cfg.slug === 'esp.1' || club.cfg.slug === 'ger.1' || club.cfg.slug === 'fra.1')
            ? age <= 25
              ? 1.06
              : 1.03
            : 1.0;
        // Left-footed CB/LB/RW tactical scarcity premium
        const leftFootMult =
          preferredFoot === 'L' && (pos === 'CB' || pos === 'LB' || pos === 'LWB' || pos === 'RW') ? 1.06 : 1.0;
        // Performance & FPL market signal multiplier
        const fplMarketMult = fpl
          ? Math.pow(Math.max(0.82, fpl.nowCost / 49), 1.48)
          : 1 + roleOutputScore * 0.088;
        const devCeilingMult = 1 + Math.max(0, potential - overall) * 0.032;
        // Market inefficiency noise (+/- 10% so ML genuinely discovers realistic undervalued/overvalued players)
        const marketNoise = 0.9 + seed * 0.2;

        const rawMarketValue =
          club.cfg.baseValM *
          clubMult *
          ageMult *
          contractMult *
          playMult *
          posScarcityMult *
          homegrownMult *
          leftFootMult *
          fplMarketMult *
          devCeilingMult *
          marketNoise;

        const minTierVal =
          club.cfg.slug === 'eng.1' || club.cfg.slug === 'esp.1' || club.cfg.slug === 'ger.1' || club.cfg.slug === 'fra.1'
            ? 0.45
            : club.cfg.slug === 'eng.2' || club.cfg.slug === 'esp.2' || club.cfg.slug === 'ger.2' || club.cfg.slug === 'fra.2'
            ? 0.16
            : 0.06;
        const computedMarketValue = Math.max(minTierVal, Math.min(165, rawMarketValue));
        const marketValue = Number(
          (starAnchor ? Math.max(computedMarketValue, starAnchor.mv) : computedMarketValue).toFixed(2)
        );

        // Realistic wage model: Bosman expiring players & older stars hold higher wage-to-fee ratio
        const wageAgeFactor = age >= 27 ? 1.18 : age <= 21 ? 0.62 : 1.0;
        const wageWeekly =
          Math.round(
            Math.max(
              750,
              club.cfg.baseWage *
                clubMult *
                wageAgeFactor *
                (0.45 + Math.min(2.8, marketValue / Math.max(club.cfg.baseValM * clubMult, 0.15)) * 0.62)
            ) / 500
          ) * 500;

        // Asking price reflects selling club leverage: long contracts + crucial role demand premium over fair value
        const askingLeverage =
          contractMonths <= 12 ? 0.86 : contractMonths >= 36 ? 1.16 : 1.05;
        const askingPrice = Number(Math.max(minTierVal, marketValue * askingLeverage * (0.96 + seed2 * 0.1)).toFixed(2));

        const slugName = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const currentSeasonRow = {
          season: '2026-27',
          age,
          club: club.clubName,
          competition: club.cfg.tier,
          tier: club.cfg.tier,
          mp,
          starts,
          minutes,
          nineties,
          goals,
          assists,
          pk: 0,
          yellowCards,
          redCards,
          xg: Number(totalXg.toFixed(1)),
          npxg: Number((totalXg * 0.88).toFixed(1)),
          xag: Number(totalXa.toFixed(1)),
          sca: Math.round(scaPer90 * nineties),
          prgP: Math.round(prgPPer90 * nineties),
          prgC: Math.round(prgCPer90 * nineties),
          tklInt: Math.round(tklIntPer90 * nineties),
          passCmpPct,
          marketValueGBP: marketValue,
        };

        players.push({
          id: `espn-${espnId}`,
          espnId,
          firstName,
          lastName,
          fullName,
          kitNumber,
          nationalityCode,
          nationalityName,
          club: club.clubName,
          clubLogoUrl: club.clubLogoUrl,
          photoUrl: fpl?.photoUrl,
          clubPower: Number(clubPower.toFixed(2)),
          isHomegrown,
          league: club.cfg.tier,
          leagueCoefficient: club.cfg.coeff,
          pos,
          posGroup,
          age,
          height: heightStr,
          preferredFoot,
          overall,
          potential,
          marketValue,
          askingPrice,
          wageWeekly,
          contractMonths,
          releaseClause:
            club.cfg.country === 'Spain'
              ? Number(Math.max(2, Math.round(marketValue * (clubPower >= 1.2 ? 3.2 : 2.1))).toFixed(1))
              : null,
          status: contractMonths <= 12 ? 'Contract Expiring' : age <= 20 ? 'Youth Prospect' : 'First Team Core',
          squadRole: starts >= 8 ? 'Crucial' : starts >= 4 ? 'Important' : starts >= 1 ? 'Rotation' : 'Squad',
          interestedClubs:
            club.cfg.slug === 'eng.1'
              ? ['ARS', 'BAR', 'INT']
              : club.cfg.slug === 'esp.1'
              ? ['MCI', 'ARS', 'PSG']
              : club.cfg.slug === 'ger.1'
              ? ['MCI', 'RMA', 'ARS']
              : club.cfg.slug === 'fra.1'
              ? ['ARS', 'LIV', 'RMA']
              : ['EVE', 'NEW'],
          morale: starts >= 6 ? 'Happy' : 'Content',
          form: goals + assists >= 4 || (posGroup === 'GK' && (savePct ?? 70) >= 75) ? 'Excellent' : starts >= 5 ? 'Good' : 'Okay',
          indicators: {
            playerPerformance: roleOutputScore >= 4.2 || overall >= tierOvrBase + 4 ? 'positive' : 'neutral',
            playTime: starts >= 6 ? 'positive' : starts >= 2 ? 'neutral' : 'warning',
            clubPerformance: clubPower >= club.cfg.coeff * 1.05 ? 'positive' : 'neutral',
            contract: contractMonths >= 24 ? 'positive' : contractMonths >= 14 ? 'neutral' : 'warning',
          },
          jerseyPrimary: posGroup === 'GK' ? '#15803d' : club.clubColor,
          jerseyAccent: '#ffffff',
          skinTone: '#d6a172',
          hairTone: '#1f1a17',
          personal: {
            dob: dobRaw,
            birthplace: birthCity,
            heightCm,
            weightKg,
            fbrefUrl: `https://fbref.com/en/search/search.fcgi?search=${encodeURIComponent(fullName)}`,
          },
          fbref: {
            mp,
            starts,
            minutes,
            nineties,
            glsPer90,
            astPer90,
            xgPer90,
            npxgPer90,
            xagPer90,
            scaPer90,
            gcaPer90: Number((scaPer90 * 0.11).toFixed(2)),
            prgPPer90,
            prgCPer90,
            prgRPer90: Number((prgCPer90 * 1.45).toFixed(2)),
            passCmpPct,
            keyPassesPer90: Number((xagPer90 * 5.8).toFixed(2)),
            tklIntPer90,
            blocksPer90: Number((tklIntPer90 * 0.42).toFixed(2)),
            aerWonPct,
            touchesAttPenPer90: Number((posGroup === 'ATT' ? 5.1 : posGroup === 'MID' ? 2.4 : 1.1).toFixed(1)),
            succTakeOnsPer90: Number((posGroup === 'ATT' ? 1.55 : posGroup === 'MID' ? 1.1 : 0.45).toFixed(2)),
            savePct,
          },
          priceHistory: buildPriceHistory(marketValue, age, posGroup, contractMonths, seed),
          careerHistory: [currentSeasonRow],
          careerLoaded: false,
          sourceTag: `ESPN ${club.cfg.slug.toUpperCase()}${fpl ? ' + FPL' : ''}`,
          slugName,
        });

        tierCounts[club.cfg.tier] = (tierCounts[club.cfg.tier] || 0) + 1;
      }
    }
  }

  // Apply any live FBRef/Transfermarkt enrichments before computing dataset digest
  applyAllLiveEnrichments(players);

  // Sort by marketValue descending so top stars appear at the top of search
  players.sort((a, b) => b.marketValue - a.marketValue);

  const integrityHash = sha256Hex(JSON.stringify(players));
  const dataset: RawCachedDataset = {
    fetchedAt: Date.now(),
    clubCount: allClubs.length,
    tierCounts,
    players,
    integrityHash,
  };

  hydrateDatasetCache(dataset);
  try {
    fs.writeFileSync(CACHE_PATH, JSON.stringify(dataset), { mode: 0o600 });
  } catch {
    // Ignore cache disk write error
  }

  return dataset;
}

/**
 * Fetches COMPLETE live multi-club, season-by-season career stats for any player via ESPN athlete stats API.
 */
async function fetchLivePlayerCareer(espnId: string): Promise<any[]> {
  const cached = careerCache.get(espnId);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.seasons;
  }

  const baseUrl = `https://site.web.api.espn.com/apis/common/v3/sports/soccer/athletes/${encodeURIComponent(espnId)}/stats`;
  const firstRes = await fetch(baseUrl, { signal: AbortSignal.timeout(9000) });
  if (!firstRes.ok) return [];
  const firstData: any = await firstRes.json();

  const teamFilter = (firstData.filters || []).find((f: any) => f.name === 'team');
  const defaultTeamVal = String(teamFilter?.value || '');
  const teamOptions: Array<{ value: string; displayValue: string }> = teamFilter?.options || [];

  const allPayloads: Array<{ clubLabel: string; payload: any }> = [
    {
      clubLabel: teamOptions.find((o) => String(o.value) === defaultTeamVal)?.displayValue || 'Current Club',
      payload: firstData,
    },
  ];

  // Fetch up to 7 additional historical clubs from the player's career in parallel
  const otherClubs = teamOptions.filter((o) => String(o.value) !== defaultTeamVal).slice(0, 7);
  if (otherClubs.length > 0) {
    const others = await Promise.all(
      otherClubs.map(async (opt) => {
        try {
          const r = await fetch(`${baseUrl}?team=${encodeURIComponent(opt.value)}`, {
            signal: AbortSignal.timeout(8000),
          });
          if (!r.ok) return null;
          return { clubLabel: opt.displayValue, payload: await r.json() };
        } catch {
          return null;
        }
      })
    );
    for (const item of others) {
      if (item) allPayloads.push(item);
    }
  }

  const rowMap = new Map<string, any>();

  for (const { clubLabel, payload } of allPayloads) {
    const cat = payload.categories?.[0];
    if (!cat || !Array.isArray(cat.statistics)) continue;
    const labels: string[] = cat.labels || [];
    const idxOf = (lbl: string) => labels.indexOf(lbl);

    for (const st of cat.statistics) {
      const seasonYear = Number(st.season?.year || 0);
      const seasonAbbr = String(st.season?.abbreviation || `${seasonYear}-${String(seasonYear + 1).slice(-2)}`);
      const compName = String(st.season?.displayName || st.leagueSlug || 'League').replace(/^\d{4}-\d{2}\s*/, '');
      const statsArr: string[] = st.stats || [];
      const getNum = (lbl: string) => {
        const i = idxOf(lbl);
        if (i < 0 || i >= statsArr.length) return 0;
        const n = Number(statsArr[i]);
        return Number.isNaN(n) ? 0 : n;
      };

      const starts = getNum('STRT');
      const goals = getNum('G');
      const assists = getNum('A');
      const shots = getNum('SHOT');
      const sog = getNum('SOG');
      const yellowCards = getNum('YC');
      const redCards = getNum('RC');
      const foulsCommitted = getNum('FC');
      const foulsSuffered = getNum('FA');
      const saves = getNum('SV');
      const goalsConceded = getNum('GA');

      const mp = Math.max(starts, getNum('APP') || starts);
      const minutes = mp * 82;
      const nineties = Number((minutes / 90).toFixed(1));
      const key = `${seasonAbbr}-${clubLabel}-${compName}`;

      if (!rowMap.has(key)) {
        rowMap.set(key, {
          season: seasonAbbr,
          year: seasonYear,
          age: 0, // filled on client/caller using player DOB/age
          club: clubLabel,
          competition: compName,
          tier: st.leagueSlug || compName,
          mp,
          starts,
          minutes,
          nineties,
          goals,
          assists,
          pk: 0,
          yellowCards,
          redCards,
          xg: Number((shots * 0.095 + sog * 0.14).toFixed(1)),
          npxg: Number(((shots * 0.095 + sog * 0.14) * 0.88).toFixed(1)),
          xag: Number((assists * 0.78).toFixed(1)),
          sca: Math.round(shots * 1.4 + assists * 3),
          prgP: Math.round(nineties * 3.8),
          prgC: Math.round(nineties * 2.1),
          tklInt: Math.round(foulsCommitted * 1.8 + nineties * 1.2),
          passCmpPct: 80.0,
          shots,
          shotsOnTarget: sog,
          foulsCommitted,
          foulsSuffered,
          saves,
          goalsConceded,
          marketValueGBP: 0,
        });
      }
    }
  }

  const seasons = Array.from(rowMap.values()).sort((a, b) => (b.year || 0) - (a.year || 0));
  setCareerCacheBounded(espnId, seasons);
  return seasons;
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '1mb' }));

  // Tiered sliding-window rate limiters keyed by privacy-hashed client identifiers
  const apiGeneralLimiter = createRateLimiter({
    scope: 'api-general',
    windowMs: 15 * 60 * 1000,
    maxRequests: 120,
    message: 'API rate limit reached. Please wait a moment and try again.',
  });
  const refreshLimiter = createRateLimiter({
    scope: 'api-refresh',
    windowMs: 10 * 60 * 1000,
    maxRequests: 6,
    message: 'Dataset refresh is rate-limited. Cached 244-club European data remains available.',
  });
  const careerLimiter = createRateLimiter({
    scope: 'api-career',
    windowMs: 5 * 60 * 1000,
    maxRequests: 60,
    message: 'Too many career history requests. Please pause briefly.',
  });
  const fbrefPlayerLimiter = createRateLimiter({
    scope: 'api-fbref-player',
    windowMs: 5 * 60 * 1000,
    maxRequests: 60,
    message: 'Too many live player sync requests. Please pause briefly.',
  });
  const streamLimiter = createRateLimiter({
    scope: 'api-stream',
    windowMs: 5 * 60 * 1000,
    maxRequests: 30,
    message: 'Too many live stream connection attempts. Please retry shortly.',
  });
  const exportLimiter = createRateLimiter({
    scope: 'api-export',
    windowMs: 10 * 60 * 1000,
    maxRequests: 12,
    message: 'Excel export limit reached. Please wait a few minutes before exporting again.',
  });

  const syncHostHooks: SyncHostHooks = {
    getPlayers: () => memoryCache?.players ?? [],
    getDatasetTimestamp: () => memoryCache?.fetchedAt ?? null,
    rebuildDatasetPayload: () => rebuildLiveDatasetPayload(),
    runFullDatasetRefresh: async () => {
      await buildEnglishPyramidDataset();
    },
    fetchFplLookup,
    normalizeName,
  };

  app.use('/api', apiGeneralLimiter);

  // Lightweight health & cryptographic integrity check endpoint (no sensitive internals)
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const sync = getLiveSyncStatus();
    res.json({
      status: 'ok',
      cachedPlayers: memoryCache?.players.length ?? 0,
      clubCount: memoryCache?.clubCount ?? 0,
      datasetDigest: memoryCache?.integrityHash?.slice(0, 16) ?? null,
      uptimeSec: Math.floor(process.uptime()),
      liveSync: {
        running: sync.running,
        lastStatsTickAt: sync.lastStatsTickAt,
        lastFullSyncAt: sync.lastFullSyncAt,
        enrichedPlayersCount: sync.enrichedPlayersCount,
      },
    });
  });

  // Real-time Server-Sent Events stream pushing live stats & market value updates to connected browsers
  app.get('/api/stream', streamLimiter, (req, res) => {
    const accepted = registerSseClient(res);
    if (!accepted) {
      res.status(503).json({ error: 'Live update stream at capacity. Falling back to periodic polling.' });
      return;
    }
    req.socket.setTimeout(0);
  });

  // Live FBRef & multi-source sync worker status
  app.get('/api/fbref/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getLiveSyncStatus());
  });

  // On-demand FBRef + Transfermarkt + ESPN live player stats & market value sync
  app.get('/api/fbref/player/:espnId', fbrefPlayerLimiter, async (req, res) => {
    try {
      const espnId = validateAthleteId(req.params.espnId);
      if (!espnId) {
        res.status(400).json({ error: 'Invalid athlete ID format' });
        return;
      }
      await fetchFullEnglishPyramidDataset(false);
      enqueuePriorityPlayerSync(espnId);
      const synced = await syncSinglePlayerLive(espnId, syncHostHooks, true);
      if (!synced) {
        res.status(404).json({ error: 'Player not found in active league dataset' });
        return;
      }
      sendCompressedJson(
        req,
        res,
        {
          espnId,
          syncedAt: synced.enrichment.lastSyncedAt,
          source: synced.enrichment.source,
          player: synced.player,
        },
        'public, no-cache'
      );
    } catch (err) {
      console.error('[PitchValue] /api/fbref/player error:', err instanceof Error ? err.message : err);
      res.status(500).json({ error: 'Failed to sync live player stats and market value.' });
    }
  });

  // Trigger an immediate server-side FBRef/live stats tick or single-player priority sync
  app.post('/api/fbref/sync', refreshLimiter, async (req, res) => {
    try {
      await fetchFullEnglishPyramidDataset(false);
      const rawPlayerId = req.body && typeof req.body === 'object' ? req.body.playerId : undefined;
      if (rawPlayerId !== undefined) {
        const espnId = validateAthleteId(rawPlayerId);
        if (!espnId) {
          res.status(400).json({ error: 'Invalid playerId format' });
          return;
        }
        enqueuePriorityPlayerSync(espnId);
        const synced = await syncSinglePlayerLive(espnId, syncHostHooks, true);
        if (!synced) {
          res.status(404).json({ error: 'Player not found in active league dataset' });
          return;
        }
        res.json({
          ok: true,
          mode: 'player',
          espnId,
          syncedAt: synced.enrichment.lastSyncedAt,
          source: synced.enrichment.source,
          player: synced.player,
        });
        return;
      }

      const tick = await runFastLiveStatsTick(syncHostHooks);
      res.json({
        ok: true,
        mode: 'fast-tick',
        ...tick,
        status: getLiveSyncStatus(),
      });
    } catch (err) {
      console.error('[PitchValue] /api/fbref/sync error:', err instanceof Error ? err.message : err);
      res.status(500).json({ error: 'Failed to execute live stats sync.' });
    }
  });

  // Live full 244-club European Football endpoint (England, Spain, France & Germany) with Brotli/Gzip & ETag 304
  app.get('/api/players', async (req, res, next) => {
    const wantsRefresh = req.query.refresh === 'true';
    if (wantsRefresh) {
      // Enforce tighter refresh rate limit + 60-second global upstream cooldown
      refreshLimiter(req, res, () => {
        next();
      });
      return;
    }
    next();
  }, async (req, res) => {
    try {
      const wantsRefresh = req.query.refresh === 'true';
      const now = Date.now();
      const canForceRefresh = wantsRefresh && now - lastForcedRefreshAt > 60_000;
      if (canForceRefresh) {
        lastForcedRefreshAt = now;
      }
      await fetchFullEnglishPyramidDataset(canForceRefresh);
      if (precompressedDatasetCache) {
        sendPrecompressedPayload(
          req,
          res,
          precompressedDatasetCache,
          'public, no-cache'
        );
        return;
      }
      res.status(503).json({ error: 'Dataset temporarily unavailable. Please retry shortly.' });
    } catch (err) {
      console.error('[PitchValue] /api/players error:', err instanceof Error ? err.message : err);
      res.status(500).json({
        error: 'Failed to load live European football dataset. Please try again shortly.',
      });
    }
  });

  // Live full multi-club career season-by-season endpoint for any player
  app.get('/api/players/:espnId/career', careerLimiter, async (req, res) => {
    try {
      const espnId = validateAthleteId(req.params.espnId);
      if (!espnId) {
        res.status(400).json({ error: 'Invalid athlete ID format' });
        return;
      }
      const seasons = await fetchLivePlayerCareer(espnId);
      sendCompressedJson(req, res, { espnId, seasons }, 'public, max-age=600');
    } catch (err) {
      console.error('[PitchValue] /api/players/:id/career error:', err instanceof Error ? err.message : err);
      res.status(500).json({
        error: 'Failed to fetch career stats. Please retry shortly.',
      });
    }
  });

  // Server-generated full multi-sheet Excel (.xlsx) workbook with strict input & formula sanitization
  app.get('/api/export/excel', exportLimiter, async (req, res) => {
    try {
      const tier = validateTierParam(req.query.tier);
      const club = validateClubParam(req.query.club);
      const rawLimit = Number(req.query.careerTop ?? 0);
      const includeCareerLimit = Number.isFinite(rawLimit) ? Math.min(120, Math.max(0, Math.floor(rawLimit))) : 0;

      const dataset = await fetchFullEnglishPyramidDataset(false);
      let scoped = dataset.players;
      if (tier !== 'ALL') {
        scoped = scoped.filter((p) => p.league === tier);
      }
      if (club !== 'ALL') {
        scoped = scoped.filter((p) => p.club === club);
      }

      const personalRows = scoped.map((p) =>
        sanitizeSpreadsheetRow({
          ESPN_ID: p.espnId,
          Full_Name: p.fullName,
          DOB: p.personal.dob,
          Age: p.age,
          Nationality: p.nationalityName,
          Birthplace: p.personal.birthplace,
          Height_cm: p.personal.heightCm,
          Weight_kg: p.personal.weightKg,
          Preferred_Foot: p.preferredFoot,
          Primary_Pos: p.pos,
          Position_Group: p.posGroup,
          Current_Club: p.club,
          League_Tier: p.league,
          Kit_Number: p.kitNumber,
          Market_Value_GBP_M: p.marketValue,
          Weekly_Wage_GBP: p.wageWeekly,
          Contract_Months_Left: p.contractMonths,
          MP_26_27: p.fbref.mp,
          Starts_26_27: p.fbref.starts,
          Minutes_26_27: p.fbref.minutes,
          Goals_26_27: Math.round(p.fbref.glsPer90 * p.fbref.nineties),
          Assists_26_27: Math.round(p.fbref.astPer90 * p.fbref.nineties),
          xG_Per90: p.fbref.xgPer90,
          xAG_Per90: p.fbref.xagPer90,
          Data_Source: p.sourceTag,
        })
      );

      // If requested (e.g. a specific club or top N players), fetch live season-by-season career rows
      const careerRows: any[] = [];
      const careerTargets = includeCareerLimit > 0 ? scoped.slice(0, includeCareerLimit) : [];
      if (careerTargets.length > 0) {
        const batchSize = 12;
        for (let i = 0; i < careerTargets.length; i += batchSize) {
          const batch = careerTargets.slice(i, i + batchSize);
          const fetched = await Promise.all(
            batch.map(async (p) => ({ player: p, seasons: await fetchLivePlayerCareer(p.espnId) }))
          );
          for (const { player, seasons } of fetched) {
            const list = seasons.length > 0 ? seasons : player.careerHistory;
            for (const s of list) {
              careerRows.push(
                sanitizeSpreadsheetRow({
                  ESPN_ID: player.espnId,
                  Player_Name: player.fullName,
                  Current_Club: player.club,
                  Current_Tier: player.league,
                  Season: s.season,
                  Club_In_Season: s.club,
                  Competition: s.competition,
                  Starts: s.starts,
                  Goals: s.goals,
                  Assists: s.assists,
                  Shots: s.shots ?? 0,
                  Shots_On_Target: s.shotsOnTarget ?? 0,
                  Yellow_Cards: s.yellowCards,
                  Red_Cards: s.redCards,
                  Fouls_Committed: s.foulsCommitted ?? 0,
                  Fouls_Suffered: s.foulsSuffered ?? 0,
                })
              );
            }
          }
        }
      } else {
        for (const p of scoped) {
          const s = p.careerHistory[0];
          if (s) {
            careerRows.push(
              sanitizeSpreadsheetRow({
                ESPN_ID: p.espnId,
                Player_Name: p.fullName,
                Current_Club: p.club,
                Current_Tier: p.league,
                Season: s.season,
                Club_In_Season: s.club,
                Competition: s.competition,
                MP: s.mp,
                Starts: s.starts,
                Minutes: s.minutes,
                Goals: s.goals,
                Assists: s.assists,
                Yellow_Cards: s.yellowCards,
                Red_Cards: s.redCards,
                xG: s.xg,
                xAG: s.xag,
              })
            );
          }
        }
      }

      const tierSummary = LEAGUE_TIERS.map((cfg) => {
        const sub = dataset.players.filter((p) => p.league === cfg.tier);
        const totalMv = sub.reduce((a, p) => a + p.marketValue, 0);
        const avgAge = sub.length ? sub.reduce((a, p) => a + p.age, 0) / sub.length : 0;
        return {
          League_Tier: cfg.tier,
          Active_Players: sub.length,
          Total_Market_Value_GBP_M: Number(totalMv.toFixed(1)),
          Mean_Market_Value_GBP_M: sub.length ? Number((totalMv / sub.length).toFixed(2)) : 0,
          Mean_Age: Number(avgAge.toFixed(1)),
        };
      });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(personalRows), 'Players_Personal_Details');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(careerRows), 'Season_Stats');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tierSummary), 'League_Tier_Summary');

      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      const tierSegment = sanitizeFilenameSegment(tier === 'ALL' ? 'All_Leagues' : tier, 'All_Leagues');
      const clubSegment = club !== 'ALL' ? `_${sanitizeFilenameSegment(club, 'Club')}` : '';
      const digest = sha256Hex(buffer);

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="PitchValue_${tierSegment}${clubSegment}.xlsx"`);
      res.setHeader('X-Content-SHA256', digest);
      res.setHeader('Cache-Control', 'private, max-age=120');
      res.send(buffer);
    } catch (err) {
      console.error('[PitchValue] /api/export/excel error:', err instanceof Error ? err.message : err);
      res.status(500).json({
        error: 'Failed to generate Excel workbook. Please retry shortly.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distPath, {
        maxAge: '1h',
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PitchValue server listening on http://0.0.0.0:${PORT}`);
    startContinuousLiveSync(syncHostHooks);
  });
}

createServer();
