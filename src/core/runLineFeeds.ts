// SheetJS reads a string's text with each CRLF as LF, across the joins of its runs too (unescapexml): its runs are read
// the same way here, so they still join to the cell's text. Pure.

import type { CellRun } from "./cellRuns";

const LINE_FEED = "\n";

/** `text`, which starts at `start` in `joined`, without each carriage return that a line feed follows in `joined`. */
const withoutReturnsBeforeFeeds = (text: string, joined: string, start: number): string =>
  text.replace(/\r/g, (character, offset: number) => (joined[start + offset + 1] === LINE_FEED ? "" : character));

/** Where each run's text starts in the runs' joined text. */
function runStarts(runs: readonly CellRun[]): number[] {
  return runs.reduce<{ starts: number[]; next: number }>(
    (walk, run) => {
      walk.starts.push(walk.next);
      return { starts: walk.starts, next: walk.next + run.t.length };
    },
    { starts: [], next: 0 },
  ).starts;
}

/** `runs` with each CRLF of their joined text read as LF, the run left without text by that dropped. */
export function withLineFeeds(runs: readonly CellRun[]): CellRun[] {
  const joined = runs.map((run) => run.t).join("");
  if (!joined.includes("\r")) return [...runs];
  const starts = runStarts(runs);
  return runs.map((run, index) => ({ ...run, t: withoutReturnsBeforeFeeds(run.t, joined, starts[index] ?? 0) })).filter((run) => run.t !== "");
}
