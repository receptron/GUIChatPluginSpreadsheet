// A text cell's rich text (`runs`) as written by a tool call, a saved file or an opened .xlsx: runs of its text, each
// with the font parts laid over the cell's own style, as Google Sheets' textFormatRuns are. The cell keeps its whole
// text in `v`, so a formula, a search or a CSV sees it as plain text; the runs are drawn only while their texts join
// to it, so a value typed over them leaves them undrawn. An unreadable run part is dropped and named. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { readCellStyle, type CellStyle } from "./cellStyle";
import { cutJson, cutText } from "./cutText";
import { textValue } from "./xlsxCellImport";

/** The parts of a cell style a run of its text can set: those of its font. */
export const RUN_STYLE_KEYS = ["bold", "italic", "underline", "strike", "color", "font", "size"] as const;
type RunStyleKey = (typeof RUN_STYLE_KEYS)[number];
export type RunStyle = Pick<CellStyle, RunStyleKey>;

export interface CellRun {
  t: string;
  /** The font parts this run sets over the cell's style; left out for a run in the cell's own font. */
  s?: RunStyle;
}

export interface ReadRuns {
  /** The runs to draw, or null for none: none given, or runs that cannot be drawn. */
  runs: CellRun[] | null;
  problems: string[];
}

const NO_RUNS: ReadRuns = { runs: null, problems: [] };

const isRunStyleKey = (key: string): key is RunStyleKey => RUN_STYLE_KEYS.some((part) => part === key);

/** The parts of a style a run sets: its font's. */
export const runParts = (style: CellStyle | null): RunStyle => {
  const { bold, italic, underline, strike, color, font, size } = style ?? {};
  const parts: RunStyle = { bold, italic, underline, strike, color, font, size };
  return Object.fromEntries(Object.entries(parts).filter(([, value]) => value !== undefined));
};

/** A run's style as read, with a line for each part that is no run part or could not be read. */
function readRunStyle(raw: unknown, at: string): { style: RunStyle | undefined; problems: string[] } {
  if (raw === undefined) return { style: undefined, problems: [] };
  if (!isRecord(raw)) return { style: undefined, problems: [`${at}: ${cutJson(raw)} is not an object`] };
  const own = Object.fromEntries(Object.entries(raw).filter(([key]) => isRunStyleKey(key)));
  const others = Object.keys(raw).filter((key) => !isRunStyleKey(key));
  const read = readCellStyle(own);
  const problems = [...read.problems, ...others.map((key) => `"${cutText(key)}" is no part a run sets`)];
  return { style: runParts(read.style), problems: problems.map((line) => `${at}: ${line}`) };
}

/** One run as read: null when it holds no text. */
function readRun(raw: unknown, index: number): { run: CellRun | null; problems: string[] } {
  const at = `runs[${index}]`;
  if (!isRecord(raw) || typeof raw["t"] !== "string") return { run: null, problems: [`${at} ${cutJson(raw)} is no run with text "t"`] };
  const { style, problems } = readRunStyle(raw["s"], `${at}.s`);
  return { run: style === undefined ? { t: raw["t"] } : { t: raw["t"], s: style }, problems };
}

/** The text a cell's runs join to. */
/** The runs a stored cell holds, as stored: unread, or undefined for a cell without them. */
export const storedRunsOf = (cell: unknown): unknown => (isRecord(cell) ? cell["runs"] : undefined);

export const joinedText = (runs: readonly CellRun[]): string => runs.map((run) => run.t).join("");

const HIGH_SURROGATE = /[\ud800-\udbff]$/;
const LOW_SURROGATE = /^[\udc00-\udfff]/;

/** Whether a boundary between two runs falls inside one character (a surrogate pair), which no span can draw whole;
 *  runs without text between the halves do not join them. */
export function splitsCharacter(runs: readonly CellRun[]): boolean {
  const texts = runs.map((run) => run.t).filter((text) => text !== "");
  return texts.some((text, index) => HIGH_SURROGATE.test(text) && LOW_SURROGATE.test(texts[index + 1] ?? ""));
}

/** Whether runs joining to `joined` draw a cell holding `value`: the text as a cell keeps it, as it is or as the formula
 *  a text that would read as a number, a date or a formula is kept as. */
export const runsFit = (value: unknown, joined: string): boolean => value === textValue(joined);

/** A cell's `runs` read: none when it gives none, and none drawn when one holds no text or they do not join to its text. */
export function readCellRuns(cell: unknown): ReadRuns {
  if (!isRecord(cell) || cell["runs"] === undefined) return NO_RUNS;
  const raw = cell["runs"];
  if (!Array.isArray(raw) || raw.length === 0) return { runs: null, problems: [`runs ${cutJson(raw)} is not a list of runs`] };
  const read = raw.map(readRun);
  const problems = read.flatMap((entry) => entry.problems);
  const runs = read.flatMap(({ run }) => (run === null ? [] : [run]));
  if (runs.length < read.length) return { runs: null, problems };
  const joined = joinedText(runs);
  if (runsFit(cell["v"], joined)) return { runs, problems };
  return { runs: null, problems: [...problems, `runs join to ${cutJson(joined)}, not the cell's text, so they are not drawn`] };
}
