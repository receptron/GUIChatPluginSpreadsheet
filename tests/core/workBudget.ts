// A work meter with a limit: past it, the scan stops with an error at once, so work that grows faster than its
// input fails a test without running on, and without a clock.

import type { WorkMeter } from "../../src/engine/workMeter.ts";
import { pick, seededRandom } from "../engine/seededRandom.ts";

export interface WorkBudget {
  meter: WorkMeter;
  /** The steps told so far. */
  used: () => number;
}

export function workBudget(limit: number): WorkBudget {
  const told = { steps: 0 };
  const meter: WorkMeter = (steps) => {
    told.steps += steps;
    if (told.steps > limit) throw new Error(`more than ${limit} steps`);
  };
  return { meter, used: () => told.steps };
}

/** `count` texts of up to `maxPieces` of `pieces` each, drawn from `seed`: inputs whose work a budget bounds. */
export function generatedTexts(seed: number, pieces: readonly string[], count: number, maxPieces: number): string[] {
  const random = seededRandom(seed);
  return Array.from({ length: count }, () => Array.from({ length: Math.floor(random() * maxPieces) }, () => pick(random, pieces)).join(""));
}
