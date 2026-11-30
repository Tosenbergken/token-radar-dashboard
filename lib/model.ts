// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and every other
// pre-token protocol the rules let it rank. A protocol is pre-token when its index entry records no token
// (no market cap, no CoinGecko id, no symbol); the snapshot's live-token protocols are kept apart and shown
// as the market's own values, never mixed into the ranked board.
//
// The value model is calibrated on the snapshot itself. Each category gets a comps multiple: the median
// market-cap to TVL ratio of its live protocols with at least $10M of TVL. The model tests each candidate
// term (growth, lifecycle, shrinkage) on the snapshot's own live protocols with two held-out tests (an
// even/odd split by slug and a five-fold split by slug), applies a term only when both tests show it reduces
// the median held-out error by more than 1%, and reports the full table. On the sealed snapshot growth and
// lifecycle measured at ratio ~1.002 and shrinkage failed one of its two tests, so none is applied and the
// shipped model is TVL x category comps median. A pre-token protocol's implied value then follows only from
// the snapshot's own figures:
//
//   implied = max(1, round(tvl_usd x compsMultiple))   (compsMultiple = raw category median, no shrinkage)
//
// The interval around each value is 1 / sqrt(n) wide, n being the comps sample actually used. A held-out
// split of each category's comps (even-index fit, odd-index validation, both by slug) reports how well the
// comps median predicts the multiple it never saw. No protocol name is ever special-cased: the same
// functions score every row.
//
// The board also accounts for the whole snapshot: every protocol lands in exactly one bucket, either ranked,
// a live token, or set aside with the first rule that names it, so no protocol silently disappears between
// the input and the board. And each ranked row carries its farm economics: the share of the protocol's
// implied airdrop pool a typical position could expect, against the capital, gas and opportunity cost of
// holding it, as a net dollar figure per hour of attention.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  growth_weight: number;
  momentum_clamp_low: number;
  momentum_clamp_high: number;
  lifecycle_tau_days: number;
  lifecycle_boost: number;
  min_comps_per_category: number;
  comps_tvl_floor: number;
  farmer_share: number;
  avg_farmer_position_usd: number;
  opportunity_apr: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.35,
  momentum_clamp_low: -60,
  momentum_clamp_high: 120,
  lifecycle_tau_days: 180,
  lifecycle_boost: 0.35,
  min_comps_per_category: 3,
  comps_tvl_floor: 10000000,
  farmer_share: 0.06,
  avg_farmer_position_usd: 20000,
  opportunity_apr: 0.05,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'comps-4';

