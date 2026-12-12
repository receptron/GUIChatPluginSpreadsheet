// Fixed-width text as rows of fields, as pandas `read_fwf` reads it: each field the characters of its span (counted in
// code points, as Python counts them) with spaces, tabs and line breaks stripped from both ends; a comment cuts the
// first field holding it and empties the fields after it; a row whose fields are all empty is left out. Columns not
// given are inferred as `read_fwf` infers them. Pure.

/** A column's characters `from` up to `to` (not included), counted from 0; `to` null runs to the end of the line. */
export type ColumnSpan = readonly [from: number, to: number | null];

const LINE_BREAK = /\r\n|\r|\n/;
const BOM = "﻿";
const PADDING = /^[ \t\r\n]+|[ \t\r\n]+$/g;
const PADDING_CHARACTERS: ReadonlySet<string> = new Set([" ", "\t", "\r", "\n"]);

/** The lines of `text`: a final line break adds no line, an empty text has none. */
export function fixedWidthLines(text: string): string[] {
  const lines = (text.startsWith(BOM) ? text.slice(BOM.length) : text).split(LINE_BREAK);
  return lines.at(-1) === "" ? lines.slice(0, -1) : lines;
}

/** `fields` with the first holding `comment` cut there and those after it empty, as pandas' Python parser cuts them. */
function commentCut(fields: readonly string[], comment: string): string[] {
  const holder = fields.findIndex((field) => field.includes(comment));
  if (holder < 0) return [...fields];
  return fields.map((field, index) => (index < holder ? field : index === holder ? field.slice(0, field.indexOf(comment)) : ""));
}

/** One line's fields in `spans`. */
export function fixedWidthFields(line: string, spans: readonly ColumnSpan[], comment: string | null): string[] {
  const characters = Array.from(line);
  const fields = spans.map(([from, to]) =>
    characters
      .slice(from, to ?? undefined)
      .join("")
      .replace(PADDING, ""),
  );
  return comment === null ? fields : commentCut(fields, comment);
}

/** Whether a row has no field but blanks: pandas leaves it out. */
const isEmptyRow = (fields: readonly string[]): boolean => fields.every((field) => field.trim() === "");

export interface FixedWidthRows {
  rows: string[][];
  /** The indices in `rows` of the rows left out for having no field, as `csvRowsTaken` leaves out comment lines. */
  emptyRows: number[];
}

/** `text` as rows of fields in `spans`. */
export function fixedWidthRows(text: string, spans: readonly ColumnSpan[], comment: string | null): FixedWidthRows {
  const rows = fixedWidthLines(text).map((line) => fixedWidthFields(line, spans, comment));
  return { rows, emptyRows: rows.flatMap((fields, index) => (isEmptyRow(fields) ? [index] : [])) };
}

/** The code points of `line` that are not padding, by index. */
const markedIndexes = (line: string): number[] => Array.from(line).flatMap((character, index) => (PADDING_CHARACTERS.has(character) ? [] : [index]));

/** The runs of consecutive indexes in `marked`, sorted, as spans. */
function runsOf(marked: ReadonlySet<number>): ColumnSpan[] {
  const sorted = [...marked].toSorted((a, b) => a - b);
  const starts = sorted.filter((index) => !marked.has(index - 1));
  const ends = sorted.filter((index) => !marked.has(index + 1));
  return starts.map((start, run): ColumnSpan => [start, (ends[run] ?? start) + 1]);
}

/** The columns `read_fwf` infers from `lines` (those after the skipped ones, at most its `infer_nrows`): each run of
 *  character positions that hold something other than padding in any line, with its comment cut off, is a column. */
export function inferredSpans(lines: readonly string[], comment: string | null): ColumnSpan[] {
  const uncommented = lines.map((line) => (comment === null || !line.includes(comment) ? line : line.slice(0, line.indexOf(comment))));
  return runsOf(new Set(uncommented.flatMap(markedIndexes)));
}
