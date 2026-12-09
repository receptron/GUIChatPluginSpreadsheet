// An XML text reduced to elements, attributes and escaped text before it is scanned for elements: comments and
// processing instructions left out, and CDATA sections written as escaped text, so markup inside none of them is
// read as markup. One pass; a section never closed, and all after it, kept as written. Also XML's references
// decoded, and an element's attributes read. Pure.

interface Section {
  start: string;
  end: string;
  /** What the section's content becomes. */
  written: (content: string) => string;
}

const ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
const SECTIONS: readonly Section[] = [
  { start: "<!--", end: "-->", written: () => "" },
  { start: "<?", end: "?>", written: () => "" },
  { start: "<![CDATA[", end: "]]>", written: (content) => content.replace(/[&<>]/g, (character) => ESCAPES[character] ?? character) },
];
const SECTION_START = /<!--|<\?|<!\[CDATA\[/;

/** `text` with comments and processing instructions left out and CDATA sections escaped, in one pass from the start. */
export function plainXmlMarkup(text: string): string {
  const kept: string[] = [];
  const at = { from: 0 };
  const starts = new RegExp(SECTION_START.source, "g");
  for (let found = starts.exec(text); found !== null; found = starts.exec(text)) {
    const marker = found[0];
    const section = SECTIONS.find(({ start }) => start === marker);
    const contentStart = found.index + marker.length;
    const contentEnd = section === undefined ? -1 : text.indexOf(section.end, contentStart);
    if (section === undefined || contentEnd < 0) break;
    kept.push(text.slice(at.from, found.index), section.written(text.slice(contentStart, contentEnd)));
    at.from = contentEnd + section.end.length;
    starts.lastIndex = at.from;
  }
  kept.push(text.slice(at.from));
  return kept.join("");
}

const ENTITIES: Readonly<Record<string, string>> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const HEX = 16;
const ATTRIBUTE = /(?:[\w.-]+:)?([\w.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** A character reference's character (`&#38;`, `&#x26;`), or the reference itself when it names none. */
function referenced(entity: string, digits: string): string {
  const code = digits.startsWith("x") || digits.startsWith("X") ? Number.parseInt(digits.slice(1), HEX) : Number(digits);
  return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
}

/** `text` with XML's entity and character references replaced by what they stand for. */
export const decodedXml = (text: string): string =>
  text.replace(/&(?:amp|lt|gt|quot|apos|#(x[\da-fA-F]+|\d+));/gi, (entity, digits: string | undefined) =>
    digits === undefined ? (ENTITIES[entity] ?? entity) : referenced(entity, digits),
  );

/** An element's attributes, from the text after its name, by local name (`r:id` is `id`), values decoded. */
export function xmlAttributes(text: string): Map<string, string> {
  return new Map([...text.matchAll(ATTRIBUTE)].map(([, name = "", double, single]) => [name, decodedXml(double ?? single ?? "")]));
}
