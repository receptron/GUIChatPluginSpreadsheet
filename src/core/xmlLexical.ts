// An XML text reduced to elements, attributes and escaped text before it is scanned for elements: comments and
// processing instructions left out, and CDATA sections written as escaped text, so markup inside none of them is
// read as markup. One pass; a section never closed, and all after it, kept as written. Pure.

import { unmetered, type WorkMeter } from "agentcalc/internal/workMeter";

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

/** The next section starting at or after `from`, the search's reach told to `meter`; null when none starts. */
function nextSection(text: string, starts: RegExp, from: number, meter: WorkMeter): { index: number; section: Section } | null {
  starts.lastIndex = from;
  const found = starts.exec(text);
  meter((found === null ? text.length : starts.lastIndex) - from);
  const section = SECTIONS.find(({ start }) => start === found?.[0]);
  return found === null || section === undefined ? null : { index: found.index, section };
}

/** `text` with comments and processing instructions left out and CDATA sections escaped, in one pass from the start.
 *  `meter` is told each search's reach: in all, never more than the text's length. */
export function plainXmlMarkup(text: string, meter: WorkMeter = unmetered): string {
  const kept: string[] = [];
  const at = { from: 0 };
  const starts = new RegExp(SECTION_START.source, "g");
  for (let found = nextSection(text, starts, 0, meter); found !== null; found = nextSection(text, starts, at.from, meter)) {
    const { index, section } = found;
    const contentStart = index + section.start.length;
    const contentEnd = text.indexOf(section.end, contentStart);
    meter((contentEnd < 0 ? text.length : contentEnd + section.end.length) - contentStart);
    if (contentEnd < 0) break;
    kept.push(text.slice(at.from, index), section.written(text.slice(contentStart, contentEnd)));
    at.from = contentEnd + section.end.length;
  }
  kept.push(text.slice(at.from));
  return kept.join("");
}
