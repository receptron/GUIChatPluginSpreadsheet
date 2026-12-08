// What an .xlsx file holds that a workbook here cannot: found from the names of the package's parts and the
// markup of its worksheets, so the reply can tell the agent what opening the file left behind. Pure.

/** Features recognised by a part of the package. */
const PART_FEATURES: readonly { feature: string; part: RegExp }[] = [
  { feature: "charts", part: /^xl\/charts\/chart[^/]*\.xml$/i },
  { feature: "pivot tables", part: /^xl\/pivotTables\//i },
  { feature: "images", part: /^xl\/media\//i },
  { feature: "comments and notes", part: /^xl\/(?:comments[^/]*\.xml|threadedComments\/)/i },
  { feature: "macros", part: /^xl\/vbaProject\.bin$/i },
  { feature: "Excel tables (their cells are kept; their names, styles and structured references are not)", part: /^xl\/tables\//i },
  { feature: "links to other workbooks", part: /^xl\/externalLinks\//i },
  { feature: "slicers", part: /^xl\/slicers?\//i },
  { feature: "data connections and queries", part: /^xl\/(?:connections\.xml$|queryTables\/)/i },
];

/** Features recognised by an element in a worksheet's markup. */
const SHEET_FEATURES: readonly { feature: string; element: RegExp }[] = [
  { feature: "merged cells", element: /<(?:\w+:)?mergeCell\b/ },
  { feature: "conditional formatting", element: /<(?:\w+:)?conditionalFormatting\b/ },
  { feature: "data validation", element: /<(?:\w+:)?dataValidation\b/ },
  { feature: "sheet protection", element: /<(?:\w+:)?sheetProtection\b/ },
];

const WORKSHEET_PART = /^xl\/worksheets\/[^/]+\.xml$/i;

/** The features the package holds that a workbook here does not keep, in a fixed order. `parts` are its part
 *  names; `partText` gives a part's text. */
export function droppedFeatures(parts: readonly string[], partText: (part: string) => string): string[] {
  const byPart = PART_FEATURES.filter(({ part }) => parts.some((name) => part.test(name))).map(({ feature }) => feature);
  const sheets = parts.filter((name) => WORKSHEET_PART.test(name)).map(partText);
  const bySheet = SHEET_FEATURES.filter(({ element }) => sheets.some((text) => element.test(text))).map(({ feature }) => feature);
  return [...byPart, ...bySheet];
}
