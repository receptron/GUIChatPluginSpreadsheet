// A sheet's layout as its workbook writes it: column widths and hidden columns, row heights and hidden
// rows, and the rows and columns frozen at the top left. An entry or part that cannot be read is left
// out and named, so a workbook is never refused for its layout.

import { isRecord } from "agentcalc/internal/guards";
import { columnToIndex } from "agentcalc/internal/parser";
import { resolvedSpans, setParts, type AxisParts, type AxisSpan } from "./axisSpans";

export const EXCEL_ROWS = 1_048_576;
export const EXCEL_COLUMNS = 16_384;
// Excel's widest column (255 characters) and tallest row (409 points), in pixels.
export const WIDEST_COLUMN_PX = 1790;
export const TALLEST_ROW_PX = 545;
/** The deepest outline level Excel's Group makes. */
export const DEEPEST_OUTLINE_LEVEL = 7;

export interface Freeze {
  rows: number;
  columns: number;
}

export interface SheetLayout {
  columns: AxisSpan[];
  rows: AxisSpan[];
  freeze: Freeze;
}

export interface LayoutReading {
  layout: SheetLayout;
  /** `columns entry 2: width "wide" is not …` */
  problems: string[];
}

/** What a sheet may write its layout in. */
export interface LayoutFields {
  columns?: unknown;
  rows?: unknown;
  freeze?: unknown;
}

type IndexSpan = Pick<AxisSpan, "first" | "last">;

interface Axis {
  list: "columns" | "rows";
  key: "column" | "row";
  size: "width" | "height";
  largest: number;
  spanOf: (written: unknown) => IndexSpan | null;
  spanHint: string;
}

const NO_FREEZE: Freeze = { rows: 0, columns: 0 };
const COLUMN_SPAN = /^([A-Z]{1,3})(?::([A-Z]{1,3}))?$/i;
const ROW_SPAN = /^(\d{1,7})(?::(\d{1,7}))?$/;

const shown = (value: unknown): string => JSON.stringify(value) ?? "missing";

/** The span from `a` to `b` in either order, or null when it reaches past the `count` indexes there are. */
function orderedSpan(a: number, b: number, count: number): IndexSpan | null {
  const [first, last] = [Math.min(a, b), Math.max(a, b)];
  return first >= 0 && last < count ? { first, last } : null;
}

export function columnSpan(written: unknown): IndexSpan | null {
  const match = typeof written === "string" ? COLUMN_SPAN.exec(written.trim()) : null;
  if (!match?.[1]) return null;
  return orderedSpan(columnToIndex(match[1].toUpperCase()), columnToIndex((match[2] ?? match[1]).toUpperCase()), EXCEL_COLUMNS);
}

export function rowSpan(written: unknown): IndexSpan | null {
  const text = typeof written === "number" && Number.isInteger(written) ? String(written) : written;
  const match = typeof text === "string" ? ROW_SPAN.exec(text.trim()) : null;
  if (!match?.[1]) return null;
  return orderedSpan(Number(match[1]) - 1, Number(match[2] ?? match[1]) - 1, EXCEL_ROWS);
}

const COLUMNS: Axis = {
  list: "columns",
  key: "column",
  size: "width",
  largest: WIDEST_COLUMN_PX,
  spanOf: columnSpan,
  spanHint: 'a column or columns such as "C" or "C:E"',
};
const ROWS: Axis = { list: "rows", key: "row", size: "height", largest: TALLEST_ROW_PX, spanOf: rowSpan, spanHint: 'a row number or rows such as 5 or "5:9"' };

interface PartsReading {
  parts: AxisParts;
  problems: string[];
}

function sizePart(axis: Axis, written: unknown): PartsReading {
  if (written === undefined) return { parts: {}, problems: [] };
  if (typeof written === "number" && written > 0 && written <= axis.largest) return { parts: { size: written }, problems: [] };
  return { parts: {}, problems: [`${axis.size} ${shown(written)} is not a number of pixels above 0 and at most ${axis.largest}`] };
}

function hiddenPart(written: unknown): PartsReading {
  if (written === undefined) return { parts: {}, problems: [] };
  return typeof written === "boolean"
    ? { parts: { hidden: written }, problems: [] }
    : { parts: {}, problems: [`hidden ${shown(written)} is not true or false`] };
}

function levelPart(written: unknown): PartsReading {
  if (written === undefined) return { parts: {}, problems: [] };
  if (typeof written === "number" && Number.isInteger(written) && written >= 0 && written <= DEEPEST_OUTLINE_LEVEL)
    return { parts: { level: written }, problems: [] };
  return { parts: {}, problems: [`level ${shown(written)} is not a whole number from 0 to ${DEEPEST_OUTLINE_LEVEL}`] };
}

