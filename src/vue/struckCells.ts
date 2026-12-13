// CSS draws all of an element's lines in one style, so a cell with a double underline and strike-through draws its
// strike-through on a span inside it, which keeps that line single under the cell's double underline. Pure.

import { readCellStyle, type CellStyle } from "../core/cellStyle";
import { byCellId, withCellSpans } from "./cellSpans";

const STRUCK_OPENING = '<span class="ss-struck" style="text-decoration-line:line-through;text-decoration-style:solid">';

/** Whether a style's strike-through is drawn inside the cell rather than on it. */
export const strikesInside = (style: CellStyle): boolean => style.underline === "double" && style.strike === true;

/** `html` inside a strike-through span of its own. */
export const struckHtml = (html: string): string => `${STRUCK_OPENING}${html}</span>`;

/** Each stored cell whose strike-through is drawn inside it, by its id in the rendered table, but those `drawnElsewhere` has. */
export function cellStrikes(stored: readonly (readonly unknown[])[], drawnElsewhere: ReadonlyMap<string, unknown> = new Map()): ReadonlyMap<string, string> {
  const strikes = byCellId(stored, (cell) => {
    const { style } = readCellStyle(cell["s"]);
    return style !== null && strikesInside(style) ? STRUCK_OPENING : null;
  });
  return new Map([...strikes].filter(([id]) => !drawnElsewhere.has(id)));
}

/** `html`, a table rendered with sheetHeadings' ids, with each struck cell's text inside its strike-through span. */
export const withStruckText = (html: string, strikes: ReadonlyMap<string, string>): string => withCellSpans(html, strikes);
