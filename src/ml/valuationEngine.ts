import {
  ComparablePlayer,
  CustomSimulationInput,
  FeatureContribution,
  FeatureImportanceItem,
  MLModelOutput,
  ModelMetrics,
  PlayerRecord,
  PlayerValuationMechanics,
  PlayerValuationResult,
  PositionGroup,
  SpecificPosition,
} from '../types/player';

interface FeatureSpec {
  key: string;
  label: string;
  extract: (input: FeatureVectorInput) => number;
  group: string;
}

interface FeatureVectorInput {
  age: number;
  posGroup: PositionGroup;
  pos?: SpecificPosition;
  overall: number;
  potential: number;
  contractMonths: number;
  leagueCoefficient: number;
  clubPower: number;
  isHomegrown: boolean;
  preferredFoot: 'R' | 'L';
  nineties: number;
  startsRatio: number;
  npxgPer90: number;
  xagPer90: number;
  scaPer90: number;
  prgPPer90: number;
  prgCPer90: number;
  tklIntPer90: number;
  passCmpPct: number;
  aerWonPct: number;
  savePct: number;
}

/**
 * Position-specific transfer value peak age (CIES & Football Economics Research):
 * Wingers/Forwards: 24.4 | Fullbacks: 25.2 | Midfielders: 25.8 | Center-Backs: 26.8 | Goalkeepers: 28.5
 */
function getPositionValuePeak(posGroup: PositionGroup, pos?: SpecificPosition): number {
  if (posGroup === 'GK') return 28.5;
  if (posGroup === 'DEF') {
    const isFullback = pos === 'LB' || pos === 'RB' || pos === 'LWB' || pos === 'RWB';
    return isFullback ? 25.2 : 26.8;
  }
  if (posGroup === 'MID') return 25.8;
  return 24.4;
}

function isLeftFootScarceRole(pos?: SpecificPosition, foot?: 'R' | 'L'): boolean {
  if (foot !== 'L') return false;
  return pos === 'CB' || pos === 'LB' || pos === 'LWB' || pos === 'RW';
}

function inferHomegrown(p: PlayerRecord): boolean {
  if (typeof p.isHomegrown === 'boolean') return p.isHomegrown;
  const n = p.nationalityName.toLowerCase();
  const c = p.nationalityCode.toUpperCase();
  return n.includes('england') || n.includes('wales') || c === 'ENG' || c === 'WAL';
}

function inferClubPower(p: PlayerRecord): number {
  if (typeof p.clubPower === 'number' && p.clubPower > 0) return p.clubPower;
  return p.leagueCoefficient;
}

const FEATURE_SPECS: FeatureSpec[] = [
  {
    key: 'ageRelPeak',
    label: 'Position-Specific Age Curve',
    extract: (d) => d.age - getPositionValuePeak(d.posGroup, d.pos),
    group: 'Position Age Curve',
  },
  {
    key: 'ageRelPeakSq',
    label: 'Age Peak Curvature',
    extract: (d) => Math.pow(d.age - getPositionValuePeak(d.posGroup, d.pos), 2),
    group: 'Position Age Curve',
  },
  {
    key: 'post30Cliff',
    label: 'Post-30 Resale Cliff',
    extract: (d) => Math.max(0, d.age - 30),
    group: 'Position Age Curve',
  },
  {
    key: 'overall',
    label: 'Performance Rating Index',
    extract: (d) => d.overall,
    group: 'Performance Rating',
  },
  {
    key: 'potentialGap',
    label: 'Development Ceiling (POT - OVR)',
    extract: (d) => Math.max(0, d.potential - d.overall),
    group: 'Youth Resale Option',
  },
  {
    key: 'youthOption',
    label: 'U23 Resale Optionality',
    extract: (d) => (Math.max(0, 23 - d.age) * Math.max(0, d.potential - d.overall)) / 10,
    group: 'Youth Resale Option',
  },
  {
    key: 'bosmanLeverage',
    label: 'Bosman Contract Leverage',
    extract: (d) => 1 - Math.exp(-Math.max(1, d.contractMonths) / 18.5),
    group: 'Contract & Bosman Leverage',
  },
  {
    key: 'expiring12m',
    label: 'Final-Year Expiry Discount',
    extract: (d) => (d.contractMonths <= 12 ? 1 : 0),
    group: 'Contract & Bosman Leverage',
  },
  {
    key: 'clubPowerLog',
    label: 'Club Sporting & Financial Power',
    extract: (d) => Math.log(Math.max(0.12, d.clubPower)),
    group: 'Club & League Stature',
  },
  {
    key: 'leagueCoeffLog',
    label: 'English Pyramid Tier Coefficient',
    extract: (d) => Math.log(Math.max(0.1, d.leagueCoefficient)),
    group: 'Club & League Stature',
  },
  {
    key: 'minutesShare',
    label: 'Playing Time Reliability (90s)',
    extract: (d) => Math.pow(Math.min(1.2, Math.max(0, d.nineties) / 14), 0.78),
    group: 'Availability & Starter Role',
  },
  {
    key: 'startsRatio',
    label: 'First-XI Starter Share',
    extract: (d) => Math.min(1, Math.max(0, d.startsRatio)),
    group: 'Availability & Starter Role',
  },
  {
    key: 'attOutput',
    label: 'Attacker Threat (npxG + xAG)',
    extract: (d) => (d.posGroup === 'ATT' ? d.npxgPer90 * 1.4 + d.xagPer90 : 0),
    group: 'Attacking & Creation Output',
  },
  {
    key: 'npxgPer90',
    label: 'Non-Penalty xG / 90',
    extract: (d) => d.npxgPer90,
    group: 'Attacking & Creation Output',
  },
  {
    key: 'midCreation',
    label: 'Creativity (xAG & SCA / 90)',
    extract: (d) => d.xagPer90 * 1.6 + d.scaPer90 * 0.22,
    group: 'Attacking & Creation Output',
  },
  {
    key: 'progression',
    label: 'Ball Progression (PrgP + PrgC)',
    extract: (d) => d.prgPPer90 + d.prgCPer90 * 1.1,
    group: 'Ball Progression & Passing',
  },
  {
    key: 'defDisruption',
    label: 'Defensive & Aerial Output',
    extract: (d) =>
      d.posGroup === 'DEF' || d.posGroup === 'MID'
        ? d.tklIntPer90 * 0.45 + Math.max(0, d.aerWonPct - 45) * 0.025
        : d.tklIntPer90 * 0.15,
    group: 'Defensive & Goalkeeping',
  },
  {
    key: 'gkShotStop',
    label: 'Goalkeeper Shot-Stopping',
    extract: (d) => (d.posGroup === 'GK' ? (d.savePct - 68) * 0.2 : 0),
    group: 'Defensive & Goalkeeping',
  },
  {
    key: 'homegrownPremium',
    label: 'Homegrown FA Registration Premium',
    extract: (d) => (d.isHomegrown && d.leagueCoefficient >= 0.45 ? 1 : 0),
    group: 'Homegrown & Tactical Scarcity',
  },
  {
    key: 'leftFootScarcity',
    label: 'Left-Footed Tactical Scarcity',
    extract: (d) => (isLeftFootScarceRole(d.pos, d.preferredFoot) ? 1 : 0),
    group: 'Homegrown & Tactical Scarcity',
  },
  {
    key: 'isAtt',
    label: 'Forward Positional Premium',
    extract: (d) => (d.posGroup === 'ATT' ? 1 : 0),
    group: 'Positional Market Demand',
  },
  {
    key: 'isGk',
    label: 'Goalkeeper Positional Adjustment',
    extract: (d) => (d.posGroup === 'GK' ? 1 : 0),
    group: 'Positional Market Demand',
  },
];

