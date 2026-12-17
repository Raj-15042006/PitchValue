import * as XLSX from 'xlsx';
import { MLModelOutput, LeagueTier, PlayerRecord } from '../types/player';
import { computeDescriptiveStats } from '../ml/edaStats';

const ALL_TIERS: LeagueTier[] = [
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

export function exportEnglishPyramidExcel(
  players: PlayerRecord[],
  mlOutput: MLModelOutput,
  tierFilter: 'ALL' | LeagueTier = 'ALL'
): { filename: string; playerCount: number; seasonRowsCount: number } {
  const scoped = tierFilter === 'ALL' ? players : players.filter((p) => p.league === tierFilter);

  // Sheet 1: Players Personal Details & Financial Valuation
  const personalRows = scoped.map((p) => {
    const val = mlOutput.valuationsById[p.id];
    return {
      Player_ID: p.id,
      Full_Name: p.fullName,
      DOB: p.personal.dob,
      Age: p.age,
      Nationality: p.nationalityName,
      Birthplace: p.personal.birthplace,
      Height_cm: p.personal.heightCm,
      Weight_kg: p.personal.weightKg,
      Preferred_Foot: p.preferredFoot,
      Primary_Pos: p.pos,
      Secondary_Pos: p.secondaryPos ?? '',
      Position_Group: p.posGroup,
      Current_Club: p.club,
      League_Tier: p.league,
      Kit_Number: p.kitNumber,
      Performance_Index_OVR: p.overall,
      Potential_POT: p.potential,
      Market_Value_GBP_M: p.marketValue,
      ML_Fair_Value_GBP_M: val?.ensemblePredicted ?? p.marketValue,
      ML_Signal: val?.signal ?? 'Fair Value',
      Asking_Price_GBP_M: p.askingPrice,
      Weekly_Wage_GBP: p.wageWeekly,
      Contract_Months_Left: p.contractMonths,
      Transfer_Status: p.status,
      FBRef_Profile_URL: p.personal.fbrefUrl,
    };
  });

  // Sheet 2: Full Career Season-by-Season Stats
  const careerSeasonRows: Array<Record<string, string | number>> = [];
  for (const p of scoped) {
    for (const s of p.careerHistory) {
      careerSeasonRows.push({
        Player_ID: p.id,
        Player_Name: p.fullName,
        Current_Tier: p.league,
        Primary_Pos: p.pos,
        Season: s.season,
        Age_In_Season: s.age,
        Club: s.club,
        Competition: s.competition,
        Competition_Tier: s.tier,
        MP: s.mp,
        Starts: s.starts,
        Minutes: s.minutes,
        Nineties_90s: s.nineties,
        Goals: s.goals,
        Assists: s.assists,
        G_plus_A: s.goals + s.assists,
        Non_Penalty_Goals: Math.max(0, s.goals - s.pk),
        Penalties_PK: s.pk,
        Yellow_Cards: s.yellowCards,
        Red_Cards: s.redCards,
        xG: s.xg,
        npxG: s.npxg,
        xAG: s.xag,
        SCA: s.sca,
        Progressive_Passes: s.prgP,
        Progressive_Carries: s.prgC,
        Tackles_Plus_Int: s.tklInt,
        Pass_Cmp_Pct: s.passCmpPct,
        Season_Market_Value_GBP_M: s.marketValueGBP,
      });
    }
  }

  // Sheet 3: Career Totals Summary per Player
  const careerTotalsRows = scoped.map((p) => {
    const seasons = p.careerHistory;
    const totals = seasons.reduce(
      (acc, s) => ({
        mp: acc.mp + s.mp,
        starts: acc.starts + s.starts,
        minutes: acc.minutes + s.minutes,
        nineties: acc.nineties + s.nineties,
        goals: acc.goals + s.goals,
        assists: acc.assists + s.assists,
        xg: acc.xg + s.xg,
        xag: acc.xag + s.xag,
        prgP: acc.prgP + s.prgP,
        prgC: acc.prgC + s.prgC,
        tklInt: acc.tklInt + s.tklInt,
      }),
      { mp: 0, starts: 0, minutes: 0, nineties: 0, goals: 0, assists: 0, xg: 0, xag: 0, prgP: 0, prgC: 0, tklInt: 0 }
    );
    const n90 = Math.max(totals.nineties, 0.1);
    const val = mlOutput.valuationsById[p.id];

    return {
      Player_ID: p.id,
      Full_Name: p.fullName,
      League_Tier: p.league,
      Current_Club: p.club,
      Pos: p.pos,
      Seasons_Logged: seasons.length,
      Career_MP: totals.mp,
      Career_Starts: totals.starts,
      Career_Minutes: totals.minutes,
      Career_Goals: totals.goals,
      Career_Assists: totals.assists,
      Career_G_plus_A: totals.goals + totals.assists,
      Career_Gls_Per90: Number((totals.goals / n90).toFixed(2)),
      Career_Ast_Per90: Number((totals.assists / n90).toFixed(2)),
      Career_xG: Number(totals.xg.toFixed(1)),
      Career_xAG: Number(totals.xag.toFixed(1)),
      Career_PrgP: totals.prgP,
      Career_PrgC: totals.prgC,
      Career_Tkl_Int: totals.tklInt,
      Current_Market_Value_GBP_M: p.marketValue,
      ML_Fair_Value_GBP_M: val?.ensemblePredicted ?? p.marketValue,
      YoY_Change_Pct: val?.valueChange12mPct ?? 0,
    };
  });

  // Sheet 4: League Tier EDA Summary
  const tierSummaryRows = ALL_TIERS.map((tier) => {
    const subset = players.filter((p) => p.league === tier);
    const stats = computeDescriptiveStats(subset.map((p) => p.marketValue));
    const avgAge = subset.length > 0 ? Number((subset.reduce((a, p) => a + p.age, 0) / subset.length).toFixed(1)) : 0;
    const avgWage = subset.length > 0 ? Math.round(subset.reduce((a, p) => a + p.wageWeekly, 0) / subset.length) : 0;
    const totalSeasonLogs = subset.reduce((a, p) => a + p.careerHistory.length, 0);
    return {
      League_Tier: tier,
      Players_In_Dataset: subset.length,
      Career_Season_Rows: totalSeasonLogs,
      Total_Market_Value_GBP_M: stats.totalSum,
      Mean_Market_Value_GBP_M: stats.mean,
      Median_Market_Value_GBP_M: stats.median,
      Mean_Age: avgAge,
      Mean_Weekly_Wage_GBP: avgWage,
    };
  });

  const wb = XLSX.utils.book_new();

  const wsPersonal = XLSX.utils.json_to_sheet(personalRows);
  const wsSeasons = XLSX.utils.json_to_sheet(careerSeasonRows);
  const wsTotals = XLSX.utils.json_to_sheet(careerTotalsRows);
  const wsTierEda = XLSX.utils.json_to_sheet(tierSummaryRows);

  wsPersonal['!cols'] = [
    { wch: 15 }, { wch: 22 }, { wch: 12 }, { wch: 6 }, { wch: 16 }, { wch: 24 },
    { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 10 },
    { wch: 22 }, { wch: 20 }, { wch: 8 }, { wch: 12 }, { wch: 10 }, { wch: 14 },
    { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 22 }, { wch: 42 },
  ];
  wsSeasons['!cols'] = [
    { wch: 15 }, { wch: 22 }, { wch: 18 }, { wch: 8 }, { wch: 10 }, { wch: 8 },
    { wch: 22 }, { wch: 20 }, { wch: 20 }, { wch: 6 }, { wch: 8 }, { wch: 9 },
    { wch: 9 }, { wch: 7 }, { wch: 8 }, { wch: 8 }, { wch: 10 }, { wch: 8 },
    { wch: 8 }, { wch: 8 }, { wch: 7 }, { wch: 7 }, { wch: 7 }, { wch: 7 },
    { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 14 },
  ];
  wsTotals['!cols'] = Array.from({ length: 22 }, (_, i) => ({ wch: i < 4 ? 20 : 12 }));
  wsTierEda['!cols'] = Array.from({ length: 8 }, () => ({ wch: 22 }));

  XLSX.utils.book_append_sheet(wb, wsPersonal, 'Players_Personal_Details');
  XLSX.utils.book_append_sheet(wb, wsSeasons, 'Career_Season_Stats');
  XLSX.utils.book_append_sheet(wb, wsTotals, 'Career_Totals_Summary');
  XLSX.utils.book_append_sheet(wb, wsTierEda, 'League_Tier_EDA_Summary');

  const safeSuffix = tierFilter === 'ALL' ? 'All_Leagues' : tierFilter.replace(/\s+/g, '_');
  const filename = `PitchValue_FBRef_Career_Dataset_${safeSuffix}.xlsx`;

  XLSX.writeFile(wb, filename);

  return {
    filename,
    playerCount: scoped.length,
    seasonRowsCount: careerSeasonRows.length,
  };
}

export const FBREF_PYTHON_SCRAPER_SCRIPT = `# PitchValue — English & Spanish Football Leagues FBRef Collector
# Collects Premier League, La Liga, EFL Championship, Segunda División, League One & League Two
# player personal details + season-by-season career logs into PitchValue .xlsx format.
#
# Install: pip install soccerdata pandas openpyxl
# Note: Respect FBRef rate limits (~3-4s between requests).

import pandas as pd
import soccerdata as sd

LEAGUES = [
    "ENG-Premier League",
    "ESP-La Liga",
    "ENG-Championship",
    # For Segunda División, League One & League Two, pass FBRef competition IDs 17, 15 & 16 via worldfootballR or FBRef CSV exports
]
SEASONS = ["2019-2020", "2020-2021", "2021-2022", "2022-2023", "2023-2024", "2024-2025", "2025-2026"]

fbref = sd.FBref(leagues=LEAGUES, seasons=SEASONS)
std = fbref.read_player_season_stats(stat_type="standard").reset_index()
passing = fbref.read_player_season_stats(stat_type="passing").reset_index()
gca = fbref.read_player_season_stats(stat_type="goal_shot_creation").reset_index()
defense = fbref.read_player_season_stats(stat_type="defense").reset_index()

with pd.ExcelWriter("English_Pyramid_FBRef_Full.xlsx", engine="openpyxl") as writer:
    std.to_excel(writer, sheet_name="Career_Season_Stats", index=False)
    passing.to_excel(writer, sheet_name="Passing_Stats", index=False)
    gca.to_excel(writer, sheet_name="GCA_SCA_Stats", index=False)
    defense.to_excel(writer, sheet_name="Defensive_Stats", index=False)

print("Exported English_Pyramid_FBRef_Full.xlsx — upload directly in PitchValue Database tab.")`;
