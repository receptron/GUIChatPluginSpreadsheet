// Goal seek over a workbook, for the agent that asked: which value of one cell makes a formula cell
// equal a target. Each step writes the value into a copy of the sheets and calculates the formula
// cell's sheet; the workbook itself is never changed, and the reply says what was found or why not.

import { calculateSheet, type SheetData } from "../engine";
import { calculateWith, NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "../engine/customFunctions";
import { isRecord } from "../engine/guards";
import { seek, type SeekLimits, type SeekStop } from "./goalSeek";
import { cellName } from "./explainText";
import { EXCEL_SHEET } from "./errorOrigins";
import { calculatedWorkbook, formulaIn, isBlankStored, locateCell, storedValue, type NamedCell, type Workbook } from "./workbookCells";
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

const isRequest = (raw: unknown): raw is GoalSeekRequest =>
  isRecord(raw) && typeof raw["cell"] === "string" && typeof raw["changing"] === "string" && typeof raw["value"] === "number" && Number.isFinite(raw["value"]);

/** The goal seeks asked for, read leniently: anything but a list of such objects asks for none, and a malformed entry is left out. */
export const goalSeekRequests = (raw: unknown): GoalSeekRequest[] => (Array.isArray(raw) ? raw.filter(isRequest) : []);

const fullName = (workbook: Workbook, cell: NamedCell): string => cellName(workbook.sheets[cell.sheet]?.name ?? "", cell.row, cell.col, "");

/** The sheets with one cell's value replaced by `x`, every other sheet and row shared. */
function withValue(sheets: SheetData[], cell: NamedCell, x: number): SheetData[] {
  return sheets.map((sheet, index) => {
    if (index !== cell.sheet) return sheet;
    const data = Array.from({ length: Math.max(sheet.data.length, cell.row + 1) }, (_, row) => sheet.data[row] ?? []);
    const row = Array.from({ length: Math.max(data[cell.row]?.length ?? 0, cell.col + 1) }, (_, col) => data[cell.row]?.[col] ?? { v: "" });
    row[cell.col] = { ...row[cell.col], v: x };
    data[cell.row] = row;
    return { ...sheet, data };
  });
}

/** The goal cell's value as a function of the changing cell's: a number, or null when it is none. */
function goalFunction(workbook: Workbook, goal: NamedCell, changing: NamedCell): (x: number) => number | null {
  return (x) => {
    const sheets = withValue(workbook.engineSheets, changing, x);
    const target = sheets[goal.sheet];
    if (!target) return null;
    const value = calculateWith(workbook.functions, () => calculateSheet(target, sheets, { skipFormatting: true })).data[goal.row]?.[goal.col];
    return typeof value === "number" ? value : null;
  };
}

/** Why a request cannot be run, or null when it can. */
function refusal(workbook: Workbook, goal: NamedCell, changing: NamedCell): string | null {
  const [goalName, changingName] = [fullName(workbook, goal), fullName(workbook, changing)];
  if (changing.row >= EXCEL_SHEET.rows || changing.col >= EXCEL_SHEET.columns) return `${changingName} is outside the sheet`;
  if (goal.sheet === changing.sheet && goal.row === changing.row && goal.col === changing.col)
    return `the goal cell and the changing cell are both ${goalName}`;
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
export function goalSeekCells(
  sheets: SpreadsheetSheet[],
  requests: GoalSeekRequest[],
  functions: CustomFunctionSet = NO_CUSTOM_FUNCTIONS,
  now: () => number = Date.now,
): string[] {
  if (requests.length === 0) return [];
  const workbook = calculatedWorkbook(sheets, functions);
  const answered = requests.slice(0, GOAL_SEEK_REQUESTS).map((request) => seekOne(workbook, request, now));
  const more = requests.length - GOAL_SEEK_REQUESTS;
  return more > 0 ? [...answered, `${more} more goal seek(s) not run: at most ${GOAL_SEEK_REQUESTS} a reply.`] : answered;
}

/** The text a reply carries about them, or "" when none were asked for. */
export function goalSeekCellsNote(lines: string[]): string {
  return lines.length === 0 ? "" : `\nGoal seeks asked for:\n${lines.map((line) => `- ${line}`).join("\n")}`;
}
