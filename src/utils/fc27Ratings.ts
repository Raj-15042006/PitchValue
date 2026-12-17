import { PlayerRecord } from '../types/player';

export type FC27CardTier = 'elite' | 'gold' | 'silver' | 'bronze';

export interface FC27AttributeItem {
  code: string;
  label: string;
  value: number;
}

export interface FC27RatingProfile {
  ovr: number;
  pot: number;
  growth: number;
  tier: FC27CardTier;
  tierLabel: string;
  isGK: boolean;
  attributes: FC27AttributeItem[]; // Always 6 items in classic FC order
  weakFoot: number; // 1–5
  skillMoves: number; // 1–5
  roleTitle: string;
  workRate: string;
}

function clampAttr(v: number): number {
  return Math.max(32, Math.min(99, Math.round(v)));
}

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

export function getFC27Tier(ovr: number): { tier: FC27CardTier; label: string } {
  if (ovr >= 85) return { tier: 'elite', label: 'Iconic Gold' };
  if (ovr >= 75) return { tier: 'gold', label: 'Rare Gold' };
  if (ovr >= 65) return { tier: 'silver', label: 'Rare Silver' };
  return { tier: 'bronze', label: 'Rare Bronze' };
}

function resolveRoleTitle(player: PlayerRecord): string {
  switch (player.pos) {
    case 'ST':
      return player.personal.heightCm >= 186 ? 'Target Forward' : 'Advanced Striker';
    case 'RW':
    case 'LW':
      return player.fbref.npxgPer90 >= 0.3 ? 'Inside Forward' : 'Touchline Winger';
    case 'CAM':
      return player.fbref.scaPer90 >= 4.2 ? 'Shadow Playmaker' : 'Classic No. 10';
    case 'CM':
      return player.fbref.tklIntPer90 >= 2.8 ? 'Box-to-Box' : 'Deep Playmaker';
    case 'CDM':
      return player.fbref.prgPPer90 >= 5.2 ? 'Deep-Lying Anchor' : 'Destroyer';
    case 'RM':
    case 'LM':
      return 'Wide Midfielder';
    case 'RB':
    case 'LB':
      return player.fbref.prgCPer90 >= 2.3 ? 'Attacking Fullback' : 'Balanced Fullback';
    case 'RWB':
    case 'LWB':
      return 'Attacking Wingback';
    case 'CB':
      return player.fbref.passCmpPct >= 86 ? 'Ball-Playing Defender' : 'Stopper';
    case 'GK':
      return player.fbref.passCmpPct >= 78 ? 'Sweeper Keeper' : 'Shot Stopper';
  }
}

/**
 * Computes FC27-style OVR, POT, card tier, and 6-face-attribute breakdown
 * directly from real player rating, physical profile, position, and per-90 FBRef metrics.
 */
