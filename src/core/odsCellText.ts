// The text of an .ods text cell, from the markup inside its <table:table-cell>, read as LibreOffice reads it
// back: paragraphs joined by line breaks, spaces kept where written (SheetJS trims them, so "Hello " loses its
// space and a lone space is an empty cell), <text:s> as that many spaces, tabs and line breaks. Pure.

import { decodedXml } from "./xlsxDataTableImport";

/** The longest text an Excel cell holds; a space run is never written longer, so a malformed count cannot blow up. */
const MAX_CELL_TEXT = 32767;
const NOTE = /<office:annotation\b[\s\S]*?<\/office:annotation>|<office:annotation\b[^>]*\/>/g;
const PARAGRAPH = /<text:(p|h)\b[^>]*?(?:\/>|>([\s\S]*?)<\/text:\1>)/g;
const WRITTEN_SPACE = /[\t\r\n ]+/g;
const SPACES = /<text:s\b([^>]*?)\/?>/g;
const SPACE_COUNT = /\bc\s*=\s*["'](\d+)["']/;
const TAB = /<text:tab\b[^>]*\/?>/g;
const LINE_BREAK = /<text:line-break\b[^>]*\/?>/g;
const ANY_TAG = /<[^>]*>/g;

/** The spaces a <text:s> stands for: its count, one when it has none. */
function spaces(attributes: string): string {
  const count = Number.parseInt(SPACE_COUNT.exec(attributes)?.[1] ?? "1", 10);
  return " ".repeat(Math.min(Math.max(count, 1), MAX_CELL_TEXT));
}

/** One paragraph's text: written whitespace as one space, then the space, tab and break elements, other markup dropped. */
const paragraphText = (markup: string): string =>
  decodedXml(
    markup
      .replace(WRITTEN_SPACE, " ")
      .replace(SPACES, (_, attributes: string) => spaces(attributes))
      .replace(TAB, "\t")
      .replace(LINE_BREAK, "\n")
      .replace(ANY_TAG, ""),
  );

/** The text the markup inside a cell holds, a note on the cell left out. */
export function odsCellText(markup: string): string {
  const paragraphs = [...markup.replace(NOTE, "").matchAll(PARAGRAPH)].map(([, , inner = ""]) => paragraphText(inner));
  return paragraphs.join("\n").slice(0, MAX_CELL_TEXT);
}