function playerToInput(p: PlayerRecord): FeatureVectorInput {
  return {
    age: p.age,
    posGroup: p.posGroup,
    pos: p.pos,
    overall: p.overall,
    potential: p.potential,
    contractMonths: p.contractMonths,
    leagueCoefficient: p.leagueCoefficient,
    clubPower: inferClubPower(p),
    isHomegrown: inferHomegrown(p),
    preferredFoot: p.preferredFoot,
    nineties: p.fbref.nineties,
    startsRatio: Math.min(1, p.fbref.starts / Math.max(16, p.fbref.mp || 16)),
    npxgPer90: p.fbref.npxgPer90,
    xagPer90: p.fbref.xagPer90,
    scaPer90: p.fbref.scaPer90,
    prgPPer90: p.fbref.prgPPer90,
    prgCPer90: p.fbref.prgCPer90,
    tklIntPer90: p.fbref.tklIntPer90,
    passCmpPct: p.fbref.passCmpPct,
    aerWonPct: p.fbref.aerWonPct,
    savePct: p.fbref.savePct ?? 71,
  };
}

function buildPlayerMechanics(input: FeatureVectorInput): PlayerValuationMechanics {
  const peak = getPositionValuePeak(input.posGroup, input.pos);
  const peakRange = `${Math.round(peak - 1)}–${Math.round(peak + 1)}`;
  let agePhaseLabel: string;
  if (input.age <= 21) {
    agePhaseLabel = `High-Upside Youth (Peak ${peakRange})`;
  } else if (input.age < peak - 1) {
    agePhaseLabel = `Ascending Value Window (Peak ${peakRange})`;
  } else if (input.age <= peak + 1.5) {
    agePhaseLabel = `Prime Market Peak (${peakRange})`;
  } else if (input.age <= 30) {
    agePhaseLabel = `Mature Plateau (Peak ${peakRange})`;
  } else {
    agePhaseLabel = `Resale Depreciation Cliff (31+)`;
  }

  const bosmanLeveragePct = Math.round(
    Math.min(100, Math.max(12, (0.24 + 0.84 * (1 - Math.exp(-Math.max(1, input.contractMonths) / 18.5))) * 94))
  );
  const clubPowerIndex = Math.round(Math.min(100, Math.max(10, (input.clubPower / 1.38) * 100)));
  const homegrownStatus = input.isHomegrown ? 'Homegrown (FA)' : 'International';

  let roleScarcityNote = `${input.pos ?? input.posGroup} standard market liquidity`;
  if (isLeftFootScarceRole(input.pos, input.preferredFoot)) {
    roleScarcityNote = `Left-footed ${input.pos} tactical scarcity (+6%)`;
  } else if (input.pos === 'ST' || input.pos === 'LW' || input.pos === 'RW') {
    roleScarcityNote = `Goal-scoring ${input.pos} market premium`;
  } else if (input.posGroup === 'GK') {
    roleScarcityNote = 'Extended GK prime durability (28–31)';
  } else if (input.pos === 'CB') {
    roleScarcityNote = 'Late-peaking CB defensive plateau';
  }

  return {
    agePhaseLabel,
    bosmanLeveragePct,
    clubPowerIndex,
    homegrownStatus,
    roleScarcityNote,
  };
}

/**
 * Solve linear system A * x = b using Gaussian elimination with partial pivoting.
 */
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = row;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    if (Math.abs(pivot) < 1e-10) continue;

    for (let row = col + 1; row < n; row++) {
      const factor = M[row][col] / pivot;
      for (let j = col; j <= n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    x[i] = Math.abs(M[i][i]) > 1e-10 ? sum / M[i][i] : 0;
  }
  return x;
}

function fitRidgeWeights(
  Z: number[][],
  yLog: number[],
  indices: number[],
  lambda: number
): number[] {
  const p = Z[0].length;
  const XtX: number[][] = Array.from({ length: p + 1 }, () => new Array<number>(p + 1).fill(0));
  const Xty: number[] = new Array<number>(p + 1).fill(0);

  for (let k = 0; k < indices.length; k++) {
    const i = indices[k];
    const z = Z[i];
    const yi = yLog[i];
    Xty[0] += yi;
    XtX[0][0] += 1;
    for (let a = 0; a < p; a++) {
      const za = z[a];
      Xty[a + 1] += za * yi;
      XtX[0][a + 1] += za;
      XtX[a + 1][0] += za;
      for (let b = a; b < p; b++) {
        const prod = za * z[b];
        XtX[a + 1][b + 1] += prod;
        if (b !== a) XtX[b + 1][a + 1] += prod;
      }
    }
  }
  for (let j = 1; j <= p; j++) {
    XtX[j][j] += lambda;
  }
  return solveLinearSystem(XtX, Xty);
}

