// Elements of a package part's XML, found by name. Sound for well-formed XML: comments, CDATA sections and
// processing instructions are dropped first, so every "<" left starts a tag; and a quoted attribute value,
// which may hold ">", is read whole. Elements looked up by name must not nest in themselves. Pure.

const NOT_MARKUP = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>/g;

// A start tag's attributes: anything but a quote or ">", a quoted value, or a "/" that does not close the tag.
const ATTRIBUTES = `((?:[^>"'/]|"[^"]*"|'[^']*'|/(?!>))*)`;

// A namespace prefix: any name characters (XML allows "-", "." and letters beyond ASCII), then ":".
const PREFIX = `(?:[^\\s<>/:"'=!?]+:)?`;

/** `xml` without its comments, CDATA sections and processing instructions. Stripped again until nothing changes,
 *  so malformed text such as `<!<!---->--` cannot leave a comment opener behind; one pass suffices for well-formed XML. */
export function markupOf(xml: string): string {
  let markup = xml;
  let previous = "";
  while (markup !== previous) {
    previous = markup;
    markup = markup.replace(NOT_MARKUP, "");
  }
  return markup;
}

/** Each `name` element of `markup` (from `markupOf`), any namespace prefix: its attributes' text, and its
 *  content ("" when it closes itself). An element left unclosed is skipped. */
export function elementsOf(markup: string, name: string): { attributes: string; content: string }[] {
  const pattern = new RegExp(`<${PREFIX}${name}(?=[\\s/>])${ATTRIBUTES}(?:/>|>([\\s\\S]*?)</${PREFIX}${name}\\s*>)`, "g");
  return [...markup.matchAll(pattern)].map(([, attributes = "", content = ""]) => ({ attributes, content }));
}
