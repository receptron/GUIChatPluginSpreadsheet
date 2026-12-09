// The rows and columns an opened .xlsx hides, as the sheet's `rows` and `columns` entries (sheetLayout.ts); SheetJS's widths and heights do not come back as the pixels written, so they are not read.

import { indexToColumn } from "../engine/parser";
import { isRecord } from "../engine/guards";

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
    return [...runs, { first: index, last: index }];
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