export function computeFC27Profile(player: PlayerRecord): FC27RatingProfile {
  const ovr = clampAttr(player.overall);
  const pot = clampAttr(Math.max(player.overall, player.potential));
  const growth = Math.max(0, pot - ovr);
  const { tier, label: tierLabel } = getFC27Tier(ovr);
  const f = player.fbref;
  const h = stableHash(`${player.id}-${player.fullName}`);
  const ageSpeedOffset =
    player.age <= 24 ? 5 : player.age <= 28 ? 2 : player.age <= 31 ? -3 : -8;

  if (player.pos === 'GK' || player.posGroup === 'GK') {
    const saveFactor = ((f.savePct ?? 71) - 70) * 0.7;
    const div = clampAttr(ovr + 1 + saveFactor * 0.6 + (h - 0.5) * 4);
    const han = clampAttr(ovr - 1 + saveFactor * 0.4 + (0.5 - h) * 4);
    const kic = clampAttr(ovr - 4 + (f.passCmpPct - 74) * 0.45);
    const ref = clampAttr(ovr + 2 + saveFactor * 0.75 + (h - 0.4) * 3);
    const spd = clampAttr(44 + Math.max(-8, Math.min(14, ageSpeedOffset + (ovr - 72) * 0.4)));
    const pos = clampAttr(ovr + (player.age >= 27 ? 2 : -1) + saveFactor * 0.5);

    return {
      ovr,
      pot,
      growth,
      tier,
      tierLabel,
      isGK: true,
      attributes: [
        { code: 'DIV', label: 'Diving', value: div },
        { code: 'HAN', label: 'Handling', value: han },
        { code: 'KIC', label: 'Kicking', value: kic },
        { code: 'REF', label: 'Reflexes', value: ref },
        { code: 'SPD', label: 'Speed', value: spd },
        { code: 'POS', label: 'Positioning', value: pos },
      ],
      weakFoot: player.overall >= 82 ? 3 : 2,
      skillMoves: 1,
      roleTitle: resolveRoleTitle(player),
      workRate: 'Med / Med',
    };
  }

  const isWinger = player.pos === 'LW' || player.pos === 'RW' || player.pos === 'LM' || player.pos === 'RM';
  const isStriker = player.pos === 'ST';
  const isCAM = player.pos === 'CAM';
  const isFullback = player.pos === 'RB' || player.pos === 'LB' || player.pos === 'RWB' || player.pos === 'LWB';
  const isCB = player.pos === 'CB';
  const isCDM = player.pos === 'CDM';

  // PAC (Pace)
  const pacBase =
    ovr +
    (isWinger ? 7 : isFullback ? 5 : isStriker ? 3 : isCB ? -8 : isCDM ? -6 : -2) +
    ageSpeedOffset +
    Math.min(7, f.prgCPer90 * 1.4) -
    Math.max(0, (player.personal.heightCm - 186) * 0.55);

  // SHO (Shooting)
  const shoBase =
    ovr +
    (isStriker ? 6 : isWinger || isCAM ? 1 : isCB ? -26 : isFullback ? -17 : isCDM ? -12 : -7) +
    Math.min(12, f.npxgPer90 * 18 + f.glsPer90 * 9) -
    4;

  // PAS (Passing)
  const pasBase =
    ovr +
    (isCAM ? 5 : player.posGroup === 'MID' ? 3 : isFullback ? 0 : isCB ? -8 : isStriker ? -8 : 0) +
    (f.passCmpPct - 80) * 0.42 +
    Math.min(9, f.prgPPer90 * 0.9 + f.xagPer90 * 18) -
    4;

  // DRI (Dribbling)
  const driBase =
    ovr +
    (isWinger || isCAM ? 5 : isStriker ? 1 : isCB ? -14 : isCDM ? -4 : isFullback ? -1 : 1) +
    Math.min(8, f.succTakeOnsPer90 * 2.5 + f.prgCPer90 * 0.9) -
    3;

  // DEF (Defending)
  const defBase =
    ovr +
    (isCB ? 4 : isCDM ? 2 : isFullback ? 0 : player.pos === 'CM' ? -5 : isStriker ? -34 : -28) +
    Math.min(10, f.tklIntPer90 * 2.1) -
    4;

  // PHY (Physicality)
  const heightBonus = (player.personal.heightCm - 178) * 0.65;
  const weightBonus = (player.personal.weightKg - 74) * 0.35;
  const phyBase =
    ovr +
    (isCB ? 3 : isCDM ? 2 : isStriker ? 0 : isWinger || isCAM ? -10 : -4) +
    heightBonus +
    weightBonus;

  const weakFoot = Math.min(5, Math.max(2, Math.round(2.6 + (ovr - 70) / 14 + (h - 0.5) * 1.4)));
  const skillMoves = Math.min(
    5,
    Math.max(
      2,
      Math.round(
        (isWinger || isCAM ? 3.5 : isStriker || player.pos === 'CM' ? 3.0 : isCB ? 2.0 : 2.6) +
          (ovr - 74) / 18 +
          (h - 0.5)
      )
    )
  );

  const workRate =
    isWinger || isStriker || isCAM
      ? 'High / Med'
      : isCB || isCDM
      ? 'Med / High'
      : isFullback
      ? 'High / High'
      : 'High / Med';

  return {
    ovr,
    pot,
    growth,
    tier,
    tierLabel,
    isGK: false,
    attributes: [
      { code: 'PAC', label: 'Pace', value: clampAttr(pacBase) },
      { code: 'SHO', label: 'Shooting', value: clampAttr(shoBase) },
      { code: 'PAS', label: 'Passing', value: clampAttr(pasBase) },
      { code: 'DRI', label: 'Dribbling', value: clampAttr(driBase) },
      { code: 'DEF', label: 'Defending', value: clampAttr(defBase) },
      { code: 'PHY', label: 'Physical', value: clampAttr(phyBase) },
    ],
    weakFoot,
    skillMoves,
    roleTitle: resolveRoleTitle(player),
    workRate,
  };
}

export function getAttrBarTone(val: number): string {
  if (val >= 85) return 'bg-[#84cc16]';
  if (val >= 75) return 'bg-[#16a34a]';
  if (val >= 65) return 'bg-[#d97706]';
  return 'bg-[#94a3b8]';
}

export function getAttrTextTone(val: number, onDark = false): string {
  if (onDark) {
    if (val >= 85) return 'text-[#c4f85a]';
    if (val >= 75) return 'text-[#86efac]';
    if (val >= 65) return 'text-[#fcd34d]';
    return 'text-[#9ca3af]';
  }
  if (val >= 85) return 'text-[#4d7c0f]';
  if (val >= 75) return 'text-[#15803d]';
  if (val >= 65) return 'text-[#b45309]';
  return 'text-[#6b7280]';
}
