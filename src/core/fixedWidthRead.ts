// A `csv.fwf` sheet's text read into the rows the CSV pipeline takes: the columns given, or inferred from the lines
// after `skipRows`, and each line's fields in them. Rows with no field are passed on as comment lines are, so
// `csvRowsTaken` leaves them out after skipRows and before header, in pandas' order. `skipFooter` counts the file's
// last lines, empty ones too, as read_fwf's Python parser cuts them before it drops empty rows. Pure.

import type { CsvOptions } from "./csvOptions";
import { csvRowsTaken, type TakenRows } from "./csvRowsTaken";
import { fixedWidthLines, fixedWidthRows, inferredSpans, type ColumnSpan } from "./fixedWidth";
import type { FixedWidthLayout } from "./fixedWidthOptions";

export interface FixedWidthRead {
  rows: string[][];
  /** The indices in `rows` of the rows with no field, for `csvRowsTaken` to leave out. */
  commentRows: number[];
  spans: ColumnSpan[];
}

/** The spans `layout` reads `text` in, or throws when none can be inferred. */
function spansOf(layout: FixedWidthLayout, text: string, skipRows: number, comment: string | null): ColumnSpan[] {
  if (layout.kind === "given") return layout.spans;
  const lines = fixedWidthLines(text).slice(skipRows, skipRows + layout.inferRows);
  if (lines.length === 0) throw new Error("csv.fwf found no lines to infer the columns from");
  const spans = inferredSpans(lines, comment);
  if (spans.length === 0) throw new Error(`csv.fwf found no columns in the first ${lines.length} lines; give colspecs or widths`);
  return spans;
}

/** `text` read in `layout`, `skipRows` and `comment` as the sheet's `csv` gives them. */
export function fixedWidthRead(text: string, layout: FixedWidthLayout, options: { skipRows: number; comment: string | null }): FixedWidthRead {
  const spans = spansOf(layout, text, options.skipRows, options.comment);
  const { rows, emptyRows } = fixedWidthRows(text, spans, options.comment);
  return { rows, commentRows: emptyRows, spans };
}

/** The rows `options` takes from `read`: `skipFooter` lines cut from the end of the file first, then as `csvRowsTaken` takes them. */
export function fixedWidthTaken(
  read: Pick<FixedWidthRead, "rows" | "commentRows">,
  options: Pick<CsvOptions, "skipRows" | "header" | "skipFooter">,
): TakenRows {
  const kept = Math.max(options.skipRows, read.rows.length - options.skipFooter);
  const cut = read.rows.slice(kept);
  const empty = new Set(read.commentRows);
  const taken = csvRowsTaken({ rows: read.rows.slice(0, kept), commentRows: read.commentRows.filter((index) => index < kept) }, { ...options, skipFooter: 0 });
  return { ...taken, footerRows: cut.filter((_, index) => !empty.has(kept + index)).length };
}
