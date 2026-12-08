// Goal seek over a workbook, for the agent that asked: which value of one cell makes a formula cell
// equal a target. Each step writes the value into a copy of the sheets and calculates the formula
// cell's sheet; the workbook itself is never changed, and the reply says what was found or why not.

import { NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "../engine/customFunctions";
import { seek, type SeekLimits, type SeekStop } from "./goalSeek";
import { formulaIn, isBlankStored, locateCell, storedValue, type NamedCell, type Workbook } from "./workbookCells";
import { answeredRequests, fullName, requestsNote, sameCell, valuesAfter } from "./whatIfValues";
import type { SpreadsheetSheet } from "./types";

/** How many goal seeks one reply runs; the rest are counted. */
export const GOAL_SEEK_REQUESTS = 3;
/** Each goal seek's bounds: calculations, time, and how close counts as equal. */
export const GOAL_SEEK_LIMITS: SeekLimits = { evaluations: 100, timeMs: 2_000, tolerance: 1e-9 };

/** One goal seek an agent asked for: make `cell` equal `value` by changing `changing`. */
export interface GoalSeekRequest {
  cell: string;
  value: number;
  changing: string;
}

/** The goal cell's value as a function of the changing cell's: a number, or null when it is none. */
function goalFunction(workbook: Workbook, goal: NamedCell, changing: NamedCell): (x: number) => number | null {
  return (x) => {
    const [value] = valuesAfter(workbook, [{ cell: changing, value: x }], [goal]);
    return typeof value === "number" ? value : null;
  };
}

/** Why a request cannot be run, or null when it can. */
function refusal(workbook: Workbook, goal: NamedCell, changing: NamedCell): string | null {
  const [goalName, changingName] = [fullName(workbook, goal), fullName(workbook, changing)];
  if (sameCell(goal, changing)) return `the goal cell and the changing cell are both ${goalName}`;
  if (formulaIn(workbook.sheets[goal.sheet]?.data[goal.row]?.[goal.col]) === null)
    return `${goalName} holds no formula, so no value of another cell changes it`;
  const stored = workbook.sheets[changing.sheet]?.data[changing.row]?.[changing.col];
  if (formulaIn(stored) !== null) return `${changingName} holds a formula; goal seek changes a cell that holds a number`;
  return isBlankStored(stored) || typeof storedValue(stored) === "number"
    ? null
    : `${changingName} holds ${typeof storedValue(stored) === "string" ? "text" : "a value that is not a number"}, not a number`;
}

/** What a not-found search is told with: the value sought, where it started, and how far it looked. */
interface StopContext {
  value: number;
  start: number;
  reach: number;
}

/** Why a search found nothing, as a clause, by the reason it stopped. */
const STOP_TEXT: Record<SeekStop, (context: StopContext) => string> = {
  limit: () => `the search stopped at its limit of ${GOAL_SEEK_LIMITS.evaluations} calculations`,
  time: () => `the search stopped at its time limit of ${GOAL_SEEK_LIMITS.timeMs} ms`,
  jump: ({ value }) => `the formula jumps across ${value} without reaching it`,
  "not a number": () => "the goal cell was not a number at any value tried",
  "not finite": ({ value, start }) => `the value ${value} or the start ${start} is not a finite number`,
  flat: ({ start, reach }) =>
    `the goal cell kept one value at every value tried, out to ${reach} either side of ${start}, so it may not depend on the changing cell`,
  "no bracket": ({ value, start, reach }) => `no value tried, out to ${reach} either side of ${start}, gave a result on the other side of ${value}`,
};

/** One goal seek's sentence. */
function seekOne(workbook: Workbook, request: GoalSeekRequest, now: () => number): string {
  const goal = locateCell(workbook, request.cell);
  if (typeof goal === "string") return `Goal seek: ${goal}`;
  const changing = locateCell(workbook, request.changing);
  if (typeof changing === "string") return `Goal seek: ${changing}`;
  const [goalName, changingName] = [fullName(workbook, goal), fullName(workbook, changing)];
  const refused = refusal(workbook, goal, changing);
  if (refused !== null) return `Goal seek not run: ${refused}.`;
  const stored = storedValue(workbook.sheets[changing.sheet]?.data[changing.row]?.[changing.col]);
  const start = typeof stored === "number" ? stored : 0;
  const result = seek(goalFunction(workbook, goal, changing), request.value, start, GOAL_SEEK_LIMITS, now);
  if (result.kind === "found") {
    return `Goal seek: ${goalName} = ${request.value} when ${changingName} = ${result.point.x} (${goalName} is then ${result.point.y}; ${result.evaluations} calculations). The workbook is unchanged.`;
  }
  const closest = result.closest === null ? "" : ` Closest: ${changingName} = ${result.closest.x} gives ${goalName} = ${result.closest.y}.`;
  return `Goal seek: no value of ${changingName} found that makes ${goalName} = ${request.value}, after ${result.evaluations} calculations; ${STOP_TEXT[result.stop]({ value: request.value, start, reach: result.reach })}.${closest}`;
}

/** Each goal seek asked for, at most GOAL_SEEK_REQUESTS of them. `now` is the clock the time limit reads. */
export const goalSeekCells = (
  sheets: SpreadsheetSheet[],
  requests: GoalSeekRequest[],
  functions: CustomFunctionSet = NO_CUSTOM_FUNCTIONS,
  now: () => number = Date.now,
): string[] =>
  answeredRequests(sheets, requests, functions, { limit: GOAL_SEEK_REQUESTS, noun: "goal seek(s)" }, (workbook, request) => seekOne(workbook, request, now));

/** The text a reply carries about them, or "" when none were asked for. */
export const goalSeekCellsNote = (lines: string[]): string => requestsNote("Goal seeks asked for", lines);
