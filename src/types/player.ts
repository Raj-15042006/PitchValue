export type PositionGroup = 'ATT' | 'MID' | 'DEF' | 'GK';

export const VALID_POSITIONS = [
  'ST',
  'RW',
  'LW',
  'CAM',
  'CM',
  'CDM',
  'RM',
  'LM',
  'RB',
  'LB',
  'CB',
  'RWB',
  'LWB',
  'GK',
] as const;

export type SpecificPosition = (typeof VALID_POSITIONS)[number];

export function positionToGroup(pos: SpecificPosition): PositionGroup {
  if (pos === 'GK') return 'GK';
  if (pos === 'ST' || pos === 'RW' || pos === 'LW') return 'ATT';
  if (pos === 'RB' || pos === 'LB' || pos === 'CB' || pos === 'RWB' || pos === 'LWB') return 'DEF';
  return 'MID';
}

export function normalizeSpecificPosition(raw?: string | null): SpecificPosition {
  const token = String(raw || '')
    .toUpperCase()
    .split(/[,/|]/)[0]
    .trim();
  if ((VALID_POSITIONS as readonly string[]).includes(token)) {
    return token as SpecificPosition;
  }
  if (token === 'CF' || token === 'FW' || token === 'SS' || token === 'F') return 'ST';
  if (token === 'AM' || token === 'AMC') return 'CAM';
  if (token === 'DM' || token === 'DMC') return 'CDM';
  if (token === 'MF' || token === 'M') return 'CM';
  if (token === 'DF' || token === 'CD' || token === 'DC' || token === 'D') return 'CB';
  if (token === 'G') return 'GK';
  if (token === 'WB') return 'RWB';
  return 'CM';
}

export type TransferStatus =
  | 'First Team Core'
  | 'Transfer & Loan Listed'
  | 'Transfer Listed'
  | 'Loan Listed'
  | 'Untouchable'
  | 'Youth Prospect'
  | 'Contract Expiring';

export type MoraleLevel = 'Very Happy' | 'Happy' | 'Content' | 'Concerned';
export type FormLevel = 'Excellent' | 'Good' | 'Okay' | 'Poor';
export type SignalTier = 'positive' | 'neutral' | 'warning';

export interface PricePoint {
  month: string; // e.g. "Jan 26"
  marketValue: number; // in GBP millions
  mlPredicted: number; // in GBP millions
}

export interface FBRefMetrics {
  mp: number; // Matches Played
  starts: number;
  minutes: number;
  nineties: number;
  glsPer90: number;
  astPer90: number;
  xgPer90: number;
  npxgPer90: number;
  xagPer90: number;
  scaPer90: number; // Shot-Creating Actions / 90
  gcaPer90: number; // Goal-Creating Actions / 90
  prgPPer90: number; // Progressive Passes / 90
  prgCPer90: number; // Progressive Carries / 90
  prgRPer90: number; // Progressive Passes Received / 90
  passCmpPct: number; // Pass Completion %
  keyPassesPer90: number;
  tklIntPer90: number; // Tackles + Interceptions / 90
  blocksPer90: number;
  aerWonPct: number; // Aerial Duels Won %
  touchesAttPenPer90: number;
  succTakeOnsPer90: number;
  savePct?: number; // GK only
  psxgMinusGaPer90?: number; // GK only (Post-Shot xG - GA / 90)
}

export type LeagueTier =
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

export interface PersonalDetails {
  dob: string; // YYYY-MM-DD
  birthplace: string;
  heightCm: number;
  weightKg: number;
  fbrefUrl: string;
}

export interface CareerSeasonRow {
  season: string; // e.g. "2024-25"
  year?: number;
  age: number;
  club: string;
  competition: string;
  tier: string; // e.g. "1. Premier League", "2. EFL Championship"
  mp: number;
  starts: number;
  minutes: number;
  nineties: number;
  goals: number;
  assists: number;
  pk: number;
  yellowCards: number;
  redCards: number;
  xg: number;
  npxg: number;
  xag: number;
  sca: number;
  prgP: number;
  prgC: number;
  tklInt: number;
  passCmpPct: number;
  shots?: number;
  shotsOnTarget?: number;
  marketValueGBP: number; // GBP millions at end of season
}