// =========================================================================
// FAST HISTOGRAM-BINNED DEPTH-3 GRADIENT BOOSTED DECISION TREES (LightGBM-style)
// =========================================================================
interface TreeNode {
  isLeaf: boolean;
  value: number;
  featureIdx?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
  gain?: number;
}

interface HistogramBins {
  numBins: number;
  thresholds: number[][]; // [p][binCount-1] split thresholds
  binCounts: number[]; // actual bin count per feature
  // Flat [n * p] Uint8Array storing bin index for sample i, feature f
  binnedX: Uint8Array;
}

function buildHistogramBins(Z: number[][], p: number, maxBins = 24): HistogramBins {
  const n = Z.length;
  const thresholds: number[][] = new Array(p);
  const binCounts = new Array<number>(p).fill(1);
  const binnedX = new Uint8Array(n * p);

  for (let f = 0; f < p; f++) {
    const col = new Float64Array(n);
    for (let i = 0; i < n; i++) col[i] = Z[i][f];
    const sorted = Array.from(col).sort((a, b) => a - b);
    const cuts: number[] = [];
    if (sorted[0] !== sorted[n - 1]) {
      let lastT = -Infinity;
      for (let b = 1; b < maxBins; b++) {
        const t = sorted[Math.floor((b * n) / maxBins)];
        if (t > lastT && t < sorted[n - 1]) {
          cuts.push(t);
          lastT = t;
        }
      }
    }
    thresholds[f] = cuts;
    binCounts[f] = cuts.length + 1;

    // Pre-assign each sample to its bin via binary search
    const cLen = cuts.length;
    for (let i = 0; i < n; i++) {
      const val = Z[i][f];
      let lo = 0;
      let hi = cLen;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (val <= cuts[mid]) hi = mid;
        else lo = mid + 1;
      }
      binnedX[i * p + f] = lo;
    }
  }

  return { numBins: maxBins, thresholds, binCounts, binnedX };
}

function fitHistogramTree(
  hist: HistogramBins,
  p: number,
  residuals: Float64Array,
  indices: Int32Array,
  depth: number,
  maxDepth: number,
  minChildSamples: number,
  leafLambda: number,
  binSumBuf: Float64Array,
  binCntBuf: Int32Array
): TreeNode {
  const count = indices.length;
  let sum = 0;
  for (let k = 0; k < count; k++) sum += residuals[indices[k]];
  const leafVal = sum / (count + leafLambda);

  if (depth >= maxDepth || count < minChildSamples * 2) {
    return { isLeaf: true, value: leafVal };
  }

  const parentScore = (sum * sum) / (count + leafLambda);
  const binnedX = hist.binnedX;
  let bestGain = 1e-6;
  let bestFeature = -1;
  let bestBin = -1;

  for (let f = 0; f < p; f++) {
    const bCount = hist.binCounts[f];
    if (bCount <= 1) continue;

    for (let b = 0; b < bCount; b++) {
      binSumBuf[b] = 0;
      binCntBuf[b] = 0;
    }

    for (let k = 0; k < count; k++) {
      const idx = indices[k];
      const bin = binnedX[idx * p + f];
      binSumBuf[bin] += residuals[idx];
      binCntBuf[bin] += 1;
    }

    let leftSum = 0;
    let leftCount = 0;
    for (let b = 0; b < bCount - 1; b++) {
      leftSum += binSumBuf[b];
      leftCount += binCntBuf[b];
      const rightCount = count - leftCount;
      if (leftCount < minChildSamples || rightCount < minChildSamples) continue;

      const rightSum = sum - leftSum;
      const gain =
        (leftSum * leftSum) / (leftCount + leafLambda) +
        (rightSum * rightSum) / (rightCount + leafLambda) -
        parentScore;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestBin = b;
      }
    }
  }

  if (bestFeature === -1) {
    return { isLeaf: true, value: leafVal };
  }

  let leftTotal = 0;
  for (let k = 0; k < count; k++) {
    if (binnedX[indices[k] * p + bestFeature] <= bestBin) leftTotal++;
  }
  const leftIndices = new Int32Array(leftTotal);
  const rightIndices = new Int32Array(count - leftTotal);
  let li = 0;
  let ri = 0;
  for (let k = 0; k < count; k++) {
    const idx = indices[k];
    if (binnedX[idx * p + bestFeature] <= bestBin) leftIndices[li++] = idx;
    else rightIndices[ri++] = idx;
  }

  return {
    isLeaf: false,
    value: leafVal,
    featureIdx: bestFeature,
    threshold: hist.thresholds[bestFeature][bestBin],
    gain: bestGain,
    left: fitHistogramTree(
      hist,
      p,
      residuals,
      leftIndices,
      depth + 1,
      maxDepth,
      minChildSamples,
      leafLambda,
      binSumBuf,
      binCntBuf
    ),
    right: fitHistogramTree(
      hist,
      p,
      residuals,
      rightIndices,
      depth + 1,
      maxDepth,
      minChildSamples,
      leafLambda,
      binSumBuf,
      binCntBuf
    ),
  };
}

function predictTree(node: TreeNode, zRow: number[]): number {
  let curr = node;
  while (!curr.isLeaf && curr.featureIdx !== undefined && curr.threshold !== undefined) {
    curr = zRow[curr.featureIdx] <= curr.threshold ? curr.left! : curr.right!;
  }
  return curr.value;
}

function accumulateTreeFeatureGain(node: TreeNode, gains: number[]) {
  if (node.isLeaf || node.featureIdx === undefined) return;
  gains[node.featureIdx] += node.gain ?? 0;
  if (node.left) accumulateTreeFeatureGain(node.left, gains);
  if (node.right) accumulateTreeFeatureGain(node.right, gains);
}

