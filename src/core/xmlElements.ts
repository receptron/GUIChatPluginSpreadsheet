// Elements of an XML text found by a scan that stays linear on malformed input: a lazy "anything up to the
// closing tag" pattern rescans the rest of the text from every opening tag left unclosed. Pure.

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

/** Each element whose qualified name matches `names` (a pattern source), in order, an element's content skipped
 *  once found; an element never closed is left out, and so is each later one of its name. */
export function xmlElements(text: string, names: string): XmlElement[] {
  const opening = new RegExp(`<(${names})${OPENING_TAG_REST}`, "g");
  const unclosed = new Set<string>();
  const found: XmlElement[] = [];
  for (let match = opening.exec(text); match !== null; match = opening.exec(text)) {
    const [whole, name = "", attributes = "", slash = ""] = match;
    const contentStart = match.index + whole.length;
    const closing = `</${name}>`;
    const contentEnd = slash === "/" || unclosed.has(name) ? -1 : text.indexOf(closing, contentStart);
    const start = match.index;
    if (slash === "/") found.push({ name, attributes, start, end: contentStart, contentStart, contentEnd: contentStart });
    else if (contentEnd < 0) unclosed.add(name);
    else {
      found.push({ name, attributes, start, end: contentEnd + closing.length, contentStart, contentEnd });
      opening.lastIndex = contentEnd + closing.length;
    }
  }
  return found;
}
