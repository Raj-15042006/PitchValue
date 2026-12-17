import { CareerSeasonRow, LeagueTier, PersonalDetails, PlayerRecord, PricePoint } from '../types/player';

const MONTHS = [
  'Jan 26',
  'Feb 26',
  'Mar 26',
  'Apr 26',
  'May 26',
  'Jun 26',
  'Jul 26',
  'Aug 26',
  'Sep 26',
  'Oct 26',
  'Nov 26',
  'Dec 26',
];

function buildPriceHistory(startVal: number, endVal: number, volatility: number, seed: number): PricePoint[] {
  return MONTHS.map((month, idx) => {
    const t = idx / (MONTHS.length - 1);
    const wave = Math.sin(seed * 1.9 + idx * 0.7) * volatility;
    const base = startVal + (endVal - startVal) * (0.3 * t + 0.7 * t * t);
    const mv = idx === MONTHS.length - 1 ? endVal : Math.max(0.15, Number((base + wave * (1 - t * 0.4)).toFixed(2)));
    const ml = Math.max(0.15, Number((mv * (1 + Math.sin(seed + idx * 0.5) * 0.04)).toFixed(2)));
    return { month, marketValue: mv, mlPredicted: ml };
  });
}

function heightStrToCm(h: string): number {
  const m = h.match(/(\d+)'(\d+)"/);
  if (!m) return 182;
  return Math.round(Number(m[1]) * 30.48 + Number(m[2]) * 2.54);
}

interface BioSeed {
  dob: string;
  birthplace: string;
  weightKg: number;
  clubs: Array<{ fromYear: number; club: string; comp: string; tier: string }>;
}

const PL_BIO_SEEDS: Record<string, BioSeed> = {
  'm-rashford': {
    dob: '1997-10-31',
    birthplace: 'Manchester, England',
    weightKg: 70,
    clubs: [{ fromYear: 2015, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' }],
  },
  'b-mbeumo': {
    dob: '1999-08-07',
    birthplace: 'Avallon, France',
    weightKg: 71,
    clubs: [
      { fromYear: 2017, club: 'Troyes', comp: 'Ligue 2', tier: '2. Ligue 2' },
      { fromYear: 2019, club: 'Brentford', comp: 'EFL Championship', tier: '2. EFL Championship' },
      { fromYear: 2021, club: 'Brentford', comp: 'Premier League', tier: '1. Premier League' },
      { fromYear: 2025, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'b-sesko': {
    dob: '2003-05-31',
    birthplace: 'Radece, Slovenia',
    weightKg: 86,
    clubs: [
      { fromYear: 2020, club: 'FC Liefering', comp: '2. Liga Austria', tier: '2. Austrian 2. Liga' },
      { fromYear: 2021, club: 'RB Salzburg', comp: 'Austrian Bundesliga', tier: '1. Austrian Bundesliga' },
      { fromYear: 2023, club: 'RB Leipzig', comp: 'Bundesliga', tier: '1. Bundesliga' },
      { fromYear: 2025, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'r-hojlund': {
    dob: '2003-02-04',
    birthplace: 'Copenhagen, Denmark',
    weightKg: 86,
    clubs: [
      { fromYear: 2020, club: 'FC Copenhagen', comp: 'Danish Superliga', tier: '1. Superliga' },
      { fromYear: 2021, club: 'Sturm Graz', comp: 'Austrian Bundesliga', tier: '1. Austrian Bundesliga' },
      { fromYear: 2022, club: 'Atalanta', comp: 'Serie A', tier: '1. Serie A' },
      { fromYear: 2023, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  's-lacey': {
    dob: '2007-04-14',
    birthplace: 'Liverpool, England',
    weightKg: 64,
    clubs: [{ fromYear: 2024, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' }],
  },
  'a-diallo': {
    dob: '2002-07-11',
    birthplace: 'Abidjan, Ivory Coast',
    weightKg: 72,
    clubs: [
      { fromYear: 2019, club: 'Atalanta', comp: 'Serie A', tier: '1. Serie A' },
      { fromYear: 2021, club: 'Rangers', comp: 'Scottish Premiership', tier: '1. Premiership' },
      { fromYear: 2022, club: 'Sunderland', comp: 'EFL Championship', tier: '2. EFL Championship' },
      { fromYear: 2023, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'b-fernandes': {
    dob: '1994-09-08',
    birthplace: 'Maia, Portugal',
    weightKg: 69,
    clubs: [
      { fromYear: 2013, club: 'Udinese', comp: 'Serie A', tier: '1. Serie A' },
      { fromYear: 2016, club: 'Sampdoria', comp: 'Serie A', tier: '1. Serie A' },
      { fromYear: 2017, club: 'Sporting CP', comp: 'Primeira Liga', tier: '1. Primeira Liga' },
      { fromYear: 2019, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'm-cunha': {
    dob: '1999-05-27',
    birthplace: 'Joao Pessoa, Brazil',
    weightKg: 76,
    clubs: [
      { fromYear: 2017, club: 'FC Sion', comp: 'Swiss Super League', tier: '1. Super League' },
      { fromYear: 2018, club: 'RB Leipzig', comp: 'Bundesliga', tier: '1. Bundesliga' },
      { fromYear: 2019, club: 'Hertha BSC', comp: 'Bundesliga', tier: '1. Bundesliga' },
      { fromYear: 2021, club: 'Atletico Madrid', comp: 'La Liga', tier: '1. La Liga' },
      { fromYear: 2022, club: 'Wolverhampton', comp: 'Premier League', tier: '1. Premier League' },
      { fromYear: 2025, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'm-mount': {
    dob: '1999-01-10',
    birthplace: 'Portsmouth, England',
    weightKg: 74,
    clubs: [
      { fromYear: 2017, club: 'Vitesse', comp: 'Eredivisie', tier: '1. Eredivisie' },
      { fromYear: 2018, club: 'Derby County', comp: 'EFL Championship', tier: '2. EFL Championship' },
      { fromYear: 2019, club: 'Chelsea', comp: 'Premier League', tier: '1. Premier League' },
      { fromYear: 2023, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'k-mainoo': {
    dob: '2005-04-19',
    birthplace: 'Stockport, England',
    weightKg: 72,
    clubs: [{ fromYear: 2022, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' }],
  },
  'm-ugarte': {
    dob: '2001-04-11',
    birthplace: 'Montevideo, Uruguay',
    weightKg: 77,
    clubs: [
      { fromYear: 2019, club: 'Fenix', comp: 'Uruguayan Primera', tier: '1. Primera' },
      { fromYear: 2020, club: 'Famalicao', comp: 'Primeira Liga', tier: '1. Primeira Liga' },
      { fromYear: 2021, club: 'Sporting CP', comp: 'Primeira Liga', tier: '1. Primeira Liga' },
      { fromYear: 2023, club: 'Paris Saint-Germain', comp: 'Ligue 1', tier: '1. Ligue 1' },
      { fromYear: 2024, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'c-casemiro': {
    dob: '1992-02-23',
    birthplace: 'Sao Jose dos Campos, Brazil',
    weightKg: 84,
    clubs: [
      { fromYear: 2013, club: 'Real Madrid', comp: 'La Liga', tier: '1. La Liga' },
      { fromYear: 2014, club: 'FC Porto', comp: 'Primeira Liga', tier: '1. Primeira Liga' },
      { fromYear: 2015, club: 'Real Madrid', comp: 'La Liga', tier: '1. La Liga' },
      { fromYear: 2022, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  't-collyer': {
    dob: '2004-01-03',
    birthplace: 'Worthing, England',
    weightKg: 73,
    clubs: [{ fromYear: 2023, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' }],
  },
  'l-yoro': {
    dob: '2005-11-13',
    birthplace: 'Saint-Maurice, France',
    weightKg: 83,
    clubs: [
      { fromYear: 2022, club: 'Lille OSC', comp: 'Ligue 1', tier: '1. Ligue 1' },
      { fromYear: 2024, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'm-deligt': {
    dob: '1999-08-12',
    birthplace: 'Leiderdorp, Netherlands',
    weightKg: 89,
    clubs: [
      { fromYear: 2016, club: 'Ajax', comp: 'Eredivisie', tier: '1. Eredivisie' },
      { fromYear: 2019, club: 'Juventus', comp: 'Serie A', tier: '1. Serie A' },
      { fromYear: 2022, club: 'Bayern Munich', comp: 'Bundesliga', tier: '1. Bundesliga' },
      { fromYear: 2024, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'l-martinez': {
    dob: '1998-01-18',
    birthplace: 'Gualeguay, Argentina',
    weightKg: 77,
    clubs: [
      { fromYear: 2017, club: 'Defensa y Justicia', comp: 'Argentine Primera', tier: '1. Primera' },
      { fromYear: 2019, club: 'Ajax', comp: 'Eredivisie', tier: '1. Eredivisie' },
      { fromYear: 2022, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'n-mazraoui': {
    dob: '1997-11-14',
    birthplace: 'Leiderdorp, Netherlands',
    weightKg: 65,
    clubs: [
      { fromYear: 2017, club: 'Ajax', comp: 'Eredivisie', tier: '1. Eredivisie' },
      { fromYear: 2022, club: 'Bayern Munich', comp: 'Bundesliga', tier: '1. Bundesliga' },
      { fromYear: 2024, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'd-dalot': {
    dob: '1999-03-18',
    birthplace: 'Braga, Portugal',
    weightKg: 76,
    clubs: [
      { fromYear: 2017, club: 'FC Porto', comp: 'Primeira Liga', tier: '1. Primeira Liga' },
      { fromYear: 2018, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
      { fromYear: 2020, club: 'AC Milan', comp: 'Serie A', tier: '1. Serie A' },
      { fromYear: 2021, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'p-dorgu': {
    dob: '2004-10-26',
    birthplace: 'Copenhagen, Denmark',
    weightKg: 78,
    clubs: [
      { fromYear: 2023, club: 'US Lecce', comp: 'Serie A', tier: '1. Serie A' },
      { fromYear: 2025, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'h-maguire': {
    dob: '1993-03-05',
    birthplace: 'Sheffield, England',
    weightKg: 98,
    clubs: [
      { fromYear: 2012, club: 'Sheffield United', comp: 'EFL League One', tier: '3. EFL League One' },
      { fromYear: 2014, club: 'Hull City', comp: 'EFL Championship', tier: '2. EFL Championship' },
      { fromYear: 2017, club: 'Leicester City', comp: 'Premier League', tier: '1. Premier League' },
      { fromYear: 2019, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'l-shaw': {
    dob: '1995-07-12',
    birthplace: 'Kingston upon Thames, England',
    weightKg: 75,
    clubs: [
      { fromYear: 2012, club: 'Southampton', comp: 'Premier League', tier: '1. Premier League' },
      { fromYear: 2014, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'a-heaven': {
    dob: '2006-09-22',
    birthplace: 'London, England',
    weightKg: 79,
    clubs: [
      { fromYear: 2024, club: 'Arsenal U21', comp: 'Premier League 2', tier: 'Youth' },
      { fromYear: 2025, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'h-amass': {
    dob: '2007-03-16',
    birthplace: 'London, England',
    weightKg: 68,
    clubs: [{ fromYear: 2024, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' }],
  },
  't-malacia': {
    dob: '1999-08-17',
    birthplace: 'Rotterdam, Netherlands',
    weightKg: 67,
    clubs: [
      { fromYear: 2017, club: 'Feyenoord', comp: 'Eredivisie', tier: '1. Eredivisie' },
      { fromYear: 2022, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'a-onana': {
    dob: '1996-04-02',
    birthplace: 'Nkol Ngok, Cameroon',
    weightKg: 93,
    clubs: [
      { fromYear: 2016, club: 'Ajax', comp: 'Eredivisie', tier: '1. Eredivisie' },
      { fromYear: 2022, club: 'Inter Milan', comp: 'Serie A', tier: '1. Serie A' },
      { fromYear: 2023, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'a-bayindir': {
    dob: '1998-04-14',
    birthplace: 'Osmangazi, Turkey',
    weightKg: 88,
    clubs: [
      { fromYear: 2018, club: 'Ankaragucu', comp: 'Super Lig', tier: '1. Super Lig' },
      { fromYear: 2019, club: 'Fenerbahce', comp: 'Super Lig', tier: '1. Super Lig' },
      { fromYear: 2023, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
  'r-vitek': {
    dob: '2003-10-24',
    birthplace: 'Vsetin, Czechia',
    weightKg: 88,
    clubs: [
      { fromYear: 2023, club: 'Accrington Stanley', comp: 'EFL League Two', tier: '4. EFL League Two' },
      { fromYear: 2024, club: 'Blau-Weiss Linz', comp: 'Austrian Bundesliga', tier: '1. Austrian Bundesliga' },
      { fromYear: 2025, club: 'Manchester United', comp: 'Premier League', tier: '1. Premier League' },
    ],
  },
};

export function generateCareerRows(
  player: Omit<PlayerRecord, 'personal' | 'careerHistory'>,
  seed: BioSeed
): CareerSeasonRow[] {
  const currentStartYear = 2026;
  const firstYear = Math.max(currentStartYear - Math.max(1, player.age - 17), seed.clubs[0]?.fromYear ?? 2021);
  const rows: CareerSeasonRow[] = [];

  for (let yr = firstYear; yr <= currentStartYear; yr++) {
    const seasonLabel = `${yr}-${String(yr + 1).slice(-2)}`;
    const yearsAgo = currentStartYear - yr;
    const ageInSeason = Math.max(16, player.age - yearsAgo);

    // Find active club for yr
    let clubInfo = seed.clubs[0] ?? {
      fromYear: firstYear,
      club: player.club,
      comp: player.league,
      tier: player.league,
    };
    for (const c of seed.clubs) {
      if (yr >= c.fromYear) clubInfo = c;
    }

    const isLatest = yr === currentStartYear;
    const hash = Math.sin(yr * 13.7 + player.kitNumber * 3.1 + player.age);
    const devScale = ageInSeason <= 20 ? 0.58 + (ageInSeason - 16) * 0.08 : ageInSeason >= 31 ? Math.max(0.72, 1 - (ageInSeason - 30) * 0.05) : 0.94 + hash * 0.08;

    const nineties = isLatest
      ? player.fbref.nineties
      : Number(Math.max(2.5, Math.min(36.5, player.fbref.nineties * devScale * (0.85 + Math.abs(hash) * 0.3))).toFixed(1));
    const minutes = isLatest ? player.fbref.minutes : Math.round(nineties * 90);
    const starts = isLatest ? player.fbref.starts : Math.min(38, Math.max(2, Math.round(nineties * 1.04)));
    const mp = isLatest ? player.fbref.mp : Math.min(46, Math.max(starts, Math.round(starts * 1.12)));

    const rateJitter = 1 + hash * 0.14;
    const goals = isLatest
      ? Math.round(player.fbref.glsPer90 * nineties)
      : Math.max(0, Math.round(player.fbref.glsPer90 * nineties * devScale * rateJitter));
    const assists = isLatest
      ? Math.round(player.fbref.astPer90 * nineties)
      : Math.max(0, Math.round(player.fbref.astPer90 * nineties * devScale * (1 - hash * 0.1)));
    const pk = player.posGroup === 'ATT' || player.pos === 'CAM' ? Math.min(goals, Math.max(0, Math.floor(goals * 0.16))) : 0;
    const xg = Number(Math.max(0, player.fbref.xgPer90 * nineties * (isLatest ? 1 : devScale)).toFixed(1));
    const npxg = Number(Math.max(0, player.fbref.npxgPer90 * nineties * (isLatest ? 1 : devScale)).toFixed(1));
    const xag = Number(Math.max(0, player.fbref.xagPer90 * nineties * (isLatest ? 1 : devScale)).toFixed(1));
    const sca = Math.max(0, Math.round(player.fbref.scaPer90 * nineties * (isLatest ? 1 : devScale)));
    const prgP = Math.max(0, Math.round(player.fbref.prgPPer90 * nineties * (isLatest ? 1 : devScale)));
    const prgC = Math.max(0, Math.round(player.fbref.prgCPer90 * nineties * (isLatest ? 1 : devScale)));
    const tklInt = Math.max(0, Math.round(player.fbref.tklIntPer90 * nineties * (isLatest ? 1 : devScale)));
    const passCmpPct = Number(Math.min(95, Math.max(62, player.fbref.passCmpPct + (isLatest ? 0 : hash * 2.2))).toFixed(1));

    // Historical market value curve peaking around age 25-27
    const agePeakCur = Math.exp(-Math.pow((player.age - 25.5) / 6.5, 2));
    const agePeakYr = Math.exp(-Math.pow((ageInSeason - 25.5) / 6.5, 2));
    const tierFactor = clubInfo.tier.startsWith('1.')
      ? 1.0
      : clubInfo.tier.startsWith('2.')
      ? 0.52
      : clubInfo.tier.startsWith('3.')
      ? 0.25
      : 0.14;
    const currentTierFactor = player.leagueCoefficient;
    const rawVal = player.marketValue * (agePeakYr / Math.max(agePeakCur, 0.25)) * (tierFactor / Math.max(currentTierFactor, 0.2));
    const marketValueGBP = isLatest
      ? player.marketValue
      : Number(Math.max(0.15, Math.min(player.marketValue * 1.45, rawVal * (0.85 + Math.abs(hash) * 0.22))).toFixed(2));

    rows.push({
      season: seasonLabel,
      age: ageInSeason,
      club: clubInfo.club,
      competition: clubInfo.comp,
      tier: clubInfo.tier,
      mp,
      starts,
      minutes,
      nineties,
      goals,
      assists,
      pk,
      yellowCards: Math.max(0, Math.round((player.posGroup === 'DEF' || player.pos === 'CDM' ? 0.22 : 0.11) * mp)),
      redCards: Math.abs(hash) > 0.92 && mp > 20 ? 1 : 0,
      xg,
      npxg,
      xag,
      sca,
      prgP,
      prgC,
      tklInt,
      passCmpPct,
      marketValueGBP,
    });
  }

  return rows;
}

export function enrichPremierLeaguePlayer(
  base: Omit<PlayerRecord, 'personal' | 'careerHistory' | 'league'> & { league: string }
): PlayerRecord {
  const slug = base.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const seed = PL_BIO_SEEDS[base.id] ?? {
    dob: `${2026 - base.age}-05-15`,
    birthplace: `${base.nationalityName}`,
    weightKg: 76,
    clubs: [{ fromYear: 2021, club: base.club, comp: 'Premier League', tier: '1. Premier League' }],
  };

  const normalizedBase = {
    ...base,
    league: 'Premier League' as LeagueTier,
  };

  const personal: PersonalDetails = {
    dob: seed.dob,
    birthplace: seed.birthplace,
    heightCm: heightStrToCm(base.height),
    weightKg: seed.weightKg,
    fbrefUrl: `https://fbref.com/en/players/${base.id.replace('-', '')}/${slug}`,
  };

  return {
    ...normalizedBase,
    personal,
    careerHistory: generateCareerRows(normalizedBase, seed),
  };
}

interface EFLPlayerSeed {
  id: string;
  firstName: string;
  lastName: string;
  kitNumber: number;
  nationalityCode: string;
  nationalityName: string;
  club: string;
  league: LeagueTier;
  leagueCoefficient: number;
  pos: PlayerRecord['pos'];
  secondaryPos?: PlayerRecord['pos'];
  posGroup: PlayerRecord['posGroup'];
  age: number;
  height: string;
  preferredFoot: 'R' | 'L';
  overall: number;
  potential: number;
  marketValue: number;
  askingPrice: number;
  wageWeekly: number;
  contractMonths: number;
  status: PlayerRecord['status'];
  squadRole: PlayerRecord['squadRole'];
  interestedClubs: string[];
  jerseyPrimary: string;
  dob: string;
  birthplace: string;
  weightKg: number;
  fbref: PlayerRecord['fbref'];
  clubs: BioSeed['clubs'];
}

const EFL_SEEDS: EFLPlayerSeed[] = [
  // ===================== EFL CHAMPIONSHIP (TIER 2) =====================
  {
    id: 'j-bellingham',
    firstName: 'Jobe',
    lastName: 'Bellingham',
    kitNumber: 7,
    nationalityCode: 'ENG',
    nationalityName: 'England',
    club: 'Sunderland',
    league: 'EFL Championship',
    leagueCoefficient: 0.62,
    pos: 'CM',
    secondaryPos: 'CAM',
    posGroup: 'MID',
    age: 21,
    height: '6\'3"',
    preferredFoot: 'R',
    overall: 76,
    potential: 86,
    marketValue: 18.5,
    askingPrice: 24.0,
    wageWeekly: 25000,
    contractMonths: 34,
    status: 'Untouchable',
    squadRole: 'Crucial',
    interestedClubs: ['ARS', 'BVB', 'NEW'],
    jerseyPrimary: '#dc2626',
    dob: '2005-09-23',
    birthplace: 'Stourbridge, England',
    weightKg: 79,
    fbref: {
      mp: 41, starts: 39, minutes: 3480, nineties: 38.7, glsPer90: 0.21, astPer90: 0.16, xgPer90: 0.2, npxgPer90: 0.2, xagPer90: 0.15,
      scaPer90: 2.94, gcaPer90: 0.34, prgPPer90: 5.18, prgCPer90: 2.62, prgRPer90: 4.1, passCmpPct: 84.5, keyPassesPer90: 1.28,
      tklIntPer90: 3.12, blocksPer90: 1.38, aerWonPct: 61.2, touchesAttPenPer90: 2.8, succTakeOnsPer90: 1.32,
    },
    clubs: [
      { fromYear: 2021, club: 'Birmingham City', comp: 'EFL Championship', tier: '2. EFL Championship' },
      { fromYear: 2023, club: 'Sunderland', comp: 'EFL Championship', tier: '2. EFL Championship' },
    ],
  },
  {
    id: 'g-hamer',
    firstName: 'Gustavo',
    lastName: 'Hamer',
    kitNumber: 8,
    nationalityCode: 'NED',
    nationalityName: 'Netherlands',
    club: 'Sheffield United',
    league: 'EFL Championship',
    leagueCoefficient: 0.62,
    pos: 'CAM',
    secondaryPos: 'CM',
    posGroup: 'MID',
    age: 29,
    height: '5\'7"',
    preferredFoot: 'R',
    overall: 78,
    potential: 78,
    marketValue: 14.2,
    askingPrice: 17.5,
    wageWeekly: 42000,
    contractMonths: 22,
    status: 'First Team Core',
    squadRole: 'Crucial',
    interestedClubs: ['EVE', 'NEW', 'NAP'],
    jerseyPrimary: '#ee2737',
    dob: '1997-06-24',
    birthplace: 'Itajai, Brazil',
    weightKg: 66,
    fbref: {
      mp: 42, starts: 40, minutes: 3510, nineties: 39.0, glsPer90: 0.28, astPer90: 0.26, xgPer90: 0.24, npxgPer90: 0.22, xagPer90: 0.28,
      scaPer90: 4.92, gcaPer90: 0.56, prgPPer90: 6.45, prgCPer90: 2.94, prgRPer90: 4.9, passCmpPct: 81.4, keyPassesPer90: 2.54,
      tklIntPer90: 2.84, blocksPer90: 1.12, aerWonPct: 33.8, touchesAttPenPer90: 2.9, succTakeOnsPer90: 1.48,
    },
    clubs: [
      { fromYear: 2017, club: 'FC Dordrecht', comp: 'Eerste Divisie', tier: '2. Eerste Divisie' },
      { fromYear: 2018, club: 'PEC Zwolle', comp: 'Eredivisie', tier: '1. Eredivisie' },
      { fromYear: 2020, club: 'Coventry City', comp: 'EFL Championship', tier: '2. EFL Championship' },
      { fromYear: 2023, club: 'Sheffield United', comp: 'Premier League', tier: '1. Premier League' },
      { fromYear: 2024, club: 'Sheffield United', comp: 'EFL Championship', tier: '2. EFL Championship' },
    ],
  },
  {
    id: 'j-sargent',
    firstName: 'Josh',
    lastName: 'Sargent',
    kitNumber: 9,
    nationalityCode: 'USA',
    nationalityName: 'United States',
    club: 'Norwich City',
    league: 'EFL Championship',
    leagueCoefficient: 0.62,
    pos: 'ST',
    posGroup: 'ATT',
    age: 26,
    height: '6\'1"',
    preferredFoot: 'R',
    overall: 77,
    potential: 79,
    marketValue: 13.8,
    askingPrice: 18.0,
    wageWeekly: 38000,
    contractMonths: 28,
    status: 'First Team Core',
    squadRole: 'Crucial',
    interestedClubs: ['EVE', 'BVB'],
    jerseyPrimary: '#16a34a',
    dob: '2000-02-20',
    birthplace: 'O\'Fallon, United States',
    weightKg: 80,
    fbref: {
      mp: 36, starts: 34, minutes: 2940, nineties: 32.7, glsPer90: 0.55, astPer90: 0.15, xgPer90: 0.48, npxgPer90: 0.44, xagPer90: 0.14,
      scaPer90: 2.72, gcaPer90: 0.44, prgPPer90: 2.15, prgCPer90: 1.92, prgRPer90: 6.4, passCmpPct: 74.8, keyPassesPer90: 1.05,
      tklIntPer90: 1.24, blocksPer90: 0.78, aerWonPct: 52.4, touchesAttPenPer90: 6.1, succTakeOnsPer90: 0.88,
    },
    clubs: [
      { fromYear: 2018, club: 'Werder Bremen', comp: 'Bundesliga', tier: '1. Bundesliga' },
      { fromYear: 2021, club: 'Norwich City', comp: 'Premier League', tier: '1. Premier League' },
      { fromYear: 2022, club: 'Norwich City', comp: 'EFL Championship', tier: '2. EFL Championship' },
    ],
  },
  {
    id: 'p-struijk',
    firstName: 'Pascal',
    lastName: 'Struijk',
    kitNumber: 5,
    nationalityCode: 'NED',
    nationalityName: 'Netherlands',
    club: 'Leeds United',
    league: 'EFL Championship',
    leagueCoefficient: 0.62,
    pos: 'CB',
    posGroup: 'DEF',
    age: 27,
    height: '6\'3"',
    preferredFoot: 'L',
    overall: 77,
    potential: 79,
    marketValue: 15.6,
    askingPrice: 19.5,
    wageWeekly: 45000,
    contractMonths: 22,
    status: 'First Team Core',
    squadRole: 'Crucial',
    interestedClubs: ['NEW', 'EVE', 'INT'],
    jerseyPrimary: '#e2e8f0',
    dob: '1999-08-11',
    birthplace: 'Deurne, Belgium',
    weightKg: 82,
    fbref: {
      mp: 39, starts: 38, minutes: 3390, nineties: 37.7, glsPer90: 0.13, astPer90: 0.05, xgPer90: 0.11, npxgPer90: 0.09, xagPer90: 0.04,
      scaPer90: 1.25, gcaPer90: 0.11, prgPPer90: 6.12, prgCPer90: 1.48, prgRPer90: 0.9, passCmpPct: 90.2, keyPassesPer90: 0.35,
      tklIntPer90: 3.18, blocksPer90: 1.62, aerWonPct: 68.9, touchesAttPenPer90: 1.4, succTakeOnsPer90: 0.32,
    },
    clubs: [
      { fromYear: 2019, club: 'Leeds United', comp: 'EFL Championship', tier: '2. EFL Championship' },
      { fromYear: 2020, club: 'Leeds United', comp: 'Premier League', tier: '1. Premier League' },
      { fromYear: 2023, club: 'Leeds United', comp: 'EFL Championship', tier: '2. EFL Championship' },
    ],
  },
  {
    id: 'f-azaz',
    firstName: 'Finn',
    lastName: 'Azaz',
    kitNumber: 20,
    nationalityCode: 'IRL',
    nationalityName: 'Republic of Ireland',
    club: 'Middlesbrough',
    league: 'EFL Championship',
    leagueCoefficient: 0.62,
    pos: 'CAM',
    posGroup: 'MID',
    age: 26,
    height: '6\'1"',
    preferredFoot: 'R',
    overall: 75,
    potential: 78,
    marketValue: 9.8,
    askingPrice: 13.0,
    wageWeekly: 24000,
    contractMonths: 34,
    status: 'First Team Core',
    squadRole: 'Crucial',
    interestedClubs: ['EVE', 'NEW'],
    jerseyPrimary: '#b91c1c',
    dob: '2000-09-07',
    birthplace: 'Westminster, England',
    weightKg: 75,
    fbref: {
      mp: 43, starts: 40, minutes: 3440, nineties: 38.2, glsPer90: 0.31, astPer90: 0.29, xgPer90: 0.27, npxgPer90: 0.27, xagPer90: 0.31,
      scaPer90: 4.65, gcaPer90: 0.62, prgPPer90: 5.54, prgCPer90: 2.75, prgRPer90: 6.2, passCmpPct: 81.9, keyPassesPer90: 2.42,
      tklIntPer90: 1.78, blocksPer90: 0.92, aerWonPct: 45.1, touchesAttPenPer90: 3.9, succTakeOnsPer90: 1.24,
    },
    clubs: [
      { fromYear: 2020, club: 'Cheltenham Town', comp: 'EFL League Two', tier: '4. EFL League Two' },
      { fromYear: 2021, club: 'Newport County', comp: 'EFL League Two', tier: '4. EFL League Two' },
      { fromYear: 2022, club: 'Plymouth Argyle', comp: 'EFL League One', tier: '3. EFL League One' },
      { fromYear: 2023, club: 'Middlesbrough', comp: 'EFL Championship', tier: '2. EFL Championship' },
    ],
  },
  {
    id: 'j-trafford',
    firstName: 'James',
    lastName: 'Trafford',
    kitNumber: 1,
    nationalityCode: 'ENG',
    nationalityName: 'England',
    club: 'Burnley',
    league: 'EFL Championship',
    leagueCoefficient: 0.62,
    pos: 'GK',
    posGroup: 'GK',
    age: 24,
    height: '6\'6"',
    preferredFoot: 'R',
    overall: 77,
    potential: 84,
    marketValue: 16.5,
    askingPrice: 24.0,
    wageWeekly: 35000,
    contractMonths: 34,
    status: 'Untouchable',
    squadRole: 'Crucial',
    interestedClubs: ['NEW', 'ARS'],
    jerseyPrimary: '#15803d',
    dob: '2002-10-10',
    birthplace: 'Greysouthen, England',
    weightKg: 84,
    fbref: {
      mp: 44, starts: 44, minutes: 3960, nineties: 44.0, glsPer90: 0, astPer90: 0.02, xgPer90: 0, npxgPer90: 0, xagPer90: 0.01,
      scaPer90: 0.16, gcaPer90: 0.02, prgPPer90: 0.92, prgCPer90: 0.04, prgRPer90: 0, passCmpPct: 79.6, keyPassesPer90: 0.05,
      tklIntPer90: 0.09, blocksPer90: 0.02, aerWonPct: 91.4, touchesAttPenPer90: 0, succTakeOnsPer90: 0.02,
      savePct: 81.2, psxgMinusGaPer90: 0.24,
    },
    clubs: [
      { fromYear: 2021, club: 'Accrington Stanley', comp: 'EFL League One', tier: '3. EFL League One' },
      { fromYear: 2022, club: 'Bolton Wanderers', comp: 'EFL League One', tier: '3. EFL League One' },
      { fromYear: 2023, club: 'Burnley', comp: 'Premier League', tier: '1. Premier League' },
      { fromYear: 2024, club: 'Burnley', comp: 'EFL Championship', tier: '2. EFL Championship' },
    ],
  },

  // ===================== EFL LEAGUE ONE (TIER 3) =====================
  {
    id: 'j-stansfield',
    firstName: 'Jay',
    lastName: 'Stansfield',
    kitNumber: 28,
    nationalityCode: 'ENG',
    nationalityName: 'England',
    club: 'Birmingham City',
    league: 'EFL League One',
    leagueCoefficient: 0.36,
    pos: 'ST',
    secondaryPos: 'LW',
    posGroup: 'ATT',
    age: 24,
    height: '5\'11"',
    preferredFoot: 'R',
    overall: 73,
    potential: 80,
    marketValue: 9.2,
    askingPrice: 14.0,
    wageWeekly: 22000,
    contractMonths: 52,
    status: 'Untouchable',
    squadRole: 'Crucial',
    interestedClubs: ['EVE', 'NEW'],
    jerseyPrimary: '#1d4ed8',
    dob: '2002-11-24',
    birthplace: 'Tiverton, England',
    weightKg: 72,
    fbref: {
      mp: 40, starts: 36, minutes: 3120, nineties: 34.7, glsPer90: 0.61, astPer90: 0.14, xgPer90: 0.54, npxgPer90: 0.42, xagPer90: 0.15,
      scaPer90: 3.18, gcaPer90: 0.48, prgPPer90: 2.35, prgCPer90: 2.84, prgRPer90: 7.1, passCmpPct: 77.2, keyPassesPer90: 1.18,
      tklIntPer90: 1.45, blocksPer90: 0.72, aerWonPct: 41.5, touchesAttPenPer90: 6.3, succTakeOnsPer90: 1.42,
    },
    clubs: [
      { fromYear: 2022, club: 'Exeter City', comp: 'EFL League One', tier: '3. EFL League One' },
      { fromYear: 2023, club: 'Birmingham City', comp: 'EFL Championship', tier: '2. EFL Championship' },
      { fromYear: 2024, club: 'Birmingham City', comp: 'EFL League One', tier: '3. EFL League One' },
    ],
  },
  {
    id: 'r-kone',
    firstName: 'Richard',
    lastName: 'Kone',
    kitNumber: 24,
    nationalityCode: 'CIV',
    nationalityName: 'Ivory Coast',
    club: 'Wycombe Wanderers',
    league: 'EFL League One',
    leagueCoefficient: 0.36,
    pos: 'ST',
    posGroup: 'ATT',
    age: 23,
    height: '6\'2"',
    preferredFoot: 'R',
    overall: 71,
    potential: 79,
    marketValue: 4.8,
    askingPrice: 6.5,
    wageWeekly: 8500,
    contractMonths: 30,
    status: 'First Team Core',
    squadRole: 'Crucial',
    interestedClubs: ['EVE'],
    jerseyPrimary: '#1e3a8a',
    dob: '2003-07-15',
    birthplace: 'Abidjan, Ivory Coast',
    weightKg: 79,
    fbref: {
      mp: 41, starts: 35, minutes: 3010, nineties: 33.4, glsPer90: 0.57, astPer90: 0.12, xgPer90: 0.51, npxgPer90: 0.46, xagPer90: 0.12,
      scaPer90: 2.55, gcaPer90: 0.39, prgPPer90: 1.82, prgCPer90: 2.25, prgRPer90: 6.6, passCmpPct: 73.1, keyPassesPer90: 0.94,
      tklIntPer90: 1.12, blocksPer90: 0.68, aerWonPct: 54.8, touchesAttPenPer90: 5.9, succTakeOnsPer90: 1.38,
    },
    clubs: [
      { fromYear: 2023, club: 'Wycombe Wanderers', comp: 'EFL League One', tier: '3. EFL League One' },
    ],
  },
  {
    id: 'k-poku',
    firstName: 'Kwame',
    lastName: 'Poku',
    kitNumber: 11,
    nationalityCode: 'GHA',
    nationalityName: 'Ghana',
    club: 'Peterborough United',
    league: 'EFL League One',
    leagueCoefficient: 0.36,
    pos: 'RW',
    secondaryPos: 'CAM',
    posGroup: 'ATT',
    age: 25,
    height: '5\'9"',
    preferredFoot: 'L',
    overall: 71,
    potential: 76,
    marketValue: 3.6,
    askingPrice: 4.5,
    wageWeekly: 7500,
    contractMonths: 14,
    status: 'Transfer Listed',
    squadRole: 'Crucial',
    interestedClubs: ['EVE'],
    jerseyPrimary: '#2563eb',
    dob: '2001-08-11',
    birthplace: 'Croydon, England',
    weightKg: 70,
    fbref: {
      mp: 38, starts: 36, minutes: 3140, nineties: 34.9, glsPer90: 0.37, astPer90: 0.29, xgPer90: 0.34, npxgPer90: 0.34, xagPer90: 0.28,
      scaPer90: 4.22, gcaPer90: 0.54, prgPPer90: 3.92, prgCPer90: 4.45, prgRPer90: 7.8, passCmpPct: 78.6, keyPassesPer90: 2.15,
      tklIntPer90: 1.38, blocksPer90: 0.75, aerWonPct: 31.2, touchesAttPenPer90: 5.1, succTakeOnsPer90: 2.18,
    },
    clubs: [
      { fromYear: 2019, club: 'Colchester United', comp: 'EFL League Two', tier: '4. EFL League Two' },
      { fromYear: 2021, club: 'Peterborough United', comp: 'EFL Championship', tier: '2. EFL Championship' },
      { fromYear: 2022, club: 'Peterborough United', comp: 'EFL League One', tier: '3. EFL League One' },
    ],
  },
  {
    id: 'c-klarer',
    firstName: 'Christoph',
    lastName: 'Klarer',
    kitNumber: 4,
    nationalityCode: 'AUT',
    nationalityName: 'Austria',
    club: 'Birmingham City',
    league: 'EFL League One',
    leagueCoefficient: 0.36,
    pos: 'CB',
    posGroup: 'DEF',
    age: 26,
    height: '6\'3"',
    preferredFoot: 'R',
    overall: 72,
    potential: 75,
    marketValue: 4.2,
    askingPrice: 5.5,
    wageWeekly: 16000,
    contractMonths: 34,
    status: 'First Team Core',
    squadRole: 'Crucial',
    interestedClubs: ['BVB'],
    jerseyPrimary: '#1d4ed8',
    dob: '2000-06-14',
    birthplace: 'Bockfliess, Austria',
    weightKg: 84,
    fbref: {
      mp: 42, starts: 42, minutes: 3750, nineties: 41.7, glsPer90: 0.07, astPer90: 0.05, xgPer90: 0.08, npxgPer90: 0.08, xagPer90: 0.04,
      scaPer90: 1.05, gcaPer90: 0.09, prgPPer90: 5.34, prgCPer90: 1.32, prgRPer90: 0.7, passCmpPct: 88.4, keyPassesPer90: 0.32,
      tklIntPer90: 3.42, blocksPer90: 1.72, aerWonPct: 72.6, touchesAttPenPer90: 1.2, succTakeOnsPer90: 0.22,
    },
    clubs: [
      { fromYear: 2020, club: 'Fortuna Dusseldorf', comp: '2. Bundesliga', tier: '2. 2. Bundesliga' },
      { fromYear: 2023, club: 'Darmstadt 98', comp: 'Bundesliga', tier: '1. Bundesliga' },
      { fromYear: 2024, club: 'Birmingham City', comp: 'EFL League One', tier: '3. EFL League One' },
    ],
  },
  {
    id: 'l-wing',
    firstName: 'Lewis',
    lastName: 'Wing',
    kitNumber: 29,
    nationalityCode: 'ENG',
    nationalityName: 'England',
    club: 'Reading',
    league: 'EFL League One',
    leagueCoefficient: 0.36,
    pos: 'CM',
    secondaryPos: 'CDM',
    posGroup: 'MID',
    age: 31,
    height: '6\'0"',
    preferredFoot: 'R',
    overall: 70,
    potential: 70,
    marketValue: 1.6,
    askingPrice: 2.0,
    wageWeekly: 9000,
    contractMonths: 18,
    status: 'First Team Core',
    squadRole: 'Crucial',
    interestedClubs: ['EVE'],
    jerseyPrimary: '#1e40af',
    dob: '1995-05-23',
    birthplace: 'Newton Aycliffe, England',
    weightKg: 76,
    fbref: {
      mp: 44, starts: 43, minutes: 3820, nineties: 42.4, glsPer90: 0.24, astPer90: 0.21, xgPer90: 0.19, npxgPer90: 0.17, xagPer90: 0.22,
      scaPer90: 3.94, gcaPer90: 0.41, prgPPer90: 6.18, prgCPer90: 1.85, prgRPer90: 3.1, passCmpPct: 81.2, keyPassesPer90: 2.04,
      tklIntPer90: 2.96, blocksPer90: 1.24, aerWonPct: 49.5, touchesAttPenPer90: 1.6, succTakeOnsPer90: 0.72,
    },
    clubs: [
      { fromYear: 2018, club: 'Middlesbrough', comp: 'EFL Championship', tier: '2. EFL Championship' },
      { fromYear: 2021, club: 'Sheffield Wednesday', comp: 'EFL League One', tier: '3. EFL League One' },
      { fromYear: 2022, club: 'Wycombe Wanderers', comp: 'EFL League One', tier: '3. EFL League One' },
      { fromYear: 2023, club: 'Reading', comp: 'EFL League One', tier: '3. EFL League One' },
    ],
  },

  // ===================== EFL LEAGUE TWO (TIER 4) =====================
  {
    id: 'a-jatta',
    firstName: 'Alassana',
    lastName: 'Jatta',
    kitNumber: 29,
    nationalityCode: 'GAM',
    nationalityName: 'Gambia',
    club: 'Notts County',
    league: 'EFL League Two',
    leagueCoefficient: 0.22,
    pos: 'ST',
    posGroup: 'ATT',
    age: 27,
    height: '6\'4"',
    preferredFoot: 'R',
    overall: 68,
    potential: 70,
    marketValue: 1.35,
    askingPrice: 1.8,
    wageWeekly: 4200,
    contractMonths: 22,
    status: 'First Team Core',
    squadRole: 'Crucial',
    interestedClubs: ['EVE'],
    jerseyPrimary: '#18181b',
    dob: '1999-01-12',
    birthplace: 'Sukuta, Gambia',
    weightKg: 82,
    fbref: {
      mp: 41, starts: 37, minutes: 3260, nineties: 36.2, glsPer90: 0.58, astPer90: 0.14, xgPer90: 0.52, npxgPer90: 0.49, xagPer90: 0.13,
      scaPer90: 2.48, gcaPer90: 0.41, prgPPer90: 1.65, prgCPer90: 1.94, prgRPer90: 6.1, passCmpPct: 71.8, keyPassesPer90: 0.92,
      tklIntPer90: 0.94, blocksPer90: 0.58, aerWonPct: 61.4, touchesAttPenPer90: 5.8, succTakeOnsPer90: 1.05,
    },
    clubs: [
      { fromYear: 2019, club: 'Viborg FF', comp: 'Danish 1st Div', tier: '2. Danish 1st Div' },
      { fromYear: 2021, club: 'Viborg FF', comp: 'Danish Superliga', tier: '1. Superliga' },
      { fromYear: 2024, club: 'Notts County', comp: 'EFL League Two', tier: '4. EFL League Two' },
    ],
  },
  {
    id: 'm-cheek',
    firstName: 'Michael',
    lastName: 'Cheek',
    kitNumber: 9,
    nationalityCode: 'ENG',
    nationalityName: 'England',
    club: 'Bromley',
    league: 'EFL League Two',
    leagueCoefficient: 0.22,
    pos: 'ST',
    posGroup: 'ATT',
    age: 35,
    height: '6\'0"',
    preferredFoot: 'R',
    overall: 66,
    potential: 66,
    marketValue: 0.45,
    askingPrice: 0.6,
    wageWeekly: 3200,
    contractMonths: 14,
    status: 'First Team Core',
    squadRole: 'Crucial',
    interestedClubs: ['EVE'],
    jerseyPrimary: '#e2e8f0',
    dob: '1991-08-23',
    birthplace: 'London, England',
    weightKg: 78,
    fbref: {
      mp: 43, starts: 41, minutes: 3590, nineties: 39.9, glsPer90: 0.6, astPer90: 0.1, xgPer90: 0.54, npxgPer90: 0.41, xagPer90: 0.1,
      scaPer90: 2.12, gcaPer90: 0.35, prgPPer90: 1.54, prgCPer90: 1.24, prgRPer90: 5.5, passCmpPct: 70.4, keyPassesPer90: 0.85,
      tklIntPer90: 0.82, blocksPer90: 0.52, aerWonPct: 54.2, touchesAttPenPer90: 5.6, succTakeOnsPer90: 0.54,
    },
    clubs: [
      { fromYear: 2017, club: 'Dagenham & Redbridge', comp: 'National League', tier: '5. National League' },
      { fromYear: 2018, club: 'Ebbsfleet United', comp: 'National League', tier: '5. National League' },
      { fromYear: 2019, club: 'Bromley', comp: 'National League', tier: '5. National League' },
      { fromYear: 2024, club: 'Bromley', comp: 'EFL League Two', tier: '4. EFL League Two' },
    ],
  },
  {
    id: 'j-crowley',
    firstName: 'Dan',
    lastName: 'Crowley',
    kitNumber: 7,
    nationalityCode: 'ENG',
    nationalityName: 'England',
    club: 'MK Dons',
    league: 'EFL League Two',
    leagueCoefficient: 0.22,
    pos: 'CAM',
    secondaryPos: 'CM',
    posGroup: 'MID',
    age: 29,
    height: '5\'6"',
    preferredFoot: 'R',
    overall: 68,
    potential: 68,
    marketValue: 1.1,
    askingPrice: 1.4,
    wageWeekly: 5500,
    contractMonths: 26,
    status: 'First Team Core',
    squadRole: 'Crucial',
    interestedClubs: ['EVE'],
    jerseyPrimary: '#f8fafc',
    dob: '1997-08-03',
    birthplace: 'Coventry, England',
    weightKg: 65,
    fbref: {
      mp: 40, starts: 38, minutes: 3340, nineties: 37.1, glsPer90: 0.27, astPer90: 0.29, xgPer90: 0.24, npxgPer90: 0.24, xagPer90: 0.3,
      scaPer90: 4.58, gcaPer90: 0.51, prgPPer90: 6.24, prgCPer90: 3.45, prgRPer90: 5.4, passCmpPct: 83.6, keyPassesPer90: 2.38,
      tklIntPer90: 1.94, blocksPer90: 0.85, aerWonPct: 29.4, touchesAttPenPer90: 3.2, succTakeOnsPer90: 2.12,
    },
    clubs: [
      { fromYear: 2017, club: 'Willem II', comp: 'Eredivisie', tier: '1. Eredivisie' },
      { fromYear: 2019, club: 'Birmingham City', comp: 'EFL Championship', tier: '2. EFL Championship' },
      { fromYear: 2022, club: 'Morecambe', comp: 'EFL League One', tier: '3. EFL League One' },
      { fromYear: 2023, club: 'Notts County', comp: 'EFL League Two', tier: '4. EFL League Two' },
      { fromYear: 2025, club: 'MK Dons', comp: 'EFL League Two', tier: '4. EFL League Two' },
    ],
  },
  {
    id: 'l-molyneux',
    firstName: 'Luke',
    lastName: 'Molyneux',
    kitNumber: 7,
    nationalityCode: 'ENG',
    nationalityName: 'England',
    club: 'Doncaster Rovers',
    league: 'EFL League Two',
    leagueCoefficient: 0.22,
    pos: 'RW',
    posGroup: 'ATT',
    age: 28,
    height: '5\'9"',
    preferredFoot: 'L',
    overall: 68,
    potential: 69,
    marketValue: 1.2,
    askingPrice: 1.6,
    wageWeekly: 4500,
    contractMonths: 24,
    status: 'First Team Core',
    squadRole: 'Crucial',
    interestedClubs: ['EVE'],
    jerseyPrimary: '#dc2626',
    dob: '1998-03-29',
    birthplace: 'Bishop Auckland, England',
    weightKg: 71,
    fbref: {
      mp: 44, starts: 42, minutes: 3650, nineties: 40.6, glsPer90: 0.37, astPer90: 0.27, xgPer90: 0.31, npxgPer90: 0.29, xagPer90: 0.26,
      scaPer90: 4.12, gcaPer90: 0.52, prgPPer90: 3.85, prgCPer90: 3.92, prgRPer90: 7.4, passCmpPct: 76.8, keyPassesPer90: 2.14,
      tklIntPer90: 1.48, blocksPer90: 0.72, aerWonPct: 34.5, touchesAttPenPer90: 4.9, succTakeOnsPer90: 1.96,
    },
    clubs: [
      { fromYear: 2019, club: 'Hartlepool United', comp: 'National League', tier: '5. National League' },
      { fromYear: 2021, club: 'Hartlepool United', comp: 'EFL League Two', tier: '4. EFL League Two' },
      { fromYear: 2022, club: 'Doncaster Rovers', comp: 'EFL League Two', tier: '4. EFL League Two' },
    ],
  },
  {
    id: 'o-goodman',
    firstName: 'Owen',
    lastName: 'Goodman',
    kitNumber: 1,
    nationalityCode: 'ENG',
    nationalityName: 'England',
    club: 'AFC Wimbledon',
    league: 'EFL League Two',
    leagueCoefficient: 0.22,
    pos: 'GK',
    posGroup: 'GK',
    age: 22,
    height: '6\'3"',
    preferredFoot: 'R',
    overall: 67,
    potential: 78,
    marketValue: 1.8,
    askingPrice: 2.6,
    wageWeekly: 5000,
    contractMonths: 30,
    status: 'Youth Prospect',
    squadRole: 'Crucial',
    interestedClubs: ['ARS', 'EVE'],
    jerseyPrimary: '#15803d',
    dob: '2003-11-27',
    birthplace: 'Harold Wood, England',
    weightKg: 81,
    fbref: {
      mp: 44, starts: 44, minutes: 3960, nineties: 44.0, glsPer90: 0, astPer90: 0, xgPer90: 0, npxgPer90: 0, xagPer90: 0,
      scaPer90: 0.12, gcaPer90: 0, prgPPer90: 0.68, prgCPer90: 0.02, prgRPer90: 0, passCmpPct: 71.4, keyPassesPer90: 0.02,
      tklIntPer90: 0.08, blocksPer90: 0.02, aerWonPct: 90.2, touchesAttPenPer90: 0, succTakeOnsPer90: 0,
      savePct: 76.4, psxgMinusGaPer90: 0.18,
    },
    clubs: [
      { fromYear: 2023, club: 'Colchester United', comp: 'EFL League Two', tier: '4. EFL League Two' },
      { fromYear: 2024, club: 'AFC Wimbledon', comp: 'EFL League Two', tier: '4. EFL League Two' },
    ],
  },
];

export const EFL_TIER_PLAYERS: PlayerRecord[] = EFL_SEEDS.map((s, idx) => {
  const fullName = `${s.firstName} ${s.lastName}`;
  const slug = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const baseWithoutCareer: Omit<PlayerRecord, 'personal' | 'careerHistory'> = {
    id: s.id,
    firstName: s.firstName,
    lastName: s.lastName,
    fullName,
    kitNumber: s.kitNumber,
    nationalityCode: s.nationalityCode,
    nationalityName: s.nationalityName,
    club: s.club,
    league: s.league,
    leagueCoefficient: s.leagueCoefficient,
    pos: s.pos,
    secondaryPos: s.secondaryPos,
    posGroup: s.posGroup,
    age: s.age,
    height: s.height,
    preferredFoot: s.preferredFoot,
    overall: s.overall,
    potential: s.potential,
    marketValue: s.marketValue,
    askingPrice: s.askingPrice,
    wageWeekly: s.wageWeekly,
    contractMonths: s.contractMonths,
    releaseClause: null,
    status: s.status,
    squadRole: s.squadRole,
    interestedClubs: s.interestedClubs,
    morale: 'Happy',
    form: 'Good',
    indicators: {
      playerPerformance: 'positive',
      playTime: 'positive',
      clubPerformance: 'neutral',
      contract: s.contractMonths >= 24 ? 'positive' : 'neutral',
    },
    jerseyPrimary: s.jerseyPrimary,
    jerseyAccent: '#ffffff',
    skinTone: idx % 3 === 0 ? '#7b4b2a' : '#e8be94',
    hairTone: '#1f1a17',
    fbref: s.fbref,
    priceHistory: buildPriceHistory(
      Math.max(0.2, Number((s.marketValue * 0.82).toFixed(2))),
      s.marketValue,
      Math.max(0.05, s.marketValue * 0.04),
      30 + idx
    ),
  };

  const bioSeed: BioSeed = {
    dob: s.dob,
    birthplace: s.birthplace,
    weightKg: s.weightKg,
    clubs: s.clubs,
  };

  return {
    ...baseWithoutCareer,
    personal: {
      dob: s.dob,
      birthplace: s.birthplace,
      heightCm: heightStrToCm(s.height),
      weightKg: s.weightKg,
      fbrefUrl: `https://fbref.com/en/players/${s.id.replace('-', '')}/${slug}`,
    },
    careerHistory: generateCareerRows(baseWithoutCareer, bioSeed),
  };
});
