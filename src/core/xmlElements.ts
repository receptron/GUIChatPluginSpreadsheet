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

// The rest of an opening tag: attributes (a value holds no `<`, as XML requires), then `>` or `/>`.
const OPENING_TAG_REST = String.raw`(?=[\s/>])((?:\s+[\w.:-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>`;

/** An opening or self-closing tag: its name, its attribute text, and where it starts in the text. */
export interface XmlOpeningTag {
  name: string;
  attributes: string;
  start: number;
}

/** Each opening or self-closing tag whose qualified name matches `names` (a pattern source), in order, whether or
 *  not it is closed; a tag whose attributes are not well formed is left out. */
export function openingTags(text: string, names: string): XmlOpeningTag[] {
  return [...text.matchAll(new RegExp(`<(${names})${OPENING_TAG_REST}`, "g"))].map(({ 1: name = "", 2: attributes = "", index }) => ({
    name,
    attributes,
    start: index,
  }));
}

/** Where each closing tag of a name matching `names` starts, by name, in order: one pass over `text`. */
function closingTags(text: string, names: string): Map<string, number[]> {
  const byName = new Map<string, number[]>();
  for (const match of text.matchAll(new RegExp(`</(${names})>`, "g"))) {
    const name = match[1] ?? "";
    const places = byName.get(name);
    if (places === undefined) byName.set(name, [match.index]);
    else places.push(match.index);
  }
  return byName;
}

/** Finds, for each name, the first closing tag at or after a place; places asked for a name only move forward. */
function closingFinder(text: string, names: string): (name: string, from: number) => number {
  const byName = closingTags(text, names);
  const next = new Map<string, number>();
  return (name, from) => {
    const places = byName.get(name) ?? [];
    let index = next.get(name) ?? 0;
    while (index < places.length && (places[index] ?? 0) < from) index += 1;
    next.set(name, index);
    return places[index] ?? -1;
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
    const contentEnd = slash === "/" ? contentStart : closingAfter(name, contentStart);
    if (contentEnd < 0) continue;
    const end = slash === "/" ? contentStart : contentEnd + `</${name}>`.length;
    found.push({ name, attributes, start, end, contentStart, contentEnd });
    opening.lastIndex = end;
  }
  return found;
}