export interface PlayerRecord {
  id: string;
  espnId?: string;
  firstName: string;
  lastName: string;
  fullName: string;
  kitNumber: number;
  nationalityCode: string;
  nationalityName: string;
  club: string;
  clubLogoUrl?: string;
  photoUrl?: string;
  clubPower?: number; // 0.15..1.35 CIES-style sporting & financial club index
  isHomegrown?: boolean; // FA/UEFA English/Welsh homegrown registration status
  league: LeagueTier;
  leagueCoefficient: number; // 1.0 = PL, 0.54 = Championship, 0.24 = League One, 0.13 = League Two
  pos: SpecificPosition;
  secondaryPos?: SpecificPosition;
  posGroup: PositionGroup;
  age: number;
  height: string;
  preferredFoot: 'R' | 'L';
  overall: number; // Performance index (0-99)
  potential: number;
  marketValue: number; // Current transfer market value in GBP millions
  askingPrice: number; // Club asking price in GBP millions
  wageWeekly: number; // Weekly wage in GBP
  contractMonths: number; // Remaining months
  releaseClause: number | null; // GBP millions or null
  status: TransferStatus;
  squadRole: 'Crucial' | 'Important' | 'Rotation' | 'Sporadic' | 'Prospect' | 'Squad';
  interestedClubs: string[]; // Club IDs
  morale: MoraleLevel;
  form: FormLevel;
  indicators: {
    playerPerformance: SignalTier;
    playTime: SignalTier;
    clubPerformance: SignalTier;
    contract: SignalTier;
  };
  jerseyPrimary: string;
  jerseyAccent: string;
  skinTone: string;
  hairTone: string;
  personal: PersonalDetails;
  fbref: FBRefMetrics;
  priceHistory: PricePoint[]; // 12 months
  careerHistory: CareerSeasonRow[]; // Full career season-by-season rows
  careerLoaded?: boolean;
  sourceTag?: string;
  customFields?: Record<string, string | number>;
}

export interface FeatureContribution {
  feature: string;
  label: string;
  impactGBP: number; // contribution in GBP millions relative to baseline
  rawValue: string;
}

export interface ComparablePlayer {
  playerId: string;
  fullName: string;
  pos: SpecificPosition;
  age: number;
  marketValue: number;
  similarityPct: number;
}

export interface PlayerValuationMechanics {
  agePhaseLabel: string; // e.g., "Entering Prime (Peak 24-26)"
  bosmanLeveragePct: number; // 0..100 contract leverage score
  clubPowerIndex: number; // 0..100
  homegrownStatus: 'Homegrown (FA)' | 'International';
  roleScarcityNote: string;
}

export interface PlayerValuationResult {
  playerId: string;
  actualValue: number;
  ridgePredicted: number;
  gbmPredicted: number;
  knnPredicted: number;
  ensemblePredicted: number;
  residualGBP: number; // ensemblePredicted - actualValue (+ means undervalued)
  residualPct: number; // % delta
  signal: 'Undervalued' | 'Fair Value' | 'Overvalued';
  confidenceLow: number;
  confidenceHigh: number;
  valueChange12mGBP: number;
  valueChange12mPct: number;
  contributions: FeatureContribution[];
  comparables: ComparablePlayer[];
  mechanics?: PlayerValuationMechanics;
  fiveYearForecast: Array<{
    season: string;
    age: number;
    holdAndRenew: number;
    currentContractDecay: number;
    optimisticBreakout: number;
  }>;
}

export interface ModelMetrics {
  name: string;
  r2: number;
  rmse: number; // GBP millions
  mae: number; // GBP millions
  mape: number; // percentage
}

export interface FeatureImportanceItem {
  key: string;
  label: string;
  weight: number; // normalized 0..100
  direction: 'positive' | 'negative' | 'nonlinear';
}

export interface MLCrossValidationDiagnostics {
  folds: number;
  featureCount: number;
  bestRidgeLambda: number;
  gbdtTrees: number;
  gbdtDepth: number;
  blendWeights: {
    ridge: number;
    gbm: number;
    knn: number;
  };
  cvMetrics: {
    ridge: ModelMetrics;
    gbm: ModelMetrics;
    knn: ModelMetrics;
    ensemble: ModelMetrics;
  };
}

export interface MLModelOutput {
  valuationsById: Record<string, PlayerValuationResult>;
  getDetailedValuation: (playerId: string) => PlayerValuationResult | null;
  metrics: {
    ridge: ModelMetrics;
    gbm: ModelMetrics;
    knn: ModelMetrics;
    ensemble: ModelMetrics;
  };
  cvDiagnostics?: MLCrossValidationDiagnostics;
  featureImportance: FeatureImportanceItem[];
  baselineValueGBP: number;
  predictCustom: (input: CustomSimulationInput) => {
    ensemblePredicted: number;
    ridgePredicted: number;
    gbmPredicted: number;
    knnPredicted: number;
    confidenceLow: number;
    confidenceHigh: number;
    contributions: FeatureContribution[];
  };
}

export interface CustomSimulationInput {
  age: number;
  posGroup: PositionGroup;
  pos?: SpecificPosition;
  overall: number;
  potential: number;
  contractMonths: number;
  leagueCoefficient: number;
  clubPower?: number;
  isHomegrown?: boolean;
  preferredFoot?: 'R' | 'L';
  nineties: number;
  startsRatio?: number;
  npxgPer90: number;
  xagPer90: number;
  scaPer90: number;
  prgPPer90: number;
  prgCPer90: number;
  tklIntPer90: number;
  passCmpPct: number;
  aerWonPct?: number;
  savePct?: number;
}
