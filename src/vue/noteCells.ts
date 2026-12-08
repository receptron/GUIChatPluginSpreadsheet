// The noted cells of the rendered sheet: each gets `data-note`, which draws its corner mark, and a
// tooltip with its note. An error cell keeps its error tooltip and the note follows it. Pure.

import type { CellNote } from "../core/cellNotes";
import { escapeHtml } from "./htmlText";
import { cellIdOf, TABLE_ID } from "./sheetHeadings";

export const NOTE_ATTRIBUTE = "data-note";

// A data cell's opening tag, its id captured; attribute values are escaped, so `>` only closes the tag.
const CELL_TAG = new RegExp(`<td\\b[^>]*\\bid="(${TABLE_ID}-[A-Z]+[1-9]\\d*)"[^>]*>`, "g");
const TITLE = /\btitle="([^"]*)"/;

/** A note as its tooltip reads: the author on the first line, as Excel shows a note, then the text. */
export const noteText = (note: CellNote): string => (note.author === undefined || note.author === "" ? note.text : `${note.author}:\n${note.text}`);

/** Each note's tooltip text by the id of its cell in the rendered table. */
export const noteTexts = (notes: readonly CellNote[]): ReadonlyMap<string, string> => new Map(notes.map((note) => [cellIdOf(note), noteText(note)]));

/** A cell's opening tag with the note on it. */
function notedTag(tag: string, text: string): string {
  const escaped = escapeHtml(text);
  const title = TITLE.exec(tag);
  // Replaced through functions: a `$` in the text is not a replacement pattern.
  const titled = title ? tag.replace(TITLE, () => `title="${title[1]}\n\n${escaped}"`) : tag.replace(/>$/, () => ` title="${escaped}">`);
  return titled.replace(/^<td\b/, `<td ${NOTE_ATTRIBUTE}=""`);
}

/** `html`, a table rendered with sheetHeadings' ids, with each noted cell marked. A note on a cell the table does not have changes nothing. */
export function withNoteMarks(html: string, texts: ReadonlyMap<string, string>): string {
  if (texts.size === 0) return html;
  return html.replace(CELL_TAG, (tag, id: string) => {
    const text = texts.get(id);
    return text === undefined ? tag : notedTag(tag, text);
  });
}
