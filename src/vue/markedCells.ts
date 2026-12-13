// Cells of the rendered table marked by an attribute, with a line added to their tooltip: a note, or the
// reason a value breaks its validation. A tooltip already there (an error cell's) keeps its text and the
// line follows it. Pure.

import { CELL_OPENING, tagAttributes } from "./cellTags";
import { escapeHtml } from "./htmlText";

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
  return html.replace(CELL_OPENING, (tag, attributes: string) => {
    const id = tagAttributes(attributes).get("id");
    const text = id === undefined ? undefined : texts.get(id);
    return text === undefined ? tag : markedTag(tag, attribute, text);
  });
}
