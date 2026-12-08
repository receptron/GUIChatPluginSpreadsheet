// The noted cells of the rendered sheet: each gets `data-note`, which draws its corner mark, and a
// tooltip with its note. An error cell keeps its error tooltip and the note follows it. Pure.

import type { CellNote } from "../core/cellNotes";
import { withMarkedCells } from "./markedCells";
import { cellIdOf } from "./sheetHeadings";

export const NOTE_ATTRIBUTE = "data-note";

/** A note as its tooltip reads: the author on the first line, as Excel shows a note, then the text. */
export const noteText = (note: CellNote): string => (note.author === undefined || note.author === "" ? note.text : `${note.author}:\n${note.text}`);

/** Each note's tooltip text by the id of its cell in the rendered table. */
export const noteTexts = (notes: readonly CellNote[]): ReadonlyMap<string, string> => new Map(notes.map((note) => [cellIdOf(note), noteText(note)]));

/** `html`, a table rendered with sheetHeadings' ids, with each noted cell marked. A note on a cell the table does not have changes nothing. */
export const withNoteMarks = (html: string, texts: ReadonlyMap<string, string>): string => withMarkedCells(html, NOTE_ATTRIBUTE, texts);
