// Elements of an XML text found by a scan that stays linear on malformed input: a lazy "anything up to the
// closing tag" pattern, or a search for it from each opening tag, rescans the rest of the text from every opening
// tag left unclosed, so every closing tag is found in one pass first. Pure.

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
const PREFIX = String.raw`(?:[^\s<>/:"'=!?]+:)?`;

/** A closing tag's place: where it starts and where it ends, XML allowing whitespace before its `>`. */
type Closing = readonly [start: number, end: number];

/** Each closing tag of a name matching `names`, by name, in order: one pass over `text`. */
function closingTags(text: string, names: string): Map<string, Closing[]> {
  const byName = new Map<string, Closing[]>();
  for (const match of text.matchAll(new RegExp(`</(${names})\\s*>`, "g"))) {
    const name = match[1] ?? "";
    const closing: Closing = [match.index, match.index + match[0].length];
    const places = byName.get(name);
    if (places === undefined) byName.set(name, [closing]);
    else places.push(closing);
  }
  return byName;
}

/** Finds, for each name, the first closing tag at or after a place; places asked for a name only move forward. */
function closingFinder(text: string, names: string): (name: string, from: number) => Closing | undefined {
  const byName = closingTags(text, names);
  const next = new Map<string, number>();
  return (name, from) => {
    const places = byName.get(name) ?? [];
    let index = next.get(name) ?? 0;
    while (index < places.length && (places[index]?.[0] ?? 0) < from) index += 1;
    next.set(name, index);
    return places[index];
  };
}

/** Each element whose qualified name matches `names` (a pattern source), in order, an element's content skipped
 *  once found; an element never closed is left out, and so is each later one of its name. */
export function xmlElements(text: string, names: string): XmlElement[] {
  const opening = new RegExp(`<(${names})${OPENING_TAG_REST}`, "g");
  const closingAfter = closingFinder(text, names);
  const found: XmlElement[] = [];
  for (let match = opening.exec(text); match !== null; match = opening.exec(text)) {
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
export function elementsOf(markup: string, name: string): { attributes: string; content: string }[] {
  return xmlElements(markup, `${PREFIX}${name}`).map(({ attributes, contentStart, contentEnd }) => ({
    attributes,
    content: markup.slice(contentStart, contentEnd),
  }));
}
