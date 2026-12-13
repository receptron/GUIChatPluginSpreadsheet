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

/** What `pick` gives each stored cell (and its place), by the cell's id in the rendered table, for the cells it gives one. */
export function byCellId<T>(
  stored: readonly (readonly unknown[])[],
  pick: (cell: Record<string, unknown>, place: { row: number; col: number }) => T | null,
): ReadonlyMap<string, T> {
  const picked = stored.flatMap((row, rowIndex) =>
    row.flatMap((cell, col): [string, T][] => {
      const value = isRecord(cell) ? pick(cell, { row: rowIndex, col }) : null;
      return value === null ? [] : [[cellIdOf({ row: rowIndex, col }), value]];
    }),
  );
  return new Map(picked);
}

/** Each text cell's content in `html`, by its id. */
export function cellContents(html: string): ReadonlyMap<string, string> {
  const read = [...html.matchAll(CELL)].flatMap(([, attributes = "", content = ""]): [string, string][] => {
    const id = textCellId(attributes);
    return id === undefined ? [] : [[id, content]];
  });
  return new Map(read);
}

/** `html` with each cell's content replaced by what `replace` gives for its id and content; null keeps it. */
export function withCellContent(html: string, replace: (id: string, content: string) => string | null): string {
  return html.replace(CELL, (whole, attributes: string, content: string) => {
    const id = textCellId(attributes);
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
