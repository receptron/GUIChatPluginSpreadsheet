/**
 * Table slicers added to a written .xlsx package, in the parts Excel writes for one: a slicer cache per slicer naming
 * its table and column (`x15:tableSlicerCache`), a slicers part and a drawing per sheet, the sheet's `<drawing>` and
 * `x14:slicerList`, the workbook's `#N/A` name and `x15:slicerCaches` entry per cache, their relationships and content
 * types. Pure: parts are read and answered as text.
 */

import { escapeHtml } from "./htmlText";
import {
  CONTENT_TYPES_PATH,
  EMPTY_RELATIONSHIPS,
  XML_DECLARATION,
  withContentTypes,
  withInside,
  withReferenceNamespace,
  withRelationships,
} from "./xlsxRelationships";

/** A slicer to write: its title, and the table part (by id) and column (by its 1-based id there, and name) it filters. */
interface WrittenSlicer {
  title: string | null;
  tableId: number;
  columnId: number;
  columnName: string;
}

/** A sheet's slicers, the sheet by its 0-based place in the workbook, drawn from column `anchorCol` rightwards. */
export interface SheetSlicers {
  sheetIndex: number;
  anchorCol: number;
  slicers: readonly WrittenSlicer[];
}

/** A slicer with the names the package gives it and its cache. */
interface NamedSlicer extends WrittenSlicer {
  name: string;
  cache: string;
}

const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const X14 = "http://schemas.microsoft.com/office/spreadsheetml/2009/9/main";
const X15 = "http://schemas.microsoft.com/office/spreadsheetml/2010/11/main";
const MC = "http://schemas.openxmlformats.org/markup-compatibility/2006";
const SLICER_ROOT_NAMESPACES = `xmlns="${X14}" xmlns:mc="${MC}" mc:Ignorable="x" xmlns:x="${MAIN}"`;
const SLICER_RELATIONSHIP = "http://schemas.microsoft.com/office/2007/relationships/slicer";
const CACHE_RELATIONSHIP = "http://schemas.microsoft.com/office/2007/relationships/slicerCache";
const DRAWING_RELATIONSHIP = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing";
const SLICER_TYPE = "application/vnd.ms-excel.slicer+xml";
const CACHE_TYPE = "application/vnd.ms-excel.slicerCache+xml";
const DRAWING_TYPE = "application/vnd.openxmlformats-officedocument.drawing+xml";
// The extension lists' entries Excel writes for table slicers.
const TABLE_CACHE_URI = "{2F2917AC-EB37-4324-AD4E-5DD8C200BD13}";
const SHEET_SLICERS_URI = "{3A4CF648-6AED-40f4-86FF-DC5316D8AED3}";
const WORKBOOK_CACHES_URI = "{46BE6895-7355-4a93-B00E-2C351335B9C9}";
const WORKBOOK_PATH = "xl/workbook.xml";
const WORKBOOK_RELATIONSHIPS_PATH = "xl/_rels/workbook.xml.rels";
// Where `<drawing>` goes in CT_Worksheet's order, and `<definedNames>` in CT_Workbook's.
const AFTER_DRAWING = /<(?:legacyDrawing|legacyDrawingHF|drawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b|<\/worksheet>/;
const AFTER_DEFINED_NAMES =
  /<(?:calcPr|oleSize|customWorkbookViews|pivotCaches|smartTagPr|smartTagTypes|webPublishing|fileRecoveryPr|webPublishObjects|extLst)\b|<\/workbook>/;
const DEFINED_NAME = /<definedName\b[^>]*?\bname="([^"]*)"/g;
// A defined name's characters past its first: letters, digits, `_` and `.`; anything else becomes `_`, as Excel names a cache.
const NOT_IN_NAME = /[^\p{L}\p{N}_.]/gu;
const CACHE_PREFIX = "Slicer_";
// Excel's limit on a defined name is 255 characters; the column's part is cut well within it, leaving room for a number.
const MAX_CACHE_COLUMN_PART = 200;
// One row of slicer buttons, in EMU, as Excel writes it.
const ROW_HEIGHT_EMU = 230716;
// A slicer drawn over this many columns and rows; the next one starts a column past it.
const SLICER_COLUMNS = 2;
const SLICER_ROWS = 10;
const FIRST_SHAPE_ID = 2;