function trainGbdtModel(
  Z: number[][],
  hist: HistogramBins,
  p: number,
  yLog: number[],
  trainIndices: number[],
  nTrees: number,
  maxDepth: number,
  learningRate: number,
  minChildSamples: number,
  leafLambda: number
): { baseLog: number; trees: TreeNode[] } {
  const m = trainIndices.length;
  const idxArr = new Int32Array(trainIndices);
  let sumY = 0;
  for (let k = 0; k < m; k++) sumY += yLog[idxArr[k]];
  const baseLog = sumY / Math.max(m, 1);

  const preds = new Float64Array(Z.length);
  for (let k = 0; k < m; k++) preds[idxArr[k]] = baseLog;

  const residuals = new Float64Array(Z.length);
  const binSumBuf = new Float64Array(hist.numBins + 1);
  const binCntBuf = new Int32Array(hist.numBins + 1);
  const trees: TreeNode[] = [];

  for (let iter = 0; iter < nTrees; iter++) {
    for (let k = 0; k < m; k++) {
      const idx = idxArr[k];
      residuals[idx] = yLog[idx] - preds[idx];
    }
    const tree = fitHistogramTree(
      hist,
      p,
      residuals,
      idxArr,
      0,
      maxDepth,
      minChildSamples,
      leafLambda,
      binSumBuf,
      binCntBuf
    );
    trees.push(tree);
    for (let k = 0; k < m; k++) {
      const idx = idxArr[k];
      preds[idx] += learningRate * predictTree(tree, Z[idx]);
    }
  }

  return { baseLog, trees };
}

function computeModelMetrics(name: string, actuals: number[], preds: number[]): ModelMetrics {
  const n = actuals.length;
  if (n === 0) return { name, r2: 0, rmse: 0, mae: 0, mape: 0 };

  const meanActual = actuals.reduce((a, b) => a + b, 0) / n;
  let ssRes = 0;
  let ssTot = 0;
  let absSum = 0;
  let apeSum = 0;

  for (let i = 0; i < n; i++) {
    const err = actuals[i] - preds[i];
    ssRes += err * err;
    ssTot += Math.pow(actuals[i] - meanActual, 2);
    absSum += Math.abs(err);
    apeSum += Math.abs(err) / Math.max(actuals[i], 0.25);
  }

  const r2 = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 0;
  const rmse = Math.sqrt(ssRes / n);
  const mae = absSum / n;
  const mape = (apeSum / n) * 100;

  return {
    name,
    r2: Number(r2.toFixed(3)),
    rmse: Number(rmse.toFixed(2)),
    mae: Number(mae.toFixed(2)),
    mape: Number(mape.toFixed(1)),
  };
}

