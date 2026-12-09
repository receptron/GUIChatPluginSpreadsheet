// An XML text reduced to elements, attributes and escaped text before it is scanned for elements: comments and
// processing instructions left out, and CDATA sections written as escaped text, so markup inside none of them is
// read as markup. One pass; a section never closed, and all after it, kept as written. Pure.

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