/** `base`, else `base` + the first number from 1 up that `taken` (upper-case) does not hold, written by `numbered`. */
function freeName(base: string, taken: Set<string>, numbered: (base: string, number: number) => string): string {
  const free = (name: string): boolean => !taken.has(name.toUpperCase());
  // One number more than the names taken: one of them is free.
  const numbers = Array.from({ length: taken.size + 1 }, (_, at) => at + 1);
  const name = free(base) ? base : numbered(base, numbers.find((number) => free(numbered(base, number))) ?? numbers.length);
  taken.add(name.toUpperCase());
  return name;
}

/** Every slicer with a workbook-wide name (its column's, numbered from the second on) and its cache's defined name. */
function namedSlicers(sheets: readonly SheetSlicers[], takenNames: Set<string>): NamedSlicer[][] {
  const slicerNames = new Set<string>();
  const cacheOf = (column: string): string =>
    freeName(`${CACHE_PREFIX}${column.replace(NOT_IN_NAME, "_").slice(0, MAX_CACHE_COLUMN_PART)}`, takenNames, (base, number) => `${base}${number}`);
  return sheets.map(({ slicers }) =>
    slicers.map((slicer) => ({
      ...slicer,
      name: freeName(slicer.columnName, slicerNames, (base, number) => `${base} ${number}`),
      cache: cacheOf(slicer.columnName),
    })),
  );
}

const cacheXml = ({ cache, columnName, tableId, columnId }: NamedSlicer): string =>
  `${XML_DECLARATION}<slicerCacheDefinition ${SLICER_ROOT_NAMESPACES} name="${escapeHtml(cache)}" sourceName="${escapeHtml(columnName)}"><extLst><x:ext uri="${TABLE_CACHE_URI}" xmlns:x15="${X15}"><x15:tableSlicerCache tableId="${tableId}" column="${columnId}"/></x:ext></extLst></slicerCacheDefinition>`;

const slicerXml = ({ name, cache, title }: NamedSlicer): string =>
  `<slicer name="${escapeHtml(name)}" cache="${escapeHtml(cache)}"${title === null ? "" : ` caption="${escapeHtml(title)}"`} rowHeight="${ROW_HEIGHT_EMU}"/>`;

const slicersPartXml = (slicers: readonly NamedSlicer[]): string =>
  `${XML_DECLARATION}<slicers ${SLICER_ROOT_NAMESPACES}>${slicers.map(slicerXml).join("")}</slicers>`;

const cellXml = (col: number, row: number): string => `<xdr:col>${col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>0</xdr:rowOff>`;

/** What a reader without slicers shows in a slicer's place. */
const FALLBACK =
  '<mc:Fallback><xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="0" name=""/><xdr:cNvSpPr><a:spLocks noTextEdit="1"/></xdr:cNvSpPr></xdr:nvSpPr><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr><xdr:txBody><a:bodyPr vertOverflow="clip" horzOverflow="clip"/><a:lstStyle/><a:p><a:r><a:t>This shape represents a table slicer. Table slicers are supported in Excel 2013 or later.</a:t></a:r></a:p></xdr:txBody></xdr:sp></mc:Fallback>';

