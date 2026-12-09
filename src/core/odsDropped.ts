// What an .ods file holds that a workbook here cannot: found from the names of the package's parts, its
// manifest, and the markup of content.xml, so the reply can tell the agent what opening the file left behind.
// Pure; the order and the wording follow the .xlsx list (xlsxDropped.ts).

import { plainXmlMarkup } from "./xmlLexical";
import { xmlElements } from "./xmlElements";

const CONTENT = "content.xml";
const STYLE_MAP = "style:map";
const MANIFEST = "META-INF/manifest.xml";

/** Features recognised by a part of the package, or by the manifest naming one. */
const PART_FEATURES: readonly { feature: string; part?: RegExp; manifest?: RegExp }[] = [
  { feature: "charts", manifest: /media-type="application\/vnd\.oasis\.opendocument\.chart"/ },
  { feature: "images", part: /^Pictures\/./ },
  // A Basic library's own index (script-lb.xml) is written for every library, a module only when there is code.
  { feature: "macros", part: /^(?:Basic\/[^/]+\/(?!script-lb\.xml$)[^/]+\.xml|Scripts\/.+[^/])$/ },
];

/** Features recognised by an element or attribute in content.xml. */
const CONTENT_FEATURES: readonly { feature: string; markup: RegExp; maps?: RegExp }[] = [
  { feature: "pivot tables", markup: /<table:data-pilot-table\b/ },
  { feature: "comments and notes", markup: /<office:annotation\b/ },
  { feature: "links to other workbooks", markup: /<table:(?:table-source|dde-link)\b/ },
  { feature: "merged cells", markup: /\btable:number-(?:columns|rows)-spanned="(?:[2-9]|\d{2,})/ },
  // A number format's sections are `style:map`s too, on `value()`; a cell style's condition reads the cell.
  { feature: "conditional formatting", markup: /<calcext:conditional-formats?\b/, maps: /\bstyle:condition\s*=\s*["'](?:cell-content|is-true-formula)/ },
  { feature: "data validation", markup: /<table:content-validation\b/ },
  { feature: "sheet protection", markup: /\btable:protected="true"/ },
];

/** The features the package holds that a workbook here does not keep, in a fixed order. `parts` are its part
 *  names; `partText` gives a part's text. */
export function odsDroppedFeatures(parts: readonly string[], partText: (part: string) => string): string[] {
  const manifest = plainXmlMarkup(partText(MANIFEST));
  const content = plainXmlMarkup(partText(CONTENT));
  const byPart = PART_FEATURES.filter(
    ({ part, manifest: entry }) => (part !== undefined && parts.some((name) => part.test(name))) || (entry !== undefined && entry.test(manifest)),
  ).map(({ feature }) => feature);
  const maps = xmlElements(content, STYLE_MAP).map(({ attributes }) => attributes);
  const byContent = CONTENT_FEATURES.filter(
    ({ markup, maps: condition }) => markup.test(content) || (condition !== undefined && maps.some((map) => condition.test(map))),
  ).map(({ feature }) => feature);
  return [...byPart, ...byContent];
}
