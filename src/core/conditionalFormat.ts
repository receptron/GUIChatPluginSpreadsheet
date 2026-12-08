// A sheet's conditional formats as written by a tool call, a saved file or a hand edit, read into the
// rules the View draws and the Excel download writes. A rule that cannot be read is left out and named;
// the others still apply, and the workbook is never refused over one. Pure.

import { isRecord } from "../engine/guards";
import { isAreaOnExcelGrid } from "../engine/excelGrid";
import { referenceBounds } from "../engine/referenceArithmetic";
import { readCellStyle, type CellStyle } from "./cellStyle";
import { readColour, type StyleColour } from "./styleColour";
import { cutText } from "./cutText";

/** A rule's cells: 0-based, inclusive. */
export interface RuleArea {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

const COMPARISONS = [">", ">=", "<", "<=", "=", "<>", "between", "notBetween"] as const;
type Comparison = (typeof COMPARISONS)[number];
/** A threshold value: a number, a text, or a formula (`=$B$1`) read from the area's top-left cell. */
export type RuleValue = number | string;

const THRESHOLD_KINDS = ["min", "max", "number", "percent", "percentile"] as const;
export interface Threshold {
  type: (typeof THRESHOLD_KINDS)[number];
  value?: number;
}

/** What a highlight rule draws: the parts of a cell style a conditional format can set. */
export type RuleStyle = Pick<CellStyle, "fill" | "color" | "bold" | "italic">;

export type RuleKind =
  | { type: "cellValue"; operator: Comparison; value: RuleValue; value2?: RuleValue }
  | { type: "formula"; formula: string }
  | { type: "containsText"; text: string }
  | { type: "top" | "bottom"; rank: number; percent: boolean }
  | { type: "aboveAverage" | "belowAverage" | "duplicate" | "unique" }
  | { type: "colorScale"; colors: StyleColour[]; stops: Threshold[] }
  | { type: "dataBar"; color: StyleColour; min: Threshold; max: Threshold };

/** One rule, in priority order with the others of its sheet (the first wins). */
export type ConditionalFormat = RuleKind & {
  /** As written (`B2:D20`). */
  range: string;
  area: RuleArea;
  style: RuleStyle;
  stopIfTrue: boolean;
};

export interface ReadFormats {
  formats: ConditionalFormat[];
  problems: string[];
}

export const DEFAULT_BAR_COLOUR: StyleColour = "#638ec6";
const DEFAULT_SCALE: Readonly<Record<number, StyleColour[]>> = { 2: ["#f8696b", "#63be7b"], 3: ["#f8696b", "#ffeb84", "#63be7b"] };
const MIDPOINT_PERCENTILE = 50;
const MAX_RANK = 1000;
// Excel's Top 10 rule.
const DEFAULT_RANK = 10;
const PERCENT_MAX = 100;
const HIGHLIGHT_KEYS = ["fill", "color", "bold", "italic"] as const;

type Read<T> = { value: T } | { problem: string };
const fail = (problem: string): { problem: string } => ({ problem });
const shown = (raw: unknown): string => cutText(JSON.stringify(raw) ?? String(raw));
const isOneOf = <T extends string>(choices: readonly T[], raw: unknown): raw is T => choices.some((choice) => choice === raw);

/** A1 range on the rule's own sheet, on Excel's grid, as its area; a whole column (`B:B`) reaches the sheet's last row. */
export function readArea(raw: unknown, sheetRows: number): RuleArea | null {
  if (typeof raw !== "string" || raw.includes("!")) return null;
  const columns = /^\s*(\$?[A-Z]{1,3}):(\$?[A-Z]{1,3})\s*$/i.exec(raw);
  const text = columns ? `${columns[1]}1:${columns[2]}${Math.max(1, sheetRows)}` : raw;
  const bounds = referenceBounds(text);
  if (bounds === null || bounds.sheetPrefix !== "" || !isAreaOnExcelGrid(bounds)) return null;
  const [top, bottom] = [Math.min(bounds.startRow, bounds.endRow) - 1, Math.max(bounds.startRow, bounds.endRow) - 1];
  return { top, left: Math.min(bounds.startCol, bounds.endCol), bottom, right: Math.max(bounds.startCol, bounds.endCol) };
}

const readValue = (raw: unknown): RuleValue | null => (typeof raw === "number" && Number.isFinite(raw) ? raw : typeof raw === "string" ? raw : null);

function readCellValue(raw: Record<string, unknown>): Read<RuleKind> {
  const operator = raw["operator"];
  if (!isOneOf(COMPARISONS, operator)) return fail(`operator ${shown(operator)} is not one of ${COMPARISONS.join(", ")}`);
  const value = readValue(raw["value"]);
  if (value === null) return fail(`value ${shown(raw["value"])} is no number, text or formula`);
  if (operator !== "between" && operator !== "notBetween") return { value: { type: "cellValue", operator, value } };
  const value2 = readValue(raw["value2"]);
  return value2 === null ? fail(`${operator} needs a value2`) : { value: { type: "cellValue", operator, value, value2 } };
}

function readRank(raw: Record<string, unknown>, type: "top" | "bottom"): Read<RuleKind> {
  const rank = raw["rank"] ?? DEFAULT_RANK;
  const percent = raw["percent"] === true;
  const limit = percent ? PERCENT_MAX : MAX_RANK;
  if (typeof rank !== "number" || !Number.isInteger(rank) || rank < 1 || rank > limit)
    return fail(`rank ${shown(rank)} is not a whole number from 1 to ${limit}`);
  return { value: { type, rank, percent } };
}

function readThreshold(raw: unknown, fallback: Threshold): Threshold | null {
  if (raw === undefined) return fallback;
  if (!isRecord(raw) || !isOneOf(THRESHOLD_KINDS, raw["type"])) return null;
  if (raw["type"] === "min" || raw["type"] === "max") return { type: raw["type"] };
  const value = raw["value"];
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const isShare = raw["type"] !== "number";
  return isShare && (value < 0 || value > PERCENT_MAX) ? null : { type: raw["type"], value };
}

/** Whether thresholds run low to high as Excel's editor requires: lowest only first, highest only last, and two of one kind ascending. */
function inOrder(thresholds: readonly Threshold[]): boolean {
  const last = thresholds.length - 1;
  const placed = thresholds.every(({ type }, index) => (type !== "min" || index === 0) && (type !== "max" || index === last));
  return (
    placed && thresholds.every((low, index) => thresholds.slice(index + 1).every((high) => low.type !== high.type || (low.value ?? 0) <= (high.value ?? 0)))
  );
}

const defaultStops = (count: number): Threshold[] =>
  count === 2 ? [{ type: "min" }, { type: "max" }] : [{ type: "min" }, { type: "percentile", value: MIDPOINT_PERCENTILE }, { type: "max" }];

function readScale(raw: Record<string, unknown>): Read<RuleKind> {
  const written = raw["colors"];
  if (written !== undefined && !Array.isArray(written)) return fail(`colors ${shown(written)} is not a list of colours`);
  const colours = Array.isArray(written) ? written.map(readColour) : (DEFAULT_SCALE[3] ?? []);
  if (colours.length !== 2 && colours.length !== 3) return fail("colors needs two or three colours");
  if (!colours.every((colour): colour is StyleColour => colour !== null)) return fail(`colors ${shown(written)} holds a value that is no colour`);
  const writtenStops = raw["stops"];
  if (writtenStops !== undefined && (!Array.isArray(writtenStops) || writtenStops.length !== colours.length))
    return fail("stops needs one threshold per colour");
  const fallback = defaultStops(colours.length);
  const stops = fallback.map((stop, index) => readThreshold(Array.isArray(writtenStops) ? writtenStops[index] : undefined, stop));
  if (!stops.every((stop): stop is Threshold => stop !== null)) return fail(`stops ${shown(writtenStops)} holds a threshold that cannot be read`);
  if (!inOrder(stops)) return fail(`stops ${shown(writtenStops)} do not run from low to high`);
  return { value: { type: "colorScale", colors: colours, stops } };
}

function readBar(raw: Record<string, unknown>): Read<RuleKind> {
  const color = raw["color"] === undefined ? DEFAULT_BAR_COLOUR : readColour(raw["color"]);
  if (color === null) return fail(`color ${shown(raw["color"])} cannot be read`);
  const min = readThreshold(raw["min"], { type: "min" });
  const max = readThreshold(raw["max"], { type: "max" });
  if (min === null || max === null) return fail("min or max is a threshold that cannot be read");
  return inOrder([min, max]) ? { value: { type: "dataBar", color, min, max } } : fail("min and max do not run from low to high");
}

const textOf = (raw: unknown, name: string): Read<string> =>
  typeof raw === "string" && raw !== "" ? { value: raw } : fail(`${name} ${shown(raw)} is no text`);

function readKind(raw: Record<string, unknown>): Read<RuleKind> {
  const type = raw["type"];
  if (type === "cellValue") return readCellValue(raw);
  if (type === "top" || type === "bottom") return readRank(raw, type);
  if (type === "aboveAverage" || type === "belowAverage" || type === "duplicate" || type === "unique") return { value: { type } };
  if (type === "colorScale") return readScale(raw);
  if (type === "dataBar") return readBar(raw);
  if (type === "formula") {
    const formula = textOf(raw["formula"], "formula");
    return "value" in formula ? { value: { type, formula: formula.value.startsWith("=") ? formula.value : `=${formula.value}` } } : formula;
  }
  if (type === "containsText") {
    const text = textOf(raw["text"], "text");
    return "value" in text ? { value: { type, text: text.value } } : text;
  }
  return fail(`type ${shown(type)} is no rule type`);
}

/** The highlight style a rule draws, with a line for each part of it that is not drawn. */
function readRuleStyle(raw: unknown, kind: RuleKind): { style: RuleStyle; problems: string[] } {
  if (kind.type === "colorScale" || kind.type === "dataBar") return { style: {}, problems: [] };
  const read = readCellStyle(raw);
  const { fill, color, bold, italic } = read.style ?? {};
  const style: RuleStyle = {
    ...(fill === undefined ? {} : { fill }),
    ...(color === undefined ? {} : { color }),
    ...(bold === undefined ? {} : { bold }),
    ...(italic === undefined ? {} : { italic }),
  };
  const undrawn = Object.keys(read.style ?? {}).filter((key) => !isOneOf(HIGHLIGHT_KEYS, key));
  const problems = [...read.problems, ...undrawn.map((key) => `${key} is not drawn by a conditional format`)];
  return { style, problems: Object.keys(style).length === 0 ? [...problems, "the style sets nothing to draw (fill, color, bold or italic)"] : problems };
}

/** One rule (null when it cannot be read), with a line for each part of it left out. */
function readFormat(raw: unknown, sheetRows: number): { format: ConditionalFormat | null; problems: string[] } {
  if (!isRecord(raw)) return { format: null, problems: [`${shown(raw)} is not a rule object`] };
  const area = readArea(raw["range"], sheetRows);
  if (area === null) return { format: null, problems: [`range ${shown(raw["range"])} is no A1 range on this sheet`] };
  const kind = readKind(raw);
  if ("problem" in kind) return { format: null, problems: [kind.problem] };
  const { style, problems } = readRuleStyle(raw["style"], kind.value);
  const drawsNothing = Object.keys(style).length === 0 && kind.value.type !== "colorScale" && kind.value.type !== "dataBar";
  const format = { ...kind.value, range: String(raw["range"]), area, style, stopIfTrue: raw["stopIfTrue"] === true };
  return { format: drawsNothing ? null : format, problems };
}

/** A sheet's `conditionalFormats` read in priority order, with a line for each rule or part left out. */
export function readConditionalFormats(raw: unknown, sheetRows: number): ReadFormats {
  if (raw === undefined || raw === null) return { formats: [], problems: [] };
  if (!Array.isArray(raw)) return { formats: [], problems: ["conditionalFormats is not a list of rules"] };
  const read = raw.map((each) => readFormat(each, sheetRows));
  return {
    formats: read.flatMap(({ format }) => (format === null ? [] : [format])),
    problems: read.flatMap(({ problems }, index) => problems.map((problem) => `rule ${index + 1}: ${problem}`)),
  };
}