/** One slicer's anchor, the `place`-th of its sheet's, drawn from `anchorCol`. */
function anchorXml(name: string, place: number, anchorCol: number): string {
  const left = anchorCol + place * (SLICER_COLUMNS + 1);
  const frame = `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${FIRST_SHAPE_ID + place}" name="${escapeHtml(name)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/drawing/2010/slicer"><sle:slicer xmlns:sle="http://schemas.microsoft.com/office/drawing/2010/slicer" name="${escapeHtml(name)}"/></a:graphicData></a:graphic></xdr:graphicFrame>`;
  const choice = `<mc:AlternateContent xmlns:mc="${MC}"><mc:Choice xmlns:sle15="http://schemas.microsoft.com/office/drawing/2012/slicer" Requires="sle15">${frame}</mc:Choice>${FALLBACK}</mc:AlternateContent>`;
  return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from>${cellXml(left, 0)}</xdr:from><xdr:to>${cellXml(left + SLICER_COLUMNS, SLICER_ROWS)}</xdr:to>${choice}<xdr:clientData/></xdr:twoCellAnchor>`;
}

const drawingXml = (slicers: readonly NamedSlicer[], anchorCol: number): string =>
  `${XML_DECLARATION}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${slicers
    .map(({ name }, place) => anchorXml(name, place, anchorCol))
    .join("")}</xdr:wsDr>`;

/** `xml` with `entry` in the extension list closing its `<root>`, which it gains when it has none. */
function withExtension(xml: string, root: string, entry: string): string {
  const closing = new RegExp(`</extLst>\\s*</${root}>\\s*$`).exec(xml);
  if (closing !== null) return `${xml.slice(0, closing.index)}${entry}${xml.slice(closing.index)}`;
  const at = xml.lastIndexOf(`</${root}>`);
  if (at < 0) throw new Error(`The written workbook has no </${root}> to add slicers to`);
  return `${xml.slice(0, at)}<extLst>${entry}</extLst>${xml.slice(at)}`;
}

const sheetPath = (index: number): string => `xl/worksheets/sheet${index + 1}.xml`;
const sheetRelationshipsPath = (index: number): string => `xl/worksheets/_rels/sheet${index + 1}.xml.rels`;

/** `sheetXml` with its `<drawing>` and its slicer list, by their relationship ids. */
function withSheetSlicersXml(sheetXml: string, drawingId: string, slicersId: string): string {
  const named = withReferenceNamespace(sheetXml, "worksheet");
  const at = AFTER_DRAWING.exec(named)?.index ?? named.length;
  const drawn = `${named.slice(0, at)}<drawing r:id="${drawingId}"/>${named.slice(at)}`;
  const list = `<ext uri="${SHEET_SLICERS_URI}" xmlns:x15="${X15}"><x14:slicerList xmlns:x14="${X14}"><x14:slicer r:id="${slicersId}"/></x14:slicerList></ext>`;
  return withExtension(drawn, "worksheet", list);
}

/** One sheet's rewritten part and relationships, and its slicers part and drawing, numbered `number`. */
function sheetEntries(
  read: (path: string) => string | null,
  sheetIndex: number,
  anchorCol: number,
  slicers: readonly NamedSlicer[],
  number: number,
): [string, string][] {
  const [drawingPath, slicersPath] = [`xl/drawings/drawing${number}.xml`, `xl/slicers/slicer${number}.xml`];
  const relationships = withRelationships(read(sheetRelationshipsPath(sheetIndex)) ?? EMPTY_RELATIONSHIPS, [
    { type: DRAWING_RELATIONSHIP, target: `../drawings/drawing${number}.xml` },
    { type: SLICER_RELATIONSHIP, target: `../slicers/slicer${number}.xml` },
  ]);
  const sheetXml = read(sheetPath(sheetIndex));
  if (sheetXml === null) throw new Error(`The written workbook has no ${sheetPath(sheetIndex)}`);
  const [drawingId = "", slicersId = ""] = relationships.ids;
  return [
    [sheetPath(sheetIndex), withSheetSlicersXml(sheetXml, drawingId, slicersId)],
    [sheetRelationshipsPath(sheetIndex), relationships.xml],
    [drawingPath, drawingXml(slicers, anchorCol)],
    [slicersPath, slicersPartXml(slicers)],
  ];
}

/** `workbookXml` with a `#N/A` defined name per cache, as Excel writes one. */
function withCacheNames(workbookXml: string, caches: readonly string[]): string {
  const names = caches.map((cache) => `<definedName name="${escapeHtml(cache)}">#N/A</definedName>`).join("");
  if (workbookXml.includes("</definedNames>")) return withInside(workbookXml, "definedNames", names);
  const at = AFTER_DEFINED_NAMES.exec(workbookXml)?.index ?? workbookXml.length;
  return `${workbookXml.slice(0, at)}<definedNames>${names}</definedNames>${workbookXml.slice(at)}`;
}

/** The workbook part and its relationships with each of `slicers`' caches, and the cache parts. */
function workbookEntries(read: (path: string) => string | null, slicers: readonly NamedSlicer[]): [string, string][] {
  const workbookXml = read(WORKBOOK_PATH);
  if (workbookXml === null) throw new Error(`The written workbook has no ${WORKBOOK_PATH}`);
  const targets = slicers.map((_, index) => ({ type: CACHE_RELATIONSHIP, target: `slicerCaches/slicerCache${index + 1}.xml` }));
  const relationships = withRelationships(read(WORKBOOK_RELATIONSHIPS_PATH) ?? EMPTY_RELATIONSHIPS, targets);
  const listed = relationships.ids.map((id) => `<x14:slicerCache r:id="${id}"/>`).join("");
  const entry = `<ext uri="${WORKBOOK_CACHES_URI}" xmlns:x15="${X15}"><x15:slicerCaches xmlns:x14="${X14}">${listed}</x15:slicerCaches></ext>`;
  const named = withReferenceNamespace(
    withCacheNames(
      workbookXml,
      slicers.map(({ cache }) => cache),
    ),
    "workbook",
  );
  const caches = slicers.map((slicer, index): [string, string] => [`xl/slicerCaches/slicerCache${index + 1}.xml`, cacheXml(slicer)]);
  return [[WORKBOOK_PATH, withExtension(named, "workbook", entry)], [WORKBOOK_RELATIONSHIPS_PATH, relationships.xml], ...caches];
}

/** 1 to `count`. */
const numbered = (count: number): number[] => Array.from({ length: count }, (_, index) => index + 1);

/** The content types with an override for each new part. */
function contentTypes(types: string, sheets: number, caches: number): string {
  return withContentTypes(types, [
    ...numbered(sheets).flatMap((number) => [
      { path: `xl/drawings/drawing${number}.xml`, type: DRAWING_TYPE },
      { path: `xl/slicers/slicer${number}.xml`, type: SLICER_TYPE },
    ]),
    ...numbered(caches).map((number) => ({ path: `xl/slicerCaches/slicerCache${number}.xml`, type: CACHE_TYPE })),
  ]);
}

/** The defined names the written workbook part has, upper-case, with `tableNames`. */
const takenNamesOf = (workbookXml: string, tableNames: readonly string[]): Set<string> =>
  new Set([...[...workbookXml.matchAll(DEFINED_NAME)].map((match) => match[1] ?? ""), ...tableNames].map((name) => name.toUpperCase()));

/** The parts to write or add for `sheets`' slicers, read through `read`, cache names clear of the workbook's defined
 *  names and `tableNames`; none when no sheet has a slicer. */
export function slicerPartsPatch(
  read: (path: string) => string | null,
  sheets: readonly SheetSlicers[],
  tableNames: readonly string[],
): ReadonlyMap<string, string> {
  const withSlicers = sheets.filter((sheet) => sheet.slicers.length > 0);
  const types = read(CONTENT_TYPES_PATH);
  if (withSlicers.length === 0) return new Map();
  if (types === null) throw new Error(`The written workbook has no ${CONTENT_TYPES_PATH}`);
  const named = namedSlicers(withSlicers, takenNamesOf(read(WORKBOOK_PATH) ?? "", tableNames));
  const sheetParts = withSlicers.flatMap(({ sheetIndex, anchorCol }, at) => sheetEntries(read, sheetIndex, anchorCol, named[at] ?? [], at + 1));
  const all = named.flat();
  return new Map([...sheetParts, ...workbookEntries(read, all), [CONTENT_TYPES_PATH, contentTypes(types, withSlicers.length, all.length)]]);
}
