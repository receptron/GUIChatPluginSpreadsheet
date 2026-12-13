// What a sheet's `csv.fwf` asks for, as pandas `read_fwf` names it: `colspecs` (spans, or "infer"), `widths`, and
// `inferRows` (its `infer_nrows`). Each check throws the sentence saying what is wrong. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { EXCEL_COLUMNS } from "agentcalc/internal/excelGrid";
import { describeValue } from "./askedRequests";
import type { ColumnSpan } from "./fixedWidth";

/** Columns given, or inferred from the first `inferRows` lines after those skipped. */
export type FixedWidthLayout = { kind: "given"; spans: ColumnSpan[] } | { kind: "inferred"; inferRows: number };

/** pandas' `infer_nrows` default. */
export const DEFAULT_INFER_ROWS = 100;

const FWF_KEYS: ReadonlySet<string> = new Set(["colspecs", "widths", "inferRows"]);
const SPAN_SHAPE = "[from, to] character positions counted from 0, to not included (null for the rest of the line)";

const isCount = (value: unknown, least: number): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= least;

/** A list of at least one and at most a sheet's columns, or throws saying `what` it must be. */
function columnList(value: unknown, name: string, what: string): unknown[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > EXCEL_COLUMNS)
    throw new Error(`csv.fwf.${name} must be a list of 1 to ${EXCEL_COLUMNS} ${what}, not ${describeValue(value)}`);
  return value;
}

function spanOf(entry: unknown, index: number): ColumnSpan {
  const [from, to] = Array.isArray(entry) && entry.length === 2 ? entry : [undefined, undefined];
  if (!isCount(from, 0) || !(to === null || (isCount(to, 1) && to > from)))
    throw new Error(`csv.fwf.colspecs entry ${index + 1} is ${describeValue(entry)}; each is ${SPAN_SHAPE}, to past from`);
  return [from, to];
}

/** `widths` as the spans they lay end to end from the start of the line. */
function spansOfWidths(value: unknown): ColumnSpan[] {
  const widths = columnList(value, "widths", "widths of at least 1 character");
  if (!widths.every((width) => isCount(width, 1))) throw new Error("csv.fwf.widths must be whole numbers of at least 1 character");
  const ends = widths.reduce<number[]>((sums, width) => {
    sums.push((sums.at(-1) ?? 0) + Number(width));
    return sums;
  }, []);
  return ends.map((end, index): ColumnSpan => [ends[index - 1] ?? 0, end]);
}

function inferRowsOf(value: unknown): number {
  if (value === undefined) return DEFAULT_INFER_ROWS;
  if (!isCount(value, 1)) throw new Error("csv.fwf.inferRows must be a whole number of at least 1");
  return value;
}

/** The layout `fwf` asks for (null when it is left out), or throws the sentence saying what is wrong with it. */
export function fixedWidthLayoutOf(fwf: unknown): FixedWidthLayout | null {
  if (fwf === undefined) return null;
  if (!isRecord(fwf)) throw new Error(`csv.fwf must be { "colspecs": [[0, 8], [8, 20]] }, { "widths": [8, 12] } or { "colspecs": "infer" }`);
  const unknownKey = Object.keys(fwf).find((key) => !FWF_KEYS.has(key));
  if (unknownKey !== undefined) throw new Error(`csv.fwf takes colspecs, widths and inferRows, not ${JSON.stringify(unknownKey)}`);
  const [colspecs, widths] = [fwf["colspecs"], fwf["widths"]];
  if (colspecs !== undefined && widths !== undefined) throw new Error("csv.fwf takes colspecs or widths, not both");
  const infers = widths === undefined && (colspecs === undefined || colspecs === "infer");
  if (!infers && fwf["inferRows"] !== undefined) throw new Error('csv.fwf.inferRows applies only when the columns are inferred (colspecs "infer")');
  if (infers) return { kind: "inferred", inferRows: inferRowsOf(fwf["inferRows"]) };
  const spans = widths === undefined ? columnList(colspecs, "colspecs", `spans, each ${SPAN_SHAPE}`).map(spanOf) : spansOfWidths(widths);
  return { kind: "given", spans };
}
