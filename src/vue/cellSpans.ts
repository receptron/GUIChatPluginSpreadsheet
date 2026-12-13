// Wrapping chosen cells' text, in a table rendered with sheetHeadings' ids, in a span of their own. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { cellIdOf } from "./sheetHeadings";

/** A data cell of a rendered table: its attributes and its content. A value is read to its closing quote, since SheetJS writes a
 *  line break in a cell's `data-v` as a raw `<br/>`. */
export const CELL = /<td((?:\s+[^\s"'>/=]+(?:="[^"]*")?)*)\s*>([\s\S]*?)<\/td>/g;
// A tag's attributes one whole at a time: SheetJS writes a `"` inside a value as `&quot;`, so a value ends at the next quote.
const ATTRIBUTE = /\s([\w-]+)(?:="([^"]*)")?/g;

/** A tag's attributes by name, each read whole so no cell text can pass for one. */
export const tagAttributes = (attributes: string): ReadonlyMap<string, string> =>
  new Map([...attributes.matchAll(ATTRIBUTE)].map(([, name = "", value = ""]) => [name, value]));

/** A cell's id; none for a SPARKLINE chart (sparklineCells.ts), which text styles do not turn or strike. */
function textCellId(attributes: string): string | undefined {
  const read = tagAttributes(attributes);
  return read.has("data-sparkline") ? undefined : read.get("id");
}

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

/** `html` with each cell in `openings` (its id to a span's opening tag) holding its content inside that span. */
export function withCellSpans(html: string, openings: ReadonlyMap<string, string>): string {
  if (openings.size === 0) return html;
  return html.replace(CELL, (whole, attributes: string, content: string) => {
    const id = textCellId(attributes);
    const opening = id === undefined ? undefined : openings.get(id);
    if (opening === undefined || content === "") return whole;
    return `<td${attributes}>${opening}${content}</span></td>`;
  });
}
