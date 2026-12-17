// Elements of an XML text found by a scan that stays linear on malformed input: a lazy "anything up to the
// closing tag" pattern, or a search for it from each opening tag, rescans the rest of the text from every opening
// tag left unclosed, so every closing tag is found in one pass first. Pure.

import { unmetered, type WorkMeter } from "agentcalc/internal/workMeter";

/** One element: its name and attribute text, where it starts and ends in the text, and where its content does. */
export interface XmlElement {
  name: string;
  attributes: string;
  start: number;
  end: number;
  contentStart: number;
  contentEnd: number;
}

// The rest of an opening tag: attributes (a name of any name characters, XML allowing letters beyond ASCII; a value
// holds no `<`, as XML requires), then `>` or `/>`.
export const OPENING_TAG_REST = String.raw`(?=[\s/>])((?:\s+[^\s=<>/"']+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>`;

// A namespace prefix of any name characters, then ":".
export const PREFIX = String.raw`(?:[^\s<>/:"'=!?]+:)?`;

/** A closing tag's place: where it starts and where it ends, XML allowing whitespace before its `>`. */
type Closing = readonly [start: number, end: number];

/** The closing tags of names matching `names`, read in one pass over `text` only as far as a look needs: each read
 *  tag kept by name, in order. `meter` is told the characters the pass moves over. */
function closingTags(text: string, names: string, meter: WorkMeter): { byName: Map<string, Closing[]>; readOne: () => boolean } {
  const byName = new Map<string, Closing[]>();
  const pattern = new RegExp(`</(${names})\\s*>`, "g");
  const readOne = (): boolean => {
    const from = pattern.lastIndex;
    const match = pattern.exec(text);
    meter((match === null ? text.length : pattern.lastIndex) - from);
    if (match === null) return false;
    const closing: Closing = [match.index, match.index + match[0].length];
    const places = byName.get(match[1] ?? "");
    if (places === undefined) byName.set(match[1] ?? "", [closing]);
    else places.push(closing);
    return true;
  };
  return { byName, readOne };
}

/** Finds, for each name, the first closing tag at or after a place; places asked for a name only move forward.
 *  `meter` is told each closing tag passed over, and each look. */
function closingFinder(text: string, names: string, meter: WorkMeter): (name: string, from: number) => Closing | undefined {
  const { byName, readOne } = closingTags(text, names, meter);
  const next = new Map<string, number>();
  const read = { more: true };
  return (name, from) => {
    const first = next.get(name) ?? 0;
    let index = first;
    for (;;) {
      const places = byName.get(name) ?? [];
      while (index < places.length && (places[index]?.[0] ?? 0) < from) index += 1;
      if (index < places.length || !read.more) break;
      read.more = readOne();
    }
    meter(index - first + 1);
    next.set(name, index);
    return byName.get(name)?.[index];
  };
}

/** The next opening tag from the pattern's place on, how far the search moved told to `meter`. */
function nextOpening(text: string, opening: RegExp, meter: WorkMeter): RegExpExecArray | null {
  const from = opening.lastIndex;
  const match = opening.exec(text);
  meter((match === null ? text.length : opening.lastIndex) - from);
  return match;
}

/** Each element whose qualified name matches `names` (a pattern source), in order, an element's content skipped
 *  once found; an element never closed is left out, and so is each later one of its name. `meter` is told the
 *  characters each search moves over and the closing tags passed: in all, a few times the text's length. The scan
 *  stops once `most` elements are found, so a reader keeping a limited number reads no further than it needs. */
export function xmlElements(text: string, names: string, meter: WorkMeter = unmetered, most = Number.POSITIVE_INFINITY): XmlElement[] {
  const opening = new RegExp(`<(${names})${OPENING_TAG_REST}`, "g");
  const closingAfter = closingFinder(text, names, meter);
  const found: XmlElement[] = [];
  if (most < 1) return found;
  for (let match = nextOpening(text, opening, meter); match !== null; match = nextOpening(text, opening, meter)) {
    const [whole, name = "", attributes = "", slash = ""] = match;
    const start = match.index;
    const contentStart = start + whole.length;
    const [contentEnd, end] = slash === "/" ? [contentStart, contentStart] : (closingAfter(name, contentStart) ?? [-1, -1]);
    if (contentEnd < 0) continue;
    found.push({ name, attributes, start, end, contentStart, contentEnd });
    if (found.length >= most) break;
    opening.lastIndex = end;
  }
  return found;
}

/** Each `name` element of `markup` (from `plainXmlMarkup`), under any namespace prefix: its attributes' text and
 *  content; at most `most`. */
export function elementsOf(
  markup: string,
  name: string,
  meter: WorkMeter = unmetered,
  most = Number.POSITIVE_INFINITY,
): { attributes: string; content: string }[] {
  return xmlElements(markup, `${PREFIX}${name}`, meter, most).map(({ attributes, contentStart, contentEnd }) => ({
    attributes,
    content: markup.slice(contentStart, contentEnd),
  }));
}

/** The first `limit` `name` elements of `markup`, read no further than the one past them. */
export const elementsUpTo = (markup: string, name: string, limit: number, meter: WorkMeter = unmetered): { attributes: string; content: string }[] =>
  elementsOf(markup, name, meter, limit + 1).slice(0, limit);

/** The first `name` element of `markup`, read no further. */
export const firstElementOf = (markup: string, name: string, meter: WorkMeter = unmetered): { attributes: string; content: string } | undefined =>
  elementsOf(markup, name, meter, 1)[0];
