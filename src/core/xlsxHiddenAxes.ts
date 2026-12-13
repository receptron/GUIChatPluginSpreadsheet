// The rows and columns an opened .xlsx hides, as the sheet's `rows` and `columns` entries (sheetLayout.ts); SheetJS's widths and heights do not come back as the pixels written, so they are not read.

import { indexToColumn } from "agentcalc/internal/parser";
import type { AxisSpan } from "./axisSpans";
import { isRecord } from "agentcalc/internal/guards";

interface HiddenRow {
  row: string;
  hidden: true;
}

interface HiddenColumn {
  column: string;
  hidden: true;
}

interface IndexRun {
  first: number;
  last: number;
}

/** The indexes whose SheetJS `!rows` or `!cols` entry says hidden, as runs of consecutive indexes; a gap in a sparse list is shown. */
export function hiddenRuns(entries: unknown): IndexRun[] {
  if (!Array.isArray(entries)) return [];
  const hidden = entries.flatMap((entry: unknown, index) => (isRecord(entry) && entry["hidden"] === true ? [index] : []));
  return hidden.reduce<IndexRun[]>((runs, index) => {
    const previous = runs.at(-1);
    if (previous?.last === index - 1) return [...runs.slice(0, -1), { first: previous.first, last: index }];
    return runs.concat([{ first: index, last: index }]);
  }, []);
}

const spanName = ({ first, last }: IndexRun, name: (index: number) => string): string => (first === last ? name(first) : `${name(first)}:${name(last)}`);

const rowName = (index: number): string => String(index + 1);

/** The `rows` and `columns` entries hiding what the SheetJS worksheet `sheet` hides; neither field when it hides nothing. */
export function hiddenAxesOf(sheet: Record<string, unknown>): { rows?: HiddenRow[]; columns?: HiddenColumn[] } {
  const rows = hiddenRuns(sheet["!rows"]).map((run): HiddenRow => ({ row: spanName(run, rowName), hidden: true }));
  const columns = hiddenRuns(sheet["!cols"]).map((run): HiddenColumn => ({ column: spanName(run, indexToColumn), hidden: true }));
  return { ...(rows.length === 0 ? {} : { rows }), ...(columns.length === 0 ? {} : { columns }) };
}

/** How an axis's entries name a span and its size. */
interface EntryForm {
  key: "row" | "column";
  size: "height" | "width";
  name: (index: number) => string;
}

const ROW_ENTRY: EntryForm = { key: "row", size: "height", name: rowName };
const COLUMN_ENTRY: EntryForm = { key: "column", size: "width", name: indexToColumn };

/** An entry's outline parts: its level when in a group, collapsed when set. */
const outlineEntryParts = ({ level, collapsed }: AxisSpan): { level?: number; collapsed?: true } => ({
  ...(level === undefined ? {} : { level }),
  ...(collapsed === true ? { collapsed } : {}),
});

/** The entries writing `spans` (sorted and disjoint, from the sheet's layout) in `form`: a span's size and hidden flag. */
const entriesOf = (spans: readonly AxisSpan[], form: EntryForm): Record<string, unknown>[] =>
  spans.flatMap((span) => {
    const { first, last, size, hidden } = span;
    const parts = { ...(size === undefined ? {} : { [form.size]: size }), ...(hidden === true ? { hidden } : {}), ...outlineEntryParts(span) };
    return Object.keys(parts).length === 0 ? [] : [{ [form.key]: spanName({ first, last }, form.name), ...parts }];
  });

/** The `rows` entries writing `spans`: a span's height and hidden flag. */
export const rowEntriesOf = (spans: readonly AxisSpan[]): Record<string, unknown>[] => entriesOf(spans, ROW_ENTRY);

/** The `columns` entries writing `spans`: a span's width and hidden flag. */
export const columnEntriesOf = (spans: readonly AxisSpan[]): Record<string, unknown>[] => entriesOf(spans, COLUMN_ENTRY);

/** The pieces of `span` around the sorted indexes `shown` inside it: those indexes no longer hidden, a size kept. */
function splitAround(span: AxisSpan, shown: readonly number[]): AxisSpan[] {
  const { size } = span;
  const sized = size === undefined ? {} : { size };
  const cuts = [span.first - 1, ...shown, span.last + 1];
  const hiddenPieces = cuts.slice(1).flatMap((cut, index): AxisSpan[] => {
    const first = (cuts[index] ?? cut) + 1;
    return first <= cut - 1 ? [{ ...span, first, last: cut - 1 }] : [];
  });
  return [...hiddenPieces, ...shown.map((index): AxisSpan => ({ first: index, last: index, ...sized }))].toSorted((a, b) => a.first - b.first);
}

/** `spans` (sorted, disjoint) with the sorted indexes `rows` shown, in one pass over both. */
export function withRowsShown(spans: readonly AxisSpan[], rows: readonly number[]): AxisSpan[] {
  const at = { next: 0 };
  return spans.flatMap((span) => {
    while ((rows[at.next] ?? Infinity) < span.first) at.next += 1;
    const start = at.next;
    while ((rows[at.next] ?? Infinity) <= span.last) at.next += 1;
    const inside = rows.slice(start, at.next);
    return span.hidden === true && inside.length > 0 ? splitAround(span, inside) : [span];
  });
}
