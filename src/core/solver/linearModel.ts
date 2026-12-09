// Whether a model is linear in its variables, found from values alone: the slopes are read from one
// step along each variable, then checked at further points. A model that passes is solved by the
// simplex; one that fails is not linear, and the reply says so.

/** The model's outputs as a function of its variables, or null where any output is no number. */
export type ModelFunction = (x: number[]) => number[] | null;

/** outputs ≈ constants + slopes · x, with `slopes[output][variable]`. */
export interface LinearModel {
  constants: number[];
  slopes: number[][];
}

export type LinearCheck =
  { kind: "linear"; model: LinearModel; evaluations: number } | { kind: "not linear"; evaluations: number } | { kind: "no number"; evaluations: number };

/** How far a value may stray from the linear prediction, relative to the size of the terms that make it. */
const LINEARITY_TOLERANCE = 1e-8;

/** The check's further points, as multiples of a variable's scale: two directions that move every variable, unequally. */
const PROBES: ((index: number) => number)[] = [(index) => 1.5 + index * 0.75, (index) => -(2.25 + (index % 3) * 1.25)];

/** The step and the probes are taken in units of a variable's start value when that is larger than 1. */
const scaleOf = (value: number): number => Math.max(1, Math.abs(value));

const dot = (row: number[], x: number[]): number => row.reduce((total, value, index) => total + value * (x[index] ?? 0), 0);

/** The slopes from one step along each variable from the start: slopes[output][variable]. */
function slopesFrom(f: ModelFunction, start: number[], base: number[]): number[][] | null {
  const columns = start.map((value, index) => {
    const step = scaleOf(value);
    const moved = f(start.map((each, at) => (at === index ? each + step : each)));
    return moved === null ? null : moved.map((output, row) => (output - (base[row] ?? 0)) / step);
  });
  if (columns.some((column) => column === null)) return null;
  return base.map((_, row) => columns.map((column) => column?.[row] ?? 0));
}

/** Whether the model's value at `point` is the linear prediction from the start, within the tolerance. */
function predicts(f: ModelFunction, start: number[], base: number[], slopes: number[][], point: number[]): boolean | null {
  const actual = f(point);
  if (actual === null) return null;
  const moved = point.map((value, index) => value - (start[index] ?? 0));
  return base.every((value, row) => {
    const terms = (slopes[row] ?? []).map((slope, index) => slope * (moved[index] ?? 0));
    const size = Math.abs(value) + terms.reduce((total, term) => total + Math.abs(term), 0);
    const predicted = value + terms.reduce((total, term) => total + term, 0);
    return Math.abs((actual[row] ?? 0) - predicted) <= LINEARITY_TOLERANCE * Math.max(1, size);
  });
}

/** The model as constants and slopes when it is linear in x around `start`, or why it is not. */
export function linearModel(f: ModelFunction, start: number[]): LinearCheck {
  const base = f(start);
  if (base === null) return { kind: "no number", evaluations: 1 };
  const slopes = slopesFrom(f, start, base);
  const evaluations = 1 + start.length;
  if (slopes === null) return { kind: "not linear", evaluations };
  const probes = PROBES.map((probe) => start.map((value, index) => value + probe(index) * scaleOf(value)));
  const linear = probes.every((point) => predicts(f, start, base, slopes, point) === true);
  if (!linear) return { kind: "not linear", evaluations: evaluations + PROBES.length };
  const constants = base.map((value, row) => value - dot(slopes[row] ?? [], start));
  return { kind: "linear", model: { constants, slopes }, evaluations: evaluations + PROBES.length };
}