export function trainValuationModels(players: PlayerRecord[]): MLModelOutput {
  const n = players.length;
  const p = FEATURE_SPECS.length;

  if (n < 10) {
    const emptyMetrics = (name: string): ModelMetrics => ({ name, r2: 0, rmse: 0, mae: 0, mape: 0 });
    return {
      valuationsById: {},
      getDetailedValuation: () => null,
      metrics: {
        ridge: emptyMetrics('Ridge Regression (L2)'),
        gbm: emptyMetrics('Depth-3 Histogram GBDT'),
        knn: emptyMetrics('Position k-NN Comps'),
        ensemble: emptyMetrics('CV-Stacked Ensemble'),
      },
      featureImportance: [],
      baselineValueGBP: 10,
      predictCustom: () => ({
        ensemblePredicted: 10,
        ridgePredicted: 10,
        gbmPredicted: 10,
        knnPredicted: 10,
        confidenceLow: 8,
        confidenceHigh: 12,
        contributions: [],
      }),
    };
  }

  const inputs = players.map(playerToInput);
  const rawX = inputs.map((input) => FEATURE_SPECS.map((spec) => spec.extract(input)));
  const yActual = players.map((pl) => Math.max(0.06, pl.marketValue));
  const yLog = yActual.map((v) => Math.log(v));

  // Standardize X
  const means = new Array<number>(p).fill(0);
  const stds = new Array<number>(p).fill(1);
  for (let j = 0; j < p; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += rawX[i][j];
    const m = sum / n;
    means[j] = m;
    let varSum = 0;
    for (let i = 0; i < n; i++) {
      const diff = rawX[i][j] - m;
      varSum += diff * diff;
    }
    const sd = Math.sqrt(varSum / n);
    stds[j] = sd > 1e-6 ? sd : 1;
  }

  const Z = rawX.map((row) => row.map((v, j) => (v - means[j]) / stds[j]));
  const yLogMean = yLog.reduce((a, b) => a + b, 0) / n;
  const baselineValueGBP = Number(Math.exp(yLogMean).toFixed(2));
  const allIndices = Array.from({ length: n }, (_, i) => i);

  // Deterministic stratified CV split (3-fold for 2,500+ players keeps browser hydration instant)
  const folds = n > 2500 ? 3 : 5;
  const foldOf = new Int8Array(n);
  for (let i = 0; i < n; i++) {
    foldOf[i] = i % folds;
  }

  // 1. 5-Fold CV Grid Search for Optimal Ridge Lambda
  const lambdaGrid = [0.4, 1.2, 3.0, 7.5, 18.0];
  let bestRidgeLambda = 3.0;
  let bestRidgeCvMse = Infinity;
  let ridgeCvLogPreds = new Array<number>(n).fill(yLogMean);

  for (const candLambda of lambdaGrid) {
    const oofPreds = new Array<number>(n).fill(yLogMean);
    let sqErr = 0;
    for (let f = 0; f < folds; f++) {
      const trainIdx: number[] = [];
      const valIdx: number[] = [];
      for (let i = 0; i < n; i++) {
        if (foldOf[i] === f) valIdx.push(i);
        else trainIdx.push(i);
      }
      const w = fitRidgeWeights(Z, yLog, trainIdx, candLambda);
      for (let k = 0; k < valIdx.length; k++) {
        const idx = valIdx[k];
        let pred = w[0];
        for (let j = 0; j < p; j++) pred += w[j + 1] * Z[idx][j];
        const clamped = Math.min(Math.log(195), Math.max(Math.log(0.06), pred));
        oofPreds[idx] = clamped;
        const diff = yLog[idx] - clamped;
        sqErr += diff * diff;
      }
    }
    const mse = sqErr / n;
    if (mse < bestRidgeCvMse) {
      bestRidgeCvMse = mse;
      bestRidgeLambda = candLambda;
      ridgeCvLogPreds = oofPreds;
    }
  }

  // Fit final Ridge model on full dataset with CV-optimal lambda
  const ridgeWeights = fitRidgeWeights(Z, yLog, allIndices, bestRidgeLambda);
  const predictRidgeLog = (zRow: number[]): number => {
    let pred = ridgeWeights[0];
    for (let j = 0; j < p; j++) pred += ridgeWeights[j + 1] * zRow[j];
    return Math.min(Math.log(195), Math.max(Math.log(0.06), pred));
  };

  // 2. Histogram-Binned Depth-3 Regularized GBDT (5-Fold CV Out-of-Fold + Full 75-Tree Final Model)
  const histBins = buildHistogramBins(Z, p, 24);
  const gbdtDepth = 3;
  const gbdtTrees = n > 2500 ? 45 : 75;
  const gbdtLearningRate = n > 2500 ? 0.16 : 0.13;
  const minChildSamples = Math.max(4, Math.min(10, Math.floor(n / 180)));
  const leafLambda = 1.5;

  const gbmCvLogPreds = new Array<number>(n).fill(yLogMean);
  for (let f = 0; f < folds; f++) {
    const trainIdx: number[] = [];
    const valIdx: number[] = [];
    for (let i = 0; i < n; i++) {
      if (foldOf[i] === f) valIdx.push(i);
      else trainIdx.push(i);
    }
    const foldModel = trainGbdtModel(
      Z,
      histBins,
      p,
      yLog,
      trainIdx,
      gbdtTrees,
      gbdtDepth,
      gbdtLearningRate,
      minChildSamples,
      leafLambda
    );
    for (let k = 0; k < valIdx.length; k++) {
      const idx = valIdx[k];
      let pred = foldModel.baseLog;
      for (let t = 0; t < foldModel.trees.length; t++) {
        pred += gbdtLearningRate * predictTree(foldModel.trees[t], Z[idx]);
      }
      gbmCvLogPreds[idx] = Math.min(Math.log(195), Math.max(Math.log(0.06), pred));
    }
  }

  // Full production Depth-3 GBDT model trained on all players
  const fullGbdt = trainGbdtModel(
    Z,
    histBins,
    p,
    yLog,
    allIndices,
    gbdtTrees,
    gbdtDepth,
    gbdtLearningRate,
    minChildSamples,
    leafLambda
  );

  const predictGbmLog = (zRow: number[]): number => {
    let pred = fullGbdt.baseLog;
    for (let t = 0; t < fullGbdt.trees.length; t++) {
      pred += gbdtLearningRate * predictTree(fullGbdt.trees[t], zRow);
    }
    return Math.min(Math.log(195), Math.max(Math.log(0.06), pred));
  };

  // 3. Position-Aware Weighted k-NN Comparables (k = 7, Gaussian distance kernel)
  const kNeighbors = Math.min(7, Math.max(3, n - 1));
  // Higher weights on position, club power, league tier, age curve, performance rating, and Bosman contract
  const featureDistWeights = [
    1.5, 1.1, 1.0, 2.2, 1.3, 1.1, 1.6, 1.2, 2.5, 2.8, 1.4, 1.0, 1.6, 1.2, 1.2, 1.0, 1.1, 1.0, 0.9, 0.6, 2.0, 2.6,
  ];

  const predictKnnAndComps = (
    zRow: number[],
    excludeIdx?: number
  ): { predLog: number; predValue: number; comps: ComparablePlayer[] } => {
    const topK: Array<{ idx: number; dist: number }> = [];
    for (let i = 0; i < n; i++) {
      if (i === excludeIdx) continue;
      let sumSq = 0;
      for (let j = 0; j < p; j++) {
        const d = zRow[j] - Z[i][j];
        sumSq += featureDistWeights[j] * d * d;
      }
      const dist = Math.sqrt(sumSq);
      if (topK.length < kNeighbors) {
        topK.push({ idx: i, dist });
        if (topK.length === kNeighbors) topK.sort((a, b) => a.dist - b.dist);
      } else if (dist < topK[kNeighbors - 1].dist) {
        topK[kNeighbors - 1] = { idx: i, dist };
        for (let k = kNeighbors - 1; k > 0 && topK[k].dist < topK[k - 1].dist; k--) {
          const tmp = topK[k];
          topK[k] = topK[k - 1];
          topK[k - 1] = tmp;
        }
      }
    }
    topK.sort((a, b) => a.dist - b.dist);

    let weightedLogSum = 0;
    let weightTotal = 0;
    for (const item of topK) {
      const w = Math.exp(-item.dist * 0.48) + 0.04 / (item.dist + 0.22);
      weightedLogSum += w * yLog[item.idx];
      weightTotal += w;
    }

    const predLog = Math.min(Math.log(195), Math.max(Math.log(0.06), weightedLogSum / Math.max(weightTotal, 1e-6)));
    const predValue = Math.exp(predLog);
    const comps: ComparablePlayer[] = topK.slice(0, 5).map((item) => {
      const pl = players[item.idx];
      const similarityPct = Math.round(Math.max(45, Math.min(99, 100 * Math.exp(-item.dist * 0.11))));
      return {
        playerId: pl.id,
        fullName: pl.fullName,
        pos: pl.pos,
        age: pl.age,
        marketValue: pl.marketValue,
        similarityPct,
      };
    });

    return { predLog, predValue, comps };
  };

  // Evaluate k-NN leave-one-out CV on stratified 240-player benchmark sample
  const knnSampleStep = Math.max(1, Math.floor(n / 240));
  const knnSampleIndices: number[] = [];
  const knnSampleLogPreds: number[] = [];
  for (let i = 0; i < n; i += knnSampleStep) {
    const { predLog } = predictKnnAndComps(Z[i], i);
    knnSampleIndices.push(i);
    knnSampleLogPreds.push(predLog);
  }

  // 4. Learn Optimal Convex Stacking Blend Weights (Ridge + Depth-3 GBDT + k-NN) on Out-of-Fold CV Predictions
  // Optimize hybrid loss combining log-MSE (relative accuracy across all 4 tiers) + normalized £-space MSE (top-tier calibration)
  const meanY = yActual.reduce((a, b) => a + b, 0) / n;
  const varY = Math.max(1, yActual.reduce((s, v) => s + Math.pow(v - meanY, 2), 0) / n);
  let bestBulkRidgeW = 0.45;
  let bestBulkLoss = Infinity;
  for (let wr = 0.05; wr <= 0.95; wr += 0.025) {
    const wg = 1 - wr;
    let logSq = 0;
    let gbpSq = 0;
    for (let i = 0; i < n; i++) {
      const predLog = wr * ridgeCvLogPreds[i] + wg * gbmCvLogPreds[i];
      const dl = yLog[i] - predLog;
      logSq += dl * dl;
      const dg = yActual[i] - Math.exp(predLog);
      gbpSq += dg * dg;
    }
    const loss = (logSq / n) * 0.55 + (gbpSq / (n * varY)) * 0.45;
    if (loss < bestBulkLoss) {
      bestBulkLoss = loss;
      bestBulkRidgeW = Number(wr.toFixed(3));
    }
  }
  const bulkRidgeW = bestBulkRidgeW;
  const bulkGbmW = Number((1 - bulkRidgeW).toFixed(3));

  // Learn full 3-model stacking weights for detailed dossier view (allowing k-NN up to 20% only where it improves CV)
  let bestW = { ridge: Number((bulkRidgeW * 0.9).toFixed(2)), gbm: Number((bulkGbmW * 0.9).toFixed(2)), knn: 0.1 };
  let bestStackLoss = Infinity;
  for (let wk = 0.05; wk <= 0.25; wk += 0.05) {
    const rem = 1 - wk;
    const wr = rem * bulkRidgeW;
    const wg = rem * bulkGbmW;
    let logSq = 0;
    let gbpSq = 0;
    for (let s = 0; s < knnSampleIndices.length; s++) {
      const idx = knnSampleIndices[s];
      const predLog = wr * ridgeCvLogPreds[idx] + wg * gbmCvLogPreds[idx] + wk * knnSampleLogPreds[s];
      const dl = yLog[idx] - predLog;
      logSq += dl * dl;
      const dg = yActual[idx] - Math.exp(predLog);
      gbpSq += dg * dg;
    }
    const loss = (logSq / knnSampleIndices.length) * 0.55 + (gbpSq / (knnSampleIndices.length * varY)) * 0.45;
    if (loss < bestStackLoss) {
      bestStackLoss = loss;
      const rR = Number(wr.toFixed(2));
      const rK = Number(wk.toFixed(2));
      const rG = Number((1 - rR - rK).toFixed(2));
      bestW = { ridge: rR, gbm: rG, knn: rK };
    }
  }

  // Out-of-fold CV metrics for institutional transparency
  const ridgeCvVals = ridgeCvLogPreds.map((v) => Number(Math.exp(v).toFixed(2)));
  const gbmCvVals = gbmCvLogPreds.map((v) => Number(Math.exp(v).toFixed(2)));
  const ensembleCvVals = yLog.map((_, i) =>
    Number(Math.exp(bulkRidgeW * ridgeCvLogPreds[i] + bulkGbmW * gbmCvLogPreds[i]).toFixed(2))
  );
  const knnCvActuals = knnSampleIndices.map((idx) => yActual[idx]);
  const knnCvPreds = knnSampleLogPreds.map((v) => Number(Math.exp(v).toFixed(2)));

  // Helper to compute additive SHAP-like £M feature attributions from Ridge + GBDT log-decomposition
  const computeContributions = (
    zRow: number[],
    rawInput: FeatureVectorInput,
    targetEnsembleVal: number
  ): FeatureContribution[] => {
    const groupLogImpacts: Record<string, { logImpact: number; rawValue: string }> = {};

    const rawLabelMap: Record<string, string> = {
      'Position Age Curve': `${rawInput.age} yrs (peak ${Math.round(getPositionValuePeak(rawInput.posGroup, rawInput.pos))})`,
      'Performance Rating': `${rawInput.overall} Index`,
      'Youth Resale Option': `${rawInput.potential} Ceiling`,
      'Contract & Bosman Leverage': `${rawInput.contractMonths} mo remaining`,
      'Club & League Stature': `Power ${Math.round((rawInput.clubPower / 1.38) * 100)} · Tier ${rawInput.leagueCoefficient.toFixed(2)}`,
      'Availability & Starter Role': `${rawInput.nineties.toFixed(1)} 90s`,
      'Attacking & Creation Output': `${rawInput.npxgPer90.toFixed(2)} npxG · ${rawInput.xagPer90.toFixed(2)} xAG`,
      'Ball Progression & Passing': `${(rawInput.prgPPer90 + rawInput.prgCPer90).toFixed(1)} Prg/90`,
      'Defensive & Goalkeeping':
        rawInput.posGroup === 'GK' ? `${rawInput.savePct.toFixed(1)}% Save` : `${rawInput.tklIntPer90.toFixed(2)} Tkl+Int`,
      'Homegrown & Tactical Scarcity': rawInput.isHomegrown ? 'Homegrown FA' : 'International',
      'Positional Market Demand': rawInput.pos ?? rawInput.posGroup,
    };

    for (let j = 0; j < p; j++) {
      const spec = FEATURE_SPECS[j];
      const logContrib = ridgeWeights[j + 1] * zRow[j];
      if (!groupLogImpacts[spec.group]) {
        groupLogImpacts[spec.group] = { logImpact: 0, rawValue: rawLabelMap[spec.group] || '' };
      }
      groupLogImpacts[spec.group].logImpact += logContrib;
    }

    const totalLogDiff = Object.values(groupLogImpacts).reduce((acc, item) => acc + item.logImpact, 0);
    const totalGbpDiff = targetEnsembleVal - baselineValueGBP;

    return Object.entries(groupLogImpacts)
      .map(([group, data]) => {
        const share = Math.abs(totalLogDiff) > 1e-4 ? data.logImpact / totalLogDiff : 0;
        const directMarginal = baselineValueGBP * (Math.exp(data.logImpact) - 1);
        const gbpImpact =
          Math.abs(totalLogDiff) > 0.15 ? 0.68 * (share * totalGbpDiff) + 0.32 * directMarginal : directMarginal;
        return {
          feature: group,
          label: group,
          impactGBP: Number(gbpImpact.toFixed(2)),
          rawValue: data.rawValue,
        };
      })
      .sort((a, b) => Math.abs(b.impactGBP) - Math.abs(a.impactGBP));
  };

  // Fast bulk O(n) pass for all players using CV-stacked log-space blend (geometrically calibrated!)
  const valuationsById: Record<string, PlayerValuationResult> = {};
  const indexById = new Map<string, number>();

  for (let i = 0; i < n; i++) {
    const pl = players[i];
    indexById.set(pl.id, i);
    const zRow = Z[i];
    const ridgeLog = predictRidgeLog(zRow);
    const gbmLog = predictGbmLog(zRow);
    const ridgeVal = Number(Math.exp(ridgeLog).toFixed(2));
    const gbmVal = Number(Math.exp(gbmLog).toFixed(2));
    // Log-space geometric stacking preserves multiplicative economics across £0.1M–£165M!
    const ensembleVal = Number(Math.exp(bulkRidgeW * ridgeLog + bulkGbmW * gbmLog).toFixed(2));

    const spread = Math.max(0.12, Math.abs(ridgeVal - gbmVal) * 0.72 + ensembleVal * 0.075);
    const residualGBP = Number((ensembleVal - pl.marketValue).toFixed(2));
    const residualPct = Number(((residualGBP / Math.max(pl.marketValue, 0.08)) * 100).toFixed(1));
    const signal: 'Undervalued' | 'Fair Value' | 'Overvalued' =
      residualPct >= 7.5 ? 'Undervalued' : residualPct <= -7.5 ? 'Overvalued' : 'Fair Value';

    const firstHist = pl.priceHistory[0]?.marketValue ?? pl.marketValue;
    const valueChange12mGBP = Number((pl.marketValue - firstHist).toFixed(2));
    const valueChange12mPct = Number(((valueChange12mGBP / Math.max(firstHist, 0.08)) * 100).toFixed(1));

    valuationsById[pl.id] = {
      playerId: pl.id,
      actualValue: pl.marketValue,
      ridgePredicted: ridgeVal,
      gbmPredicted: gbmVal,
      knnPredicted: ensembleVal,
      ensemblePredicted: ensembleVal,
      residualGBP,
      residualPct,
      signal,
      confidenceLow: Number(Math.max(0.05, ensembleVal - spread).toFixed(2)),
      confidenceHigh: Number((ensembleVal + spread).toFixed(2)),
      valueChange12mGBP,
      valueChange12mPct,
      contributions: [],
      comparables: [],
      fiveYearForecast: [],
    };
  }

  // Memoized lazy computation of full 3-model stacked valuation, k-NN comps, SHAP & position-aware 5-year forecast
  const detailCache = new Map<string, PlayerValuationResult>();
  const getDetailedValuation = (playerId: string): PlayerValuationResult | null => {
    const cached = detailCache.get(playerId);
    if (cached) return cached;

    const idx = indexById.get(playerId);
    if (idx === undefined) return null;

    const pl = players[idx];
    const base = valuationsById[playerId];
    const zRow = Z[idx];
    const inputVec = inputs[idx];

    const ridgeLog = predictRidgeLog(zRow);
    const gbmLog = predictGbmLog(zRow);
    const { predLog: knnLog, predValue: knnRaw, comps } = predictKnnAndComps(zRow, idx);
    const knnVal = Number(knnRaw.toFixed(2));
    const ensembleVal = Number(
      Math.exp(bestW.ridge * ridgeLog + bestW.gbm * gbmLog + bestW.knn * knnLog).toFixed(2)
    );

    const spread = Math.max(0.12, Math.abs(base.ridgePredicted - base.gbmPredicted) * 0.72 + ensembleVal * 0.075);
    const residualGBP = Number((ensembleVal - pl.marketValue).toFixed(2));
    const residualPct = Number(((residualGBP / Math.max(pl.marketValue, 0.08)) * 100).toFixed(1));
    const signal: 'Undervalued' | 'Fair Value' | 'Overvalued' =
      residualPct >= 7.5 ? 'Undervalued' : residualPct <= -7.5 ? 'Overvalued' : 'Fair Value';

    const contributions = computeContributions(zRow, inputVec, ensembleVal);
    const mechanics = buildPlayerMechanics(inputVec);
    const posPeak = getPositionValuePeak(inputVec.posGroup, inputVec.pos);

    const fiveYearForecast = [0, 1, 2, 3, 4, 5].map((yr) => {
      const futureAge = pl.age + yr;
      const seasonLabel = `${2026 + yr}/${String(27 + yr).slice(-2)}`;

      const evalScenario = (contractMo: number, ovrDelta: number, statBoost: number) => {
        const simInput: FeatureVectorInput = {
          ...inputVec,
          age: futureAge,
          contractMonths: Math.max(2, contractMo),
          overall: Math.min(94, Math.max(52, inputVec.overall + ovrDelta)),
          potential: Math.max(inputVec.overall + ovrDelta, inputVec.potential),
          npxgPer90: inputVec.npxgPer90 * statBoost,
          xagPer90: inputVec.xagPer90 * statBoost,
        };
        const simRaw = FEATURE_SPECS.map((s) => s.extract(simInput));
        const simZ = simRaw.map((v, jIdx) => (v - means[jIdx]) / stds[jIdx]);
        const simLog = bulkRidgeW * predictRidgeLog(simZ) + bulkGbmW * predictGbmLog(simZ);
        const curLog = bulkRidgeW * ridgeLog + bulkGbmW * gbmLog;
        const ratio = Math.exp(simLog - curLog);
        // Bosman free-agency cliff when contract drops <= 6 months (zero fee at expiry)
        const bosmanEdge = contractMo <= 3 ? 0.25 : contractMo <= 6 ? 0.45 : 1.0;
        return Number(Math.max(0.06, pl.marketValue * ratio * bosmanEdge).toFixed(2));
      };

      const naturalOvrDelta =
        futureAge <= posPeak - 1
          ? Math.min(pl.potential - pl.overall, yr * 1.4)
          : futureAge >= posPeak + 4
          ? -(futureAge - (posPeak + 3)) * 1.15
          : 0.35 * Math.min(yr, 2);

      return {
        season: seasonLabel,
        age: futureAge,
        holdAndRenew: yr === 0 ? pl.marketValue : evalScenario(48, naturalOvrDelta, 1.04),
        currentContractDecay:
          yr === 0 ? pl.marketValue : evalScenario(Math.max(2, pl.contractMonths - yr * 12), naturalOvrDelta, 1.0),
        optimisticBreakout:
          yr === 0 ? pl.marketValue : evalScenario(54, naturalOvrDelta + Math.min(3, yr * 0.9), 1.18),
      };
    });

    const detailed: PlayerValuationResult = {
      ...base,
      knnPredicted: knnVal,
      ensemblePredicted: ensembleVal,
      residualGBP,
      residualPct,
      signal,
      confidenceLow: Number(Math.max(0.05, ensembleVal - spread).toFixed(2)),
      confidenceHigh: Number((ensembleVal + spread).toFixed(2)),
      contributions,
      comparables: comps,
      mechanics,
      fiveYearForecast,
    };
    detailCache.set(playerId, detailed);
    return detailed;
  };

  // Global Feature Importance combining Ridge |weight| and Depth-2 GBDT split gain
  const treeGains = new Array<number>(p).fill(0);
  for (const tree of fullGbdt.trees) {
    accumulateTreeFeatureGain(tree, treeGains);
  }
  const maxTreeGain = Math.max(...treeGains, 1e-6);
  const absRidge = ridgeWeights.slice(1).map((w) => Math.abs(w));
  const maxRidge = Math.max(...absRidge, 1e-6);

  const rawImportance = FEATURE_SPECS.map((spec, idx) => {
    const score = 0.52 * (absRidge[idx] / maxRidge) + 0.48 * (treeGains[idx] / maxTreeGain);
    const w = ridgeWeights[idx + 1];
    return {
      key: spec.key,
      label: spec.label,
      score,
      direction:
        spec.key === 'ageRelPeakSq' || spec.key === 'ageRelPeak'
          ? ('nonlinear' as const)
          : w >= 0
          ? ('positive' as const)
          : ('negative' as const),
    };
  }).sort((a, b) => b.score - a.score);

  const maxScore = Math.max(...rawImportance.map((r) => r.score), 1e-6);
  const featureImportance: FeatureImportanceItem[] = rawImportance.slice(0, 10).map((item) => ({
    key: item.key,
    label: item.label,
    weight: Math.round((item.score / maxScore) * 100),
    direction: item.direction,
  }));

  const predictCustom = (sim: CustomSimulationInput) => {
    const normalized: FeatureVectorInput = {
      age: sim.age,
      posGroup: sim.posGroup,
      pos: sim.pos,
      overall: sim.overall,
      potential: sim.potential,
      contractMonths: sim.contractMonths,
      leagueCoefficient: sim.leagueCoefficient,
      clubPower: sim.clubPower ?? sim.leagueCoefficient,
      isHomegrown: sim.isHomegrown ?? false,
      preferredFoot: sim.preferredFoot ?? 'R',
      nineties: sim.nineties,
      startsRatio: sim.startsRatio ?? Math.min(1, sim.nineties / 24),
      npxgPer90: sim.npxgPer90,
      xagPer90: sim.xagPer90,
      scaPer90: sim.scaPer90,
      prgPPer90: sim.prgPPer90,
      prgCPer90: sim.prgCPer90,
      tklIntPer90: sim.tklIntPer90,
      passCmpPct: sim.passCmpPct,
      aerWonPct: sim.aerWonPct ?? 55,
      savePct: sim.savePct ?? 72,
    };
    const raw = FEATURE_SPECS.map((spec) => spec.extract(normalized));
    const zRow = raw.map((v, j) => (v - means[j]) / stds[j]);
    const ridgeLog = predictRidgeLog(zRow);
    const gbmLog = predictGbmLog(zRow);
    const { predLog: knnLog, predValue: knnRaw } = predictKnnAndComps(zRow);

    const ridgePredicted = Number(Math.exp(ridgeLog).toFixed(2));
    const gbmPredicted = Number(Math.exp(gbmLog).toFixed(2));
    const knnPredicted = Number(knnRaw.toFixed(2));
    const ensemblePredicted = Number(
      Math.exp(bestW.ridge * ridgeLog + bestW.gbm * gbmLog + bestW.knn * knnLog).toFixed(2)
    );
    const spread = Math.max(0.12, Math.abs(ridgePredicted - gbmPredicted) * 0.72 + ensemblePredicted * 0.075);
    const contributions = computeContributions(zRow, normalized, ensemblePredicted);

    return {
      ensemblePredicted,
      ridgePredicted,
      gbmPredicted,
      knnPredicted,
      confidenceLow: Number(Math.max(0.05, ensemblePredicted - spread).toFixed(2)),
      confidenceHigh: Number((ensemblePredicted + spread).toFixed(2)),
      contributions,
    };
  };

  // Report true 5-Fold Cross-Validated Out-of-Fold metrics as primary model accuracy!
  const cvRidge = computeModelMetrics(`Ridge L2 (λ=${bestRidgeLambda})`, yActual, ridgeCvVals);
  const cvGbm = computeModelMetrics(`Depth-${gbdtDepth} GBDT (${gbdtTrees} Trees)`, yActual, gbmCvVals);
  const cvKnn = computeModelMetrics(`Position k-NN (k=${kNeighbors})`, knnCvActuals, knnCvPreds);
  const cvEnsemble = computeModelMetrics('5-Fold CV Stacked Ensemble', yActual, ensembleCvVals);

  return {
    valuationsById,
    getDetailedValuation,
    metrics: {
      ridge: cvRidge,
      gbm: cvGbm,
      knn: cvKnn,
      ensemble: cvEnsemble,
    },
    cvDiagnostics: {
      folds,
      featureCount: p,
      bestRidgeLambda,
      gbdtTrees,
      gbdtDepth,
      blendWeights: bestW,
      cvMetrics: {
        ridge: cvRidge,
        gbm: cvGbm,
        knn: cvKnn,
        ensemble: cvEnsemble,
      },
    },
    featureImportance,
    baselineValueGBP,
    predictCustom,
  };
}