function collapsedPart(written: unknown): PartsReading {
  if (written === undefined) return { parts: {}, problems: [] };
  return typeof written === "boolean"
    ? { parts: { collapsed: written }, problems: [] }
    : { parts: {}, problems: [`collapsed ${shown(written)} is not true or false`] };
}

/** What an entry sets, from its size, hidden, level and collapsed, with a line for each part left out. */
function entryParts(axis: Axis, entry: Record<string, unknown>): PartsReading {
  const read = [sizePart(axis, entry[axis.size]), hiddenPart(entry["hidden"]), levelPart(entry["level"]), collapsedPart(entry["collapsed"])];
  return { parts: Object.assign({}, ...read.map(({ parts }) => parts)), problems: read.flatMap(({ problems }) => problems) };
}

/** One entry of `columns` or `rows`: its span with the parts it sets, or null when it sets none that can be read. */
function readEntry(axis: Axis, entry: unknown, where: string): { span: AxisSpan | null; problems: string[] } {
  if (!isRecord(entry)) return { span: null, problems: [`${where} is not an object`] };
  const indexes = axis.spanOf(entry[axis.key]);
  if (indexes === null) return { span: null, problems: [`${where}: ${axis.key} ${shown(entry[axis.key])} is not ${axis.spanHint}`] };
  const read = entryParts(axis, entry);
  const parts = read.parts;
  const problems = read.problems.map((problem) => `${where}: ${problem}`);
  const setsNone = Object.keys(parts).length === 0;
  if (setsNone && problems.length === 0) problems.push(`${where} sets none of ${axis.size}, hidden, level and collapsed`);
  return { span: setsNone ? null : { ...indexes, ...parts }, problems };
}

/** `span` without level 0 or collapsed false, which clear an earlier entry's outline but are not kept; none when nothing else is left. */
function withoutOutlineClears(span: AxisSpan): AxisSpan[] {
  const { first, last, ...parts } = span;
  const kept = setParts({ ...parts, level: parts.level === 0 ? undefined : parts.level, collapsed: parts.collapsed === false ? undefined : parts.collapsed });
  return Object.keys(kept).length === 0 ? [] : [{ first, last, ...kept }];
}

/** A sheet's `columns` or `rows` as resolved spans. */
function readAxis(axis: Axis, raw: unknown): { spans: AxisSpan[]; problems: string[] } {
  if (raw === undefined) return { spans: [], problems: [] };
  if (!Array.isArray(raw)) return { spans: [], problems: [`${axis.list} is not a list of entries`] };
  const read = Array.from(raw, (entry: unknown, index) => readEntry(axis, entry, `${axis.list} entry ${index + 1}`));
  const entries = read.flatMap(({ span }) => (span === null ? [] : [span]));
  return { spans: resolvedSpans(entries).flatMap(withoutOutlineClears), problems: read.flatMap(({ problems }) => problems) };
}

function freezeCount(written: unknown, largest: number, name: string): { count: number; problems: string[] } {
  if (written === undefined) return { count: 0, problems: [] };
  if (typeof written === "number" && Number.isInteger(written) && written >= 0 && written <= largest) return { count: written, problems: [] };
  return { count: 0, problems: [`freeze.${name} ${shown(written)} is not a whole number from 0 to ${largest}`] };
}

function readFreeze(raw: unknown): { freeze: Freeze; problems: string[] } {
  if (raw === undefined) return { freeze: NO_FREEZE, problems: [] };
  if (!isRecord(raw)) return { freeze: NO_FREEZE, problems: ['freeze is not { "rows": n, "columns": m }'] };
  const rows = freezeCount(raw["rows"], EXCEL_ROWS - 1, "rows");
  const columns = freezeCount(raw["columns"], EXCEL_COLUMNS - 1, "columns");
  return { freeze: { rows: rows.count, columns: columns.count }, problems: [...rows.problems, ...columns.problems] };
}

/** The layout `sheet` writes, with a line for each entry or part left out. */
export function readSheetLayout(sheet: LayoutFields): LayoutReading {
  const [columns, rows, freeze] = [readAxis(COLUMNS, sheet.columns), readAxis(ROWS, sheet.rows), readFreeze(sheet.freeze)];
  return {
    layout: { columns: columns.spans, rows: rows.spans, freeze: freeze.freeze },
    problems: [...columns.problems, ...rows.problems, ...freeze.problems],
  };
}