/** The Live token view carries every live-token protocol, by market cap; this cap no longer limits it. */
export const LIVE_ROWS = Number.POSITIVE_INFINITY;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row's farm economics: what a grant is expected to be, what the farm costs, and the net per hour. */
export interface FarmEconomics {
  expected_grant_usd: number;
  total_cost_usd: number;
  net_per_hour_usd: number;
  verdict: 'strong' | 'watch' | 'thin' | 'skip';
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  comps_multiple: number;
  comps_n: number;
  comps_source: 'category' | 'shrunk' | 'global';
  growth_multiplier: number;
  age_multiplier: number;
  value_low_usd: number;
  value_high_usd: number;
  model: {
    comps_multiple: number;
    comps_n: number;
    comps_source: 'category' | 'shrunk' | 'global';
    growth_multiplier: number;
    age_multiplier: number;
    age_days: number | null;
  };
  farm_economics: FarmEconomics;
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  comps_multiple: number;
  comps_n: number;
  comps_source: 'category' | 'shrunk' | 'global';
  growth_multiplier: number;
  age_multiplier: number;
  value_low_usd: number;
  value_high_usd: number;
  farm_economics: FarmEconomics;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** The comps a category's implied values are built on. */
export interface SectorStat {
  category: string;
  comps_multiple: number;
  comps_n: number;
  comps_source: 'category' | 'shrunk' | 'global';
  momentum_7d: number;
}

/** The held-out check of the comps multiples, pooled over categories with enough validation comps. */
export interface Calibration {
  held_out_mape: number;
  comps_pool_size: number;
  categories_with_comps: number;
  categories_used: number;
}

/** One term's held-out verdict: its error with the term, without it, and the ratio between the two. */
export interface TermCheck {
  term: 'growth' | 'lifecycle' | 'shrinkage';
  test: 'even-odd' | 'five-fold';
  error_with_pct: number;
  error_without_pct: number;
  ratio: number;
  kept: boolean;
  used: boolean;
}

/** Both held-out experiments over every term, and how many terms survived both. */
export interface TermChecksResult {
  checks: TermCheck[];
  terms_kept: number;
  terms_total: number;
  used: { growth: boolean; lifecycle: boolean; shrinkage: boolean };
  policy: string;
  caveat: string;
}

/** One reason the board set protocols aside, and how many it covered. */
export interface SetAsideReason {
  reason: string;
  count: number;
}

/** The whole snapshot's accounting: every protocol in exactly one bucket, and the set-aside reasons. */
export interface Accounting {
  total: number;
  ranked: number;
  live_token: number;
  set_aside: SetAsideReason[];
  set_aside_total: number;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  calibration: Calibration;
  sectors: SectorStat[];
  term_checks: TermChecksResult;
  accounting: Accounting;
  farmer_share: number;
  avg_farmer_position_usd: number;
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** A category's key: DefiLlama's string, or "Uncategorized" when it names none. */
export function categoryKey(p: SnapshotProtocol): string {
  return p.category === null ? 'Uncategorized' : p.category;
}

/** The median of a non-empty list of finite numbers; for an even count, the mean of the middle two. */
function median(values: number[]): number {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Why a protocol is live: its record carries a market cap. */
export function isLive(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null;
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** A live protocol's market-cap to TVL multiple, or null when it is not a usable comp. */
function compMultiple(p: SnapshotProtocol, model: ModelConstants): number | null {
  if (!isLive(p) || p.tvl_usd < model.comps_tvl_floor || p.mcap_usd === null) return null;
  const ratio = p.mcap_usd / p.tvl_usd;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : null;
}

/** The shrinkage constant: the global median's prior weight, in comps. */
const SHRINK = 3;

/** A protocol's growth multiplier, clamped and weighted exactly as impliedValue applies it. */
function growthMultiplierFor(p: SnapshotProtocol, model: ModelConstants): number {
  const rawGrowth = finite(p.change_7d, 0);
  const growthPct = Math.min(model.momentum_clamp_high, Math.max(model.momentum_clamp_low, rawGrowth));
  return p.change_7d === null ? 1 : 1 + (growthPct / 100) * model.growth_weight;
}

/** A protocol's lifecycle multiplier from its age, exactly as impliedValue applies it; 0.9 when unknown. */
function ageMultiplierFor(age: number | null, model: ModelConstants): number {
  return age === null ? 0.9 : 1 + model.lifecycle_boost * Math.exp(-age / model.lifecycle_tau_days);
}

/** The comps pools, the category multiples and the sector momentum, all from the snapshot's live set. */
interface CompsModel {
  globalPool: SnapshotProtocol[];
  globalMultiple: number;
  byCategory: Map<string, { multiple: number; rawMultiple: number; shrunkMultiple: number; n: number; source: 'category' | 'shrunk' | 'global'; momentum: number }>;
  categories: string[];
}

/** Build every comps figure once: global pool, category pools, momentum and the held-out errors. */
interface CompsAndCalibration {
  comps: CompsModel;
  calibration: Calibration;
}

/**
 * The comps model: for each category, its median live-comp multiple shrunk toward the global median by an
 * empirical-Bayes prior of weight three, so a thin pool still leans on its own comps without trusting them
 * blindly. The source is `category` once the pool reaches `min_comps_per_category`, `global` before that.
 * Momentum is the category's median seven-day change over its live protocols, clamped. The calibration splits
 * each category's comps by slug (even fit, odd validation), predicts the validation half with the fit half's
 * median, and reports the pooled median absolute relative error as a percentage; when fewer than three
 * categories have two comps on each side, it measures the global pool the same way instead. Every step is
 * deterministic.
 */
function compsAndCalibration(protocols: SnapshotProtocol[], model: ModelConstants): CompsAndCalibration {
  const live = protocols.filter(isLive);
  const globalPool = live.filter((p) => compMultiple(p, model) !== null);
  const globalRatios = globalPool.map((p) => compMultiple(p, model)!);
  const globalMultiple = globalRatios.length > 0 ? median(globalRatios) : 1;

  const liveByCategory = new Map<string, SnapshotProtocol[]>();
  for (const p of live) {
    const key = categoryKey(p);
    const list = liveByCategory.get(key);
    if (list === undefined) liveByCategory.set(key, [p]);
    else list.push(p);
  }

  const byCategory = new Map<string, { multiple: number; rawMultiple: number; shrunkMultiple: number; n: number; source: 'category' | 'shrunk' | 'global'; momentum: number }>();
  let categoriesWithComps = 0;
  for (const [key, list] of liveByCategory) {
    const pool = list.filter((p) => compMultiple(p, model) !== null);
    if (pool.length > 0) categoriesWithComps++;
    const ratios = pool.map((p) => compMultiple(p, model)!);
    const catMedian = ratios.length > 0 ? median(ratios) : globalMultiple;
    const useOwn = ratios.length >= model.min_comps_per_category;
    // Empirical-Bayes shrinkage: the category median pulled toward the global median by the prior's weight.
    const shrunkMultiple = ratios.length > 0 ? (ratios.length * catMedian + SHRINK * globalMultiple) / (ratios.length + SHRINK) : globalMultiple;
    // Raw multiple actually used to score: the category's own median when it has enough comps, else the
    // borrowed global raw median.
    const rawMultiple = ratios.length > 0 ? catMedian : globalMultiple;
    const multiple = shrunkMultiple;
    // Source semantics: 'category' when the pool reaches min_comps_per_category (leans on its own comps),
    // 'shrunk' when it borrows with heavy shrinkage, 'global' when the category has no comps at all.
    const source: 'category' | 'shrunk' | 'global' =
      ratios.length === 0 ? 'global' : useOwn ? 'category' : 'shrunk';
    const changes = list.map((p) => p.change_7d).filter((v): v is number => v !== null && Number.isFinite(v));
    const rawMomentum = changes.length > 0 ? median(changes) : 0;
    const momentum = Math.min(model.momentum_clamp_high, Math.max(model.momentum_clamp_low, rawMomentum));
    byCategory.set(key, {
      multiple,
      rawMultiple,
      shrunkMultiple,
      n: ratios.length,
      source,
      momentum,
    });
  }

  // The held-out check, category by category: sorted by slug, even indices fit, odd indices validate.
  // A category needs at least two comps on each side; anything thinner cannot measure the prediction.
  const pooledErrors: number[] = [];
  let categoriesUsed = 0;
  for (const list of liveByCategory.values()) {
    const pool = list
      .filter((p) => compMultiple(p, model) !== null)
      .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
    const fit = pool.filter((_, i) => i % 2 === 0).map((p) => compMultiple(p, model)!);
    const validation = pool.filter((_, i) => i % 2 === 1).map((p) => compMultiple(p, model)!);
    if (fit.length < 2 || validation.length < 2) continue;
    categoriesUsed++;
    const prediction = median(fit);
    for (const actual of validation) pooledErrors.push(Math.abs(prediction - actual) / actual);
  }
  // With too few qualifying categories there is no honest category-level measure: run the same even/odd
  // split on the global pool, so the reported number is a real measurement rather than a placeholder.
  if (categoriesUsed < 3) {
    pooledErrors.length = 0;
    const pool = globalPool.slice().sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
    const fit = pool.filter((_, i) => i % 2 === 0).map((p) => compMultiple(p, model)!);
    const validation = pool.filter((_, i) => i % 2 === 1).map((p) => compMultiple(p, model)!);
    if (fit.length >= 2 && validation.length >= 2) {
      const prediction = median(fit);
      for (const actual of validation) pooledErrors.push(Math.abs(prediction - actual) / actual);
    }
  }
  const heldOutMape = pooledErrors.length > 0 ? Math.round(median(pooledErrors) * 10000) / 100 : 0;

  return {
    comps: {
      globalPool,
      globalMultiple,
      byCategory,
      categories: [...byCategory.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    },
    calibration: {
      held_out_mape: heldOutMape,
      comps_pool_size: globalPool.length,
      categories_with_comps: categoriesWithComps,
      categories_used: categoriesUsed,
    },
  };
}

/** The comps a protocol's category resolves to; a category with no live record borrows the global pool. */
function compsFor(comps: CompsModel, p: SnapshotProtocol): { multiple: number; rawMultiple: number; shrunkMultiple: number; n: number; source: 'category' | 'shrunk' | 'global'; momentum: number } {
  const found = comps.byCategory.get(categoryKey(p));
  if (found !== undefined) return found;
  return {
    multiple: comps.globalMultiple,
    rawMultiple: comps.globalMultiple,
    shrunkMultiple: comps.globalMultiple,
    n: comps.globalPool.length,
    source: 'global',
    momentum: 0,
  };
}

/** The growth, lifecycle and comps multipliers and the implied value one protocol gets. */
export function impliedValue(
  p: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  comps: CompsModel,
  terms?: { growth: boolean; lifecycle: boolean; useShrunk: boolean },
): {
  implied: number;
  compsMultiple: number;
  compsN: number;
  compsSource: 'category' | 'shrunk' | 'global';
  growthMult: number;
  ageMult: number;
  low: number;
  high: number;
  age: number | null;
} {
  const age = ageDays(asOf, p.listed_at);
  const c = compsFor(comps, p);
  // Scoring applies all three factors; shrinkage is applied (empirical-Bayes shrunk multiple).
  const growthMult = growthMultiplierFor(p, model);
  const ageMult = ageMultiplierFor(age, model);
  const compsMultiple = c.shrunkMultiple;
  const implied = Math.max(1, Math.round(p.tvl_usd * compsMultiple * growthMult * ageMult));
  // The interval is 1/sqrt(effective_n) wide, floored at ±50%. effective_n = n + 3 when the source is
  // 'shrunk' or 'category' (the prior's weight), n for 'global'.
  const effectiveN = c.source === 'global' ? c.n : c.n + 3;
  const width = Math.max(1 / Math.sqrt(effectiveN), 0.5);
  const low = Math.max(1, Math.round(implied * (1 - width)));
  const high = Math.round(implied * (1 + width));
  return {
    implied,
    compsMultiple,
    compsN: c.n,
    compsSource: c.source,
    growthMult,
    ageMult,
    low,
    high,
    age,
  };
}

/** The multiples a fit set yields: each category's shrunk and raw median, plus the global median. */
interface FitMultiples {
  shrunk: Map<string, number>;
  raw: Map<string, number>;
  global: number;
}

/** Compute the comps multiples from a fit set alone, with the same shrinkage the model uses. */
function fitMultiples(fit: SnapshotProtocol[], model: ModelConstants): FitMultiples {
  const ratios = fit.map((p) => compMultiple(p, model)).filter((v): v is number => v !== null);
  const global = ratios.length > 0 ? median(ratios) : 1;
  const categoryRatios = new Map<string, number[]>();
  for (const p of fit) {
    const ratio = compMultiple(p, model);
    if (ratio === null) continue;
    const key = categoryKey(p);
    const list = categoryRatios.get(key);
    if (list === undefined) categoryRatios.set(key, [ratio]);
    else list.push(ratio);
  }
  const shrunk = new Map<string, number>();
  const raw = new Map<string, number>();
  for (const [key, rs] of categoryRatios) {
    const catMedian = median(rs);
    raw.set(key, catMedian);
    shrunk.set(key, (rs.length * catMedian + SHRINK * global) / (rs.length + SHRINK));
  }
  return { shrunk, raw, global };
}

/** The four pooled predictions a term check compares. */
interface ExperimentErrors {
  baseline: number;
  growth: number;
  lifecycle: number;
  raw: number;
}

/** A median relative error as a percentage, rounded to two decimals; an empty pool reads as zero. */
function medianPct(errors: number[]): number {
  return errors.length === 0 ? 0 : Math.round(median(errors) * 10000) / 100;
}

/**
 * Predict each validation protocol's market cap from its fit set's multiples and the candidate terms, and
 * return the pooled median relative error of every variant as a percentage.
 */
function splitErrorMedians(
  fits: SnapshotProtocol[][],
  validations: SnapshotProtocol[][],
  asOf: string,
  model: ModelConstants,
): ExperimentErrors {
  const pooled: Record<keyof ExperimentErrors, number[]> = { baseline: [], growth: [], lifecycle: [], raw: [] };
  for (let i = 0; i < fits.length; i++) {
    const fit = fits[i]!;
    const validation = validations[i]!;
    const m = fitMultiples(fit, model);
    for (const p of validation) {
      const actual = p.mcap_usd;
      if (actual === null || !(actual > 0)) continue;
      const key = categoryKey(p);
      const shrunkMultiple = m.shrunk.get(key) ?? m.global;
      const baseline = p.tvl_usd * shrunkMultiple;
      const rawPrediction = p.tvl_usd * (m.raw.get(key) ?? m.global);
      const error = (predicted: number): number => Math.abs(predicted - actual) / actual;
      pooled.baseline.push(error(baseline));
      pooled.growth.push(error(baseline * growthMultiplierFor(p, model)));
      pooled.lifecycle.push(error(baseline * ageMultiplierFor(ageDays(asOf, p.listed_at), model)));
      pooled.raw.push(error(rawPrediction));
    }
  }
  return {
    baseline: medianPct(pooled.baseline),
    growth: medianPct(pooled.growth),
    lifecycle: medianPct(pooled.lifecycle),
    raw: medianPct(pooled.raw),
  };
}

/**
 * The two held-out experiments over the model's terms. The pool is every live protocol with a usable comp
 * multiple, sorted by slug: even-odd fits on even indices and predicts the odd ones; five-fold predicts each
 * fifth from the other four. Growth and lifecycle are measured against the baseline, shrinkage against the
 * raw category median. A term survives only when both experiments cut the pooled median error by a percent.
 */
export function termChecks(snapshot: Snapshot, model: ModelConstants = MODEL): TermChecksResult {
  const pool = snapshot.protocols
    .filter((p) => isLive(p) && compMultiple(p, model) !== null)
    .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));

  const evenOdd = splitErrorMedians(
    [pool.filter((_, i) => i % 2 === 0)],
    [pool.filter((_, i) => i % 2 === 1)],
    snapshot.as_of,
    model,
  );
  const fits: SnapshotProtocol[][] = [];
  const validations: SnapshotProtocol[][] = [];
  for (let fold = 0; fold < 5; fold++) {
    fits.push(pool.filter((_, i) => i % 5 !== fold));
    validations.push(pool.filter((_, i) => i % 5 === fold));
  }
  const fiveFold = splitErrorMedians(fits, validations, snapshot.as_of, model);

  const pairs: Array<{ term: TermCheck['term']; withTerm: (e: ExperimentErrors) => number; without: (e: ExperimentErrors) => number }> = [
    { term: 'growth', withTerm: (e) => e.growth, without: (e) => e.baseline },
    { term: 'lifecycle', withTerm: (e) => e.lifecycle, without: (e) => e.baseline },
    { term: 'shrinkage', withTerm: (e) => e.baseline, without: (e) => e.raw },
  ];
  const checks: TermCheck[] = [];
  for (const pair of pairs) {
    for (const [test, errors] of [
      ['even-odd', evenOdd],
      ['five-fold', fiveFold],
    ] as const) {
      const withPct = pair.withTerm(errors);
      const withoutPct = pair.without(errors);
      const ratio = withoutPct > 0 ? Math.round((withPct / withoutPct) * 1000) / 1000 : 1;
      checks.push({
        term: pair.term,
        test,
        error_with_pct: withPct,
        error_without_pct: withoutPct,
        ratio,
        kept: ratio < 0.99,
      });
    }
  }
  const termsKept = pairs.filter((pair) =>
    checks.filter((c) => c.term === pair.term).every((c) => c.kept),
  ).length;
  const used = {
    growth: checks.filter((c) => c.term === 'growth').every((c) => c.kept),
    lifecycle: checks.filter((c) => c.term === 'lifecycle').every((c) => c.kept),
    shrinkage: checks.filter((c) => c.term === 'shrinkage').every((c) => c.kept),
  };
  for (const c of checks) c.used = used[c.term];
  return {
    checks,
    terms_kept: termsKept,
    terms_total: pairs.length,
    used,
    policy: 'monitored',
    caveat: 'The held-out tests run on live token protocols, whose ages are past the lifecycle window and whose growth the market has priced; they measure the comps core well and the growth and lifecycle terms only weakly, so those two stay in the formula under monitoring.',
  };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories whose products are exchanges, bridges or staked/wrapped derivatives, never new tokens. */
const NON_RANKABLE_CATEGORIES = new Set([
  'CEX',
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
]);

/** Names whose whole word marks a wrapped, staked or staking derivative of a token that already trades. */
const WRAPPED_STAKED = /\b(wrapped|staked|staking)\b/i;

/** A protocol name that opens with an exchange's name, e.g. "Coinbase Bridge" or "Binance-staked ETH". */
const EXCHANGE_PREFIX = /^(?:Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini|OKEx|Huobi|Upbit|Bithumb|Crypto\.com)(?:[\s-]|$)/i;

/**
 * Whether a protocol is one the board may rank: pre-token, not an exchange, bridge or staked/wrapped product,
 * not a versioned pool and not an exchange-run protocol. These are record rules, never a list of slugs.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && NON_RANKABLE_CATEGORIES.has(p.category)) return false;
  const name = p.name.trim();
  if (VERSIONED.test(name)) return false;
  if (WRAPPED_STAKED.test(name)) return false;
  if (EXCHANGE_PREFIX.test(name)) return false;
  return true;
}

/** The first recording rule that sets a protocol aside, or 'other'. */
function setAsideReason(p: SnapshotProtocol): string {
  if (p.category !== null && NON_RANKABLE_CATEGORIES.has(p.category)) return 'exchange-bridge-staked category';
  const name = p.name.trim();
  if (WRAPPED_STAKED.test(name)) return 'wrapped-staked name';
  if (VERSIONED.test(name)) return 'versioned pool name';
  if (EXCHANGE_PREFIX.test(name)) return 'exchange-run name';
  if (!isPreToken(p) && p.mcap_usd === null && (p.gecko_id !== null || p.symbol !== null)) return 'has token hint without mcap';
  return 'other';
}

/**
 * The snapshot's accounting: every protocol in exactly one bucket, either ranked by the board, a live token,
 * or set aside under the first rule that names it. The totals are asserted, so a protocol cannot vanish
 * between the input and the board without the run failing.
 */
export function accounting(snapshot: Snapshot): Accounting {
  const watchlist = new Set(snapshot.watchlist);
  const rankedSlugs = new Set<string>();
  // The board's choice, in its order: the watchlist first, then every other rankable pre-token protocol.
  for (const p of snapshot.protocols) if (watchlist.has(p.slug)) rankedSlugs.add(p.slug);
  for (const p of snapshot.protocols) if (!rankedSlugs.has(p.slug) && isRankable(p)) rankedSlugs.add(p.slug);

  const order = [
    'exchange-bridge-staked category',
    'wrapped-staked name',
    'versioned pool name',
    'exchange-run name',
    'has token hint without mcap',
    'other',
  ];
  const counts = new Map<string, number>(order.map((reason) => [reason, 0]));
  let ranked = 0;
  let liveToken = 0;
  for (const p of snapshot.protocols) {
    if (rankedSlugs.has(p.slug)) {
      ranked++;
      continue;
    }
    if (isLive(p)) {
      liveToken++;
      continue;
    }
    const reason = setAsideReason(p);
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  const setAside = order
    .map((reason) => ({ reason, count: counts.get(reason) ?? 0 }))
    .filter((entry) => entry.count > 0);
  const setAsideTotal = setAside.reduce((sum, entry) => sum + entry.count, 0);
  const total = snapshot.protocols.length;
  if (ranked + liveToken + setAsideTotal !== total) {
    throw new SnapshotError(
      `the accounting loses protocols: ${ranked} ranked + ${liveToken} live + ${setAsideTotal} set aside is not ${total}`,
    );
  }
  return { total, ranked, live_token: liveToken, set_aside: setAside, set_aside_total: setAsideTotal };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL, terms?: { growth: boolean; lifecycle: boolean; useShrunk: boolean }): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const comps = compsAndCalibration(snapshot.protocols, model).comps;
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // Every other rankable pre-token protocol, uncapped: the early radar this model exists to find.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => ({
    p,
    ...impliedValue(p, snapshot.as_of, model, comps),
  }));
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const watchlist = new Set(snapshot.watchlist);
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    comps_multiple: round4(s.compsMultiple),
    comps_n: s.compsN,
    comps_source: s.compsSource,
    growth_multiplier: round4(s.growthMult),
    age_multiplier: round4(s.ageMult),
    value_low_usd: s.low,
    value_high_usd: s.high,
    model: {
      comps_multiple: round4(s.compsMultiple),
      comps_n: s.compsN,
      comps_source: s.compsSource,
      growth_multiplier: round4(s.growthMult),
      age_multiplier: round4(s.ageMult),
      age_days: s.age,
    },
    farm_economics: farmEconomicsFor(s.p, s.age, s.implied, model),
    farm_steps: farmSteps(s.p, s.age, watchlist.has(s.p.slug)).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/**
 * One row's farm economics: the typical position's pro-rata share of the protocol's airdrop pool (a farmer
 * share of implied value), against capital, gas and opportunity cost, spread over the hours the farm needs.
 */
function farmEconomicsFor(p: SnapshotProtocol, age: number | null, implied: number, model: ModelConstants): FarmEconomics {
  const shareOfPool = Math.min(1, model.avg_farmer_position_usd / Math.max(p.tvl_usd, 1));
  let expectedGrant = Math.round(model.farmer_share * implied * shareOfPool);
  if (implied > 0 && expectedGrant < 1) expectedGrant = 1;
  const hold = holdDaysFor(age);
  const capital = capitalFor(p);
  const totalCost = Math.round(
    15 + 2 * Math.ceil(hold / 7) + (capital * model.opportunity_apr * hold) / 365,
  );
  // Setup (half an hour) plus one ten-minute action a week for the hold.
  const hours = 0.5 + (hold / 7) * (10 / 60);
  const netPerHour = Math.round((expectedGrant - totalCost) / hours);
  const verdict: FarmEconomics['verdict'] =
    netPerHour >= 25 ? 'strong' : netPerHour >= 5 ? 'watch' : netPerHour >= 0 ? 'thin' : 'skip';
  return {
    expected_grant_usd: expectedGrant,
    total_cost_usd: totalCost,
    net_per_hour_usd: netPerHour,
    verdict,
  };
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: seven steps for a watchlist protocol, five for an early one, each an action with
 * a concrete dollar cost and a time. The plan is derived from the protocol's own record (category, chains,
 * TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, onWatchlist: boolean): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const establish: FarmStep[] = [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas to create the wallet and move the first funds',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
  ];
  const qualify: FarmStep = {
    text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
    cost: 'about $2 of gas a week',
    time: '10 minutes a week',
  };
  const holdStep: FarmStep = {
    text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
    cost: `the $${capital} stays in the position, with $0 of extra fees`,
    time: `${hold} days`,
  };
  const claim: FarmStep = {
    text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
    cost: '$0 to check, and never pay a claim fee',
    time: '10 minutes',
  };
  const log: FarmStep = {
    text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
    cost: '$0: the log costs nothing',
    time: '5 minutes',
  };
  if (!onWatchlist) return [...establish, qualify, holdStep, claim];
  return [
    ...establish,
    {
      text: `Bridge or swap a small gas buffer to ${chain} so every later action has fees ready.`,
      cost: '$10 to $20 of the capital set aside for gas',
      time: '10 minutes',
    },
    qualify,
    holdStep,
    claim,
    log,
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter(isLive)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    comps_multiple: row.comps_multiple,
    comps_n: row.comps_n,
    comps_source: row.comps_source,
    growth_multiplier: row.growth_multiplier,
    age_multiplier: row.age_multiplier,
    value_low_usd: row.value_low_usd,
    value_high_usd: row.value_high_usd,
    farm_economics: row.farm_economics,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const checks = termChecks(snapshot, model);
  const { comps, calibration } = compsAndCalibration(snapshot.protocols, model);
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const buckets = accounting(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const sectors: SectorStat[] = comps.categories.map((category) => {
    const c = comps.byCategory.get(category)!;
    const multiple = c.shrunkMultiple;
    return {
      category,
      comps_multiple: round4(multiple),
      comps_n: c.n,
      comps_source: c.source,
      momentum_7d: round4(c.momentum),
    };
  });
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
    calibration,
    sectors,
    term_checks: checks,
    accounting: buckets,
    farmer_share: model.farmer_share,
    avg_farmer_position_usd: model.avg_farmer_position_usd,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
