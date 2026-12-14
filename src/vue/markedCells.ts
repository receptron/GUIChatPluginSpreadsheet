// Cells of the rendered table marked by an attribute, with a line added to their tooltip: a note, or the
// reason a value breaks its validation. A tooltip already there (an error cell's) keeps its text and the
// line follows it. Pure.

import { CELL_OPENING, openingTag, tagAttributes } from "./cellTags";
import { escapeHtml } from "./htmlText";

/** A cell's opening tag with `attribute` first on it and `text` in its tooltip, after any tooltip already there. */
function markedTag(attributes: ReadonlyMap<string, string>, attribute: string, text: string): string {
  const escaped = escapeHtml(text);
  const title = attributes.get("title");
  const marked = new Map([[attribute, ""], ...attributes]);
  marked.set("title", title === undefined ? escaped : `${title}\n\n${escaped}`);
  return openingTag(marked);
}

/** `html`, a table rendered with sheetHeadings' ids, with each cell in `texts` (by id) marked. A cell the table does not have changes nothing. */
export function withMarkedCells(html: string, attribute: string, texts: ReadonlyMap<string, string>): string {
  if (texts.size === 0) return html;
  return html.replace(CELL_OPENING, (tag, attributes: string) => {
    const read = tagAttributes(attributes);
    const id = read.get("id");
    const text = id === undefined ? undefined : texts.get(id);
    return text === undefined ? tag : markedTag(read, attribute, text);
  });
}
