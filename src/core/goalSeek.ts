// Goal seek as a pure search: the x that makes f(x) equal a target, where f is a recalculation of
// the workbook and may be no number at some x. Secant steps from the start; a bracket, once two
// points straddle the target, narrowed by regula falsi with the Illinois correction, which cannot
// diverge; and, with no bracket yet, steps out from the start on both sides, doubling each time.

/** A calculated point: the changing cell's value, the goal cell's value, and how far that is from the target. */
export interface SeekPoint {
  x: number;
  y: number;
  gap: number;
}

export interface SeekLimits {
  /** Calculations of f at most. */
  evaluations: number;
  /** Milliseconds at most, by `now`. */
  timeMs: number;
  /** A point is a hit when |gap| is at most this times max(1, |target|). */
  tolerance: number;
}

export type SeekStop = "limit" | "time" | "no bracket" | "jump" | "not a number" | "flat" | "not finite";

export type SeekResult =
  | { kind: "found"; point: SeekPoint; evaluations: number }
  | { kind: "not found"; closest: SeekPoint | null; evaluations: number; stop: SeekStop; reach: number };

/** Secant steps tried before looking for a bracket. */
const SECANT_STEPS = 20;
/** Doublings of the step outward from the start; 2^60 times the first step reaches past any sheet value. */
const WIDENINGS = 60;
/** The first step is this share of the start, or 1 from 0. */
const FIRST_STEP_SHARE = 0.01;
/** After this many calculations with every value the same, f is taken not to depend on x. */
const FLAT_AFTER = 40;
/** Ends of a bracket that no number lies between, whose values differ by at most this share of the
 *  target, are one steep but continuous crossing: the numbers cannot get closer, and the nearer end
 *  is the answer. Ends further apart in value are a jump. */
const CONTINUOUS_CROSSING = 1e-6;
/** A bracket narrower than this, relative to its ends, has no number left between them. */
const NARROWEST_BRACKET = 1e-15;

interface Search {
  f: (x: number) => number | null;
  target: number;
  limits: SeekLimits;
  now: () => number;
  startedAt: number;
  evaluations: number;
  best: SeekPoint | null;
  below: SeekPoint | null;
  above: SeekPoint | null;
  hit: SeekPoint | null;
  stop: SeekStop | null;
  reach: number;
  /** The first value f gave, and whether any later one differed. */
  firstY: number | null;
  varied: boolean;
}

const closer = (a: SeekPoint | null, b: SeekPoint): SeekPoint => (a === null || Math.abs(b.gap) < Math.abs(a.gap) ? b : a);

/** Records a point: the closest so far, a side of the target, or the hit. */
function record(search: Search, point: SeekPoint): void {
  search.best = closer(search.best, point);
  if (search.firstY === null) search.firstY = point.y;
  else if (point.y !== search.firstY) search.varied = true;
  if (Math.abs(point.gap) <= search.limits.tolerance * Math.max(1, Math.abs(search.target))) {
    search.hit = point;
    return;
  }
  if (point.gap < 0) search.below = point;
  else search.above = point;
}

/** f at x as a point, or null when the search has stopped, has run out, or f is no number there. */
function evaluate(search: Search, x: number): SeekPoint | null {
  if (search.hit !== null || search.stop !== null || !Number.isFinite(x)) return null;
  if (search.evaluations >= search.limits.evaluations) search.stop = "limit";
  else if (search.now() - search.startedAt > search.limits.timeMs) search.stop = "time";
  if (search.stop !== null) return null;
  search.evaluations += 1;
  const y = search.f(x);
  if (y === null || !Number.isFinite(y)) return null;
  const point = { x, y, gap: y - search.target };
  record(search, point);
  return point;
}

const hasBracket = (search: Search): boolean => search.below !== null && search.above !== null;
const isDone = (search: Search): boolean => search.hit !== null || search.stop !== null || hasBracket(search);

/** Secant steps from two points, until a hit, a bracket, a flat or failed step, or SECANT_STEPS. */
function secant(search: Search, previous: SeekPoint, current: SeekPoint, steps: number): void {
  if (steps === 0 || isDone(search) || current.gap === previous.gap) return;
  const next = evaluate(search, current.x - (current.gap * (current.x - previous.x)) / (current.gap - previous.gap));
  if (next !== null) secant(search, current, next, steps - 1);
}

