// Wrapping chosen cells' text, in a table rendered with sheetHeadings' ids, in a span of their own. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { cellIdOf } from "./sheetHeadings";

const CELL = /<td([^>]*)>([\s\S]*?)<\/td>/g;
const ID_ATTRIBUTE = /(?:^|\s)id="([^"]*)"/;
// A SPARKLINE cell's content is its chart (sparklineCells.ts), which text styles do not turn or strike. The opening quote
// keeps a cell's text out: SheetJS writes a `"` inside an attribute's value as `&quot;`.
const SPARKLINE_ATTRIBUTE = /\sdata-sparkline="/;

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
    const id = SPARKLINE_ATTRIBUTE.test(attributes) ? undefined : ID_ATTRIBUTE.exec(attributes)?.[1];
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
