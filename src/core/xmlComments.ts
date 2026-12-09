// XML comments taken out of a text before it is scanned for elements, so markup inside one is not read. Pure.

const COMMENT_START = "<!--";
const COMMENT_END = "-->";

/** `text` with each closed comment left out, in one pass from the start; a comment never closed is kept as text. */
export function withoutXmlComments(text: string): string {
  const kept: string[] = [];
  const at = { from: 0, start: text.indexOf(COMMENT_START) };
  const endOf = (start: number): number => text.indexOf(COMMENT_END, start + COMMENT_START.length);
  while (at.start >= 0 && endOf(at.start) >= 0) {
    kept.push(text.slice(at.from, at.start));
    at.from = endOf(at.start) + COMMENT_END.length;
    at.start = text.indexOf(COMMENT_START, at.from);
  }
  kept.push(text.slice(at.from));
  return kept.join("");
}
