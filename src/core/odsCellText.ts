// The text of an .ods text cell, from the markup inside its <table:table-cell>, read as LibreOffice reads it
// back: paragraphs joined by line breaks, spaces kept where written (SheetJS trims them, so "Hello " loses its
// space and a lone space is an empty cell), <text:s> as that many spaces, tabs and line breaks. Pure.

import { decodedXml } from "./xlsxDataTableImport";
import { xmlElements } from "./xmlElements";

/** The longest text an Excel cell holds; a space run is never written longer, so a malformed count cannot blow up. */
const MAX_CELL_TEXT = 32767;
const NOTE = "office:annotation";
const PARAGRAPH = "text:(?:p|h)";
const WRITTEN_SPACE = /[\t\r\n ]+/g;
const SPACE_COUNT = /\bc\s*=\s*["'](\d+)["']/;
// A tag, a `<` that opens none, or a run of text.
const PIECE = /<[^<>]*>|<|[^<]+/g;
const ELEMENT_NAME = /^<([^\s/>]*)/;

/** The spaces a <text:s> stands for: its count, one when it has none. */
function spaces(attributes: string): string {
  const count = Number.parseInt(SPACE_COUNT.exec(attributes)?.[1] ?? "1", 10);
  return " ".repeat(Math.min(Math.max(count, 1), MAX_CELL_TEXT));
}

/** What one tag stands for in a paragraph: spaces, a tab, a line break, or nothing. */
function tagText(tag: string): string {
  const name = ELEMENT_NAME.exec(tag)?.[1];
  if (name === "text:s") return spaces(tag);
  if (name === "text:tab") return "\t";
  return name === "text:line-break" ? "\n" : "";
}

/** One paragraph's text: written whitespace as one space, the space, tab and break elements, other markup dropped. */
const paragraphText = (markup: string): string =>
  [...markup.matchAll(PIECE)]
    .map(([piece]) => (piece.length > 1 && piece.startsWith("<") ? tagText(piece) : decodedXml(piece.replace(WRITTEN_SPACE, " "))))
    .join("");

/** `markup` with the notes on the cell left out. */
function withoutNotes(markup: string): string {
  const notes = xmlElements(markup, NOTE);
  const kept = notes.map((note, index) => markup.slice(notes[index - 1]?.end ?? 0, note.start));
  return [...kept, markup.slice(notes.at(-1)?.end ?? 0)].join("");
}

/** The text the markup inside a cell holds, a note on the cell left out. */
export function odsCellText(markup: string): string {
  const text = withoutNotes(markup);
  const paragraphs = xmlElements(text, PARAGRAPH).map(({ contentStart, contentEnd }) => paragraphText(text.slice(contentStart, contentEnd)));
  return paragraphs.join("\n").slice(0, MAX_CELL_TEXT);
}
