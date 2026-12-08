// Cells of the rendered table marked by an attribute, with a line added to their tooltip: a note, or the
// reason a value breaks its validation. A tooltip already there (an error cell's) keeps its text and the
// line follows it. Pure.

import { escapeHtml } from "./htmlText";
import { TABLE_ID } from "./sheetHeadings";

// A data cell's opening tag, its id captured; attribute values are escaped, so `>` only closes the tag.
const CELL_TAG = new RegExp(`<td\\b[^>]*\\bid="(${TABLE_ID}-[A-Z]+[1-9]\\d*)"[^>]*>`, "g");
const TITLE = /\btitle="([^"]*)"/;

/** A cell's opening tag with `attribute` on it and `text` in its tooltip. */
function markedTag(tag: string, attribute: string, text: string): string {
  const escaped = escapeHtml(text);
  const title = TITLE.exec(tag);
  // Replaced through functions: a `$` in the text is not a replacement pattern.
  const titled = title ? tag.replace(TITLE, () => `title="${title[1]}\n\n${escaped}"`) : tag.replace(/>$/, () => ` title="${escaped}">`);
  return titled.replace(/^<td\b/, `<td ${attribute}=""`);
}

/** `html`, a table rendered with sheetHeadings' ids, with each cell in `texts` (by id) marked. A cell the table does not have changes nothing. */
export function withMarkedCells(html: string, attribute: string, texts: ReadonlyMap<string, string>): string {
  if (texts.size === 0) return html;
  return html.replace(CELL_TAG, (tag, id: string) => {
    const text = texts.get(id);
    return text === undefined ? tag : markedTag(tag, attribute, text);
  });
}