/** Points on both sides of the start, `step * scale` out and `step / scale` out, until a bracket
 *  forms or WIDENINGS doublings of the scale run out: a root far off and one close in are both reached. */
function widen(search: Search, start: number, step: number, scale: number, doublings: number): void {
  if (isDone(search)) return;
  if (doublings === 0 || (!search.varied && search.evaluations >= FLAT_AFTER)) {
    search.stop = doublings === 0 ? "no bracket" : "flat";
    return;
  }
  search.reach = step * scale;
  [step * scale, -step * scale, step / scale, -step / scale].some((offset) => {
    evaluate(search, start + offset);
    return isDone(search);
  });
  widen(search, start, step, scale * 2, doublings - 1);
}

/** The Illinois point between the bracket's ends: regula falsi, with a stuck end's gap halved. */
function illinois(low: SeekPoint, high: SeekPoint): number {
  const x = (low.x * high.gap - high.x * low.gap) / (high.gap - low.gap);
  return Number.isFinite(x) && x > Math.min(low.x, high.x) && x < Math.max(low.x, high.x) ? x : (low.x + high.x) / 2;
}

/** A bracket with no number left between its ends: the nearer end when the crossing is continuous, a jump otherwise. */
function collapse(search: Search, low: SeekPoint, high: SeekPoint): void {
  const actual = (end: SeekPoint): SeekPoint => ({ ...end, gap: end.y - search.target });
  if (Math.abs(high.y - low.y) <= CONTINUOUS_CROSSING * Math.max(1, Math.abs(search.target))) search.hit = closer(actual(low), actual(high));
  else search.stop = "jump";
}

/** Narrows a bracket until a hit, a jump (no room left between the ends, or no number between
 *  them), or a limit. `replaced` is the end the last step replaced: an end kept twice running has
 *  its gap halved, the Illinois correction. */
function narrow(search: Search, low: SeekPoint, high: SeekPoint, replaced: "low" | "high" | null): void {
  if (search.hit !== null || search.stop !== null) return;
  if (Math.abs(high.x - low.x) <= NARROWEST_BRACKET * Math.max(1, Math.abs(low.x), Math.abs(high.x))) {
    collapse(search, low, high);
    return;
  }
  const point = evaluate(search, illinois(low, high));
  if (point === null) {
    if (search.stop === null && search.hit === null) search.stop = "jump";
    return;
  }
  const halved = (end: SeekPoint): SeekPoint => ({ ...end, gap: end.gap / 2 });
  if (point.gap * low.gap > 0) narrow(search, point, replaced === "low" ? halved(high) : high, "low");
  else narrow(search, replaced === "high" ? halved(low) : low, point, "high");
}

/** A search not yet begun. */
const newSearch = (f: (x: number) => number | null, target: number, limits: SeekLimits, now: () => number): Search => ({
  f,
  target,
  limits,
  now,
  startedAt: now(),
  evaluations: 0,
  best: null,
  below: null,
  above: null,
  hit: null,
  stop: null,
  reach: 0,
  firstY: null,
  varied: false,
});

/** What a finished search found, or the closest point and why it stopped. */
function resultOf(search: Search): SeekResult {
  if (search.hit !== null) return { kind: "found", point: search.hit, evaluations: search.evaluations };
  // A limit that cut the search short is the reason, even when nothing was a number before it.
  const cutShort = search.stop === "limit" || search.stop === "time";
  const stop = search.best === null && !cutShort ? "not a number" : (search.stop ?? "no bracket");
  return { kind: "not found", closest: search.best, evaluations: search.evaluations, stop, reach: search.reach };
}

/** The x near `start` that makes f(x) equal `target`, or the closest point and why the search stopped.
 *  A target or start that is no finite number is refused before anything is calculated. */
export function seek(f: (x: number) => number | null, target: number, start: number, limits: SeekLimits, now: () => number): SeekResult {
  if (!Number.isFinite(target) || !Number.isFinite(start)) return { kind: "not found", closest: null, evaluations: 0, stop: "not finite", reach: 0 };
  const search = newSearch(f, target, limits, now);
  const step = start === 0 ? 1 : Math.abs(start) * FIRST_STEP_SHARE;
  const first = evaluate(search, start);
  const second = evaluate(search, start + step);
  if (first !== null && second !== null) secant(search, first, second, SECANT_STEPS);
  widen(search, start, step, 2, WIDENINGS);
  if (search.below !== null && search.above !== null) narrow(search, search.below, search.above, null);
  return resultOf(search);
}
