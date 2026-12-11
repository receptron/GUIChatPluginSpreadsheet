// Elements of an XML text found by a scan that stays linear on malformed input: a lazy "anything up to the
// closing tag" pattern, or a search for it from each opening tag, rescans the rest of the text from every opening
// tag left unclosed, so every closing tag is found in one pass first. Pure.

import { unmetered, type WorkMeter } from "../engine/workMeter";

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
const OPENING_TAG_REST = String.raw`(?=[\s/>])((?:\s+[^\s=<>/"']+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>`;

// A namespace prefix of any name characters, then ":".
export const PREFIX = String.raw`(?:[^\s<>/:"'=!?]+:)?`;

/** A closing tag's place: where it starts and where it ends, XML allowing whitespace before its `>`. */
type Closing = readonly [start: number, end: number];

/** Each closing tag of a name matching `names`, by name, in order: one pass over `text`. */
function closingTags(text: string, names: string, meter: WorkMeter): Map<string, Closing[]> {
  const byName = new Map<string, Closing[]>();
  meter(text.length);
  for (const match of text.matchAll(new RegExp(`</(${names})\\s*>`, "g"))) {
    const name = match[1] ?? "";
    const closing: Closing = [match.index, match.index + match[0].length];
    const places = byName.get(name);
    if (places === undefined) byName.set(name, [closing]);
    else places.push(closing);
  }
  return byName;
}

/** Finds, for each name, the first closing tag at or after a place; places asked for a name only move forward.
 *  `meter` is told each closing tag passed over, and each look. */
function closingFinder(text: string, names: string, meter: WorkMeter): (name: string, from: number) => Closing | undefined {
  const byName = closingTags(text, names, meter);
  const next = new Map<string, number>();
  return (name, from) => {
    const places = byName.get(name) ?? [];
    const first = next.get(name) ?? 0;
    let index = first;
    while (index < places.length && (places[index]?.[0] ?? 0) < from) index += 1;
    meter(index - first + 1);
    next.set(name, index);
    return places[index];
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
 *  characters each search moves over and the closing tags passed: in all, a few times the text's length. */
export function xmlElements(text: string, names: string, meter: WorkMeter = unmetered): XmlElement[] {
  const opening = new RegExp(`<(${names})${OPENING_TAG_REST}`, "g");
  const closingAfter = closingFinder(text, names, meter);
  const found: XmlElement[] = [];
  for (let match = nextOpening(text, opening, meter); match !== null; match = nextOpening(text, opening, meter)) {
    const [whole, name = "", attributes = "", slash = ""] = match;
    const start = match.index;
    const contentStart = start + whole.length;
    const [contentEnd, end] = slash === "/" ? [contentStart, contentStart] : (closingAfter(name, contentStart) ?? [-1, -1]);
    if (contentEnd < 0) continue;
    found.push({ name, attributes, start, end, contentStart, contentEnd });
    opening.lastIndex = end;
  }
  return found;
}

/** Each `name` element of `markup` (from `plainXmlMarkup`), under any namespace prefix: its attributes' text and content. */
export function elementsOf(markup: string, name: string, meter: WorkMeter = unmetered): { attributes: string; content: string }[] {
  return xmlElements(markup, `${PREFIX}${name}`, meter).map(({ attributes, contentStart, contentEnd }) => ({
    attributes,
    content: markup.slice(contentStart, contentEnd),
  }));
}
