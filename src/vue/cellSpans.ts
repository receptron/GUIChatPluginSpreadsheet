// Wrapping chosen cells' text, in a table rendered with sheetHeadings' ids, in a span of their own. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { cellIdOf } from "./sheetHeadings";

const CELL = /<td([^>]*)>([\s\S]*?)<\/td>/g;
const ID_ATTRIBUTE = /(?:^|\s)id="([^"]*)"/;
// A tag's attributes one whole at a time: SheetJS writes a `"` inside a value as `&quot;`, so a value ends at the next quote.
const ATTRIBUTE = /\s([\w-]+)(?:="[^"]*")?/g;

/** Whether a cell's attributes mark a SPARKLINE chart (sparklineCells.ts), which text styles do not turn or strike. */
const isSparkline = (attributes: string): boolean => [...attributes.matchAll(ATTRIBUTE)].some(([, name]) => name === "data-sparkline");

/** What `pick` gives each stored cell, by the cell's id in the rendered table, for the cells it gives one. */
export function byCellId<T>(stored: readonly (readonly unknown[])[], pick: (cell: Record<string, unknown>) => T | null): ReadonlyMap<string, T> {
  const picked = stored.flatMap((row, rowIndex) =>
    row.flatMap((cell, col): [string, T][] => {
      const value = isRecord(cell) ? pick(cell) : null;
      return value === null ? [] : [[cellIdOf({ row: rowIndex, col }), value]];
    }),
  );
  return new Map(picked);
}

/** `html` with each cell's content replaced by what `replace` gives for its id and content; null keeps it. */
export function withCellContent(html: string, replace: (id: string, content: string) => string | null): string {
  return html.replace(CELL, (whole, attributes: string, content: string) => {
    const id = isSparkline(attributes) ? undefined : ID_ATTRIBUTE.exec(attributes)?.[1];
    const replaced = id === undefined ? null : replace(id, content);
    return replaced === null ? whole : `<td${attributes}>${replaced}</td>`;
  });
}

/** `html` with each cell in `openings` (its id to a span's opening tag) holding its content inside that span. */
export function withCellSpans(html: string, openings: ReadonlyMap<string, string>): string {
  if (openings.size === 0) return html;
  return withCellContent(html, (id, content) => {
    const opening = openings.get(id);
    return opening === undefined || content === "" ? null : `${opening}${content}</span>`;
  });
}
