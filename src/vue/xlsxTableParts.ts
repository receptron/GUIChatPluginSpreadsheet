/**
 * Table parts added to a written .xlsx package: each part (`xl/tables/tableN.xml`), a relationship to it from its
 * sheet, the sheet's `<tableParts>`, and the part's content type. Pure: parts are read and answered as text.
 */

/** One table part: its number in the workbook and its XML (xlsxTables.ts). */
interface TablePart {
  id: number;
  xml: string;
}

/** A sheet's table parts, the sheet by its 0-based place in the workbook. */
export interface SheetTableParts {
  sheetIndex: number;
  parts: readonly TablePart[];
}

const RELATIONSHIPS_NAMESPACE = "http://schemas.openxmlformats.org/package/2006/relationships";
const TABLE_RELATIONSHIP = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/table";
const REFERENCE_NAMESPACE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const TABLE_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml";
const CONTENT_TYPES_PATH = "[Content_Types].xml";
const XML_DECLARATION = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;
const EMPTY_RELATIONSHIPS = `${XML_DECLARATION}<Relationships xmlns="${RELATIONSHIPS_NAMESPACE}"></Relationships>`;
// Where `<tableParts>` goes: last but for `<extLst>` (CT_Worksheet's order).
const AFTER_TABLE_PARTS = /<extLst\b|<\/worksheet>/;
const WORKSHEET_OPENING = /<worksheet\b[^>]*>/;
const RELATIONSHIP_NUMBER = /\bId="rId(\d+)"/g;

const tablePartPath = (id: number): string => `xl/tables/table${id}.xml`;
const sheetPath = (index: number): string => `xl/worksheets/sheet${index + 1}.xml`;
const sheetRelationshipsPath = (index: number): string => `xl/worksheets/_rels/sheet${index + 1}.xml.rels`;

/** `xml` with `added` before its closing `</tag>`, a self-closed `<tag/>` opened first. */
function withInside(xml: string, tag: string, added: string): string {
  const opened = xml.replace(new RegExp(`<${tag}(\\b[^>]*?)\\s*/>`), `<${tag}$1></${tag}>`);
  const at = opened.lastIndexOf(`</${tag}>`);
  if (at < 0) throw new Error(`The written workbook has no <${tag}> to add table parts to`);
  return `${opened.slice(0, at)}${added}${opened.slice(at)}`;
}

/** A sheet's relationships with one to each of `parts`, and the ids given them, numbered past those it has. */
function withTableRelationships(relationships: string, parts: readonly TablePart[]): { xml: string; ids: string[] } {
  const first = Math.max(0, ...[...relationships.matchAll(RELATIONSHIP_NUMBER)].map((match) => Number(match[1]))) + 1;
  const ids = parts.map((_, index) => `rId${first + index}`);
  const added = parts.map((part, index) => `<Relationship Id="${ids[index]}" Type="${TABLE_RELATIONSHIP}" Target="../tables/table${part.id}.xml"/>`);
  return { xml: withInside(relationships, "Relationships", added.join("")), ids };
}

/** `sheetXml` with `<tableParts>` naming `ids`, and the relationship namespace its `r:id` needs. */
export function withTablePartsXml(sheetXml: string, ids: readonly string[]): string {
  const opening = WORKSHEET_OPENING.exec(sheetXml)?.[0] ?? "";
  const named = opening.includes("xmlns:r=") ? sheetXml : sheetXml.replace(opening, opening.replace(/>$/, ` xmlns:r="${REFERENCE_NAMESPACE}">`));
  const at = AFTER_TABLE_PARTS.exec(named)?.index ?? named.length;
  const parts = `<tableParts count="${ids.length}">${ids.map((id) => `<tablePart r:id="${id}"/>`).join("")}</tableParts>`;
  return `${named.slice(0, at)}${parts}${named.slice(at)}`;
}

/** The content types with an override for each table part. */
const withTableContentTypes = (types: string, ids: readonly number[]): string =>
  withInside(types, "Types", ids.map((id) => `<Override PartName="/${tablePartPath(id)}" ContentType="${TABLE_CONTENT_TYPE}"/>`).join(""));

/** One sheet's rewritten part and relationships, and its table parts. */
function sheetEntries(read: (path: string) => string | null, { sheetIndex, parts }: SheetTableParts): [string, string][] {
  const relationships = withTableRelationships(read(sheetRelationshipsPath(sheetIndex)) ?? EMPTY_RELATIONSHIPS, parts);
  const sheetXml = read(sheetPath(sheetIndex));
  if (sheetXml === null) throw new Error(`The written workbook has no ${sheetPath(sheetIndex)}`);
  const tables = parts.map((part): [string, string] => [tablePartPath(part.id), part.xml]);
  return [[sheetPath(sheetIndex), withTablePartsXml(sheetXml, relationships.ids)], [sheetRelationshipsPath(sheetIndex), relationships.xml], ...tables];
}

/** The parts to write or add for `sheets`' tables, read through `read`; none when no sheet has a table. */
export function tablePartsPatch(read: (path: string) => string | null, sheets: readonly SheetTableParts[]): ReadonlyMap<string, string> {
  const withParts = sheets.filter((sheet) => sheet.parts.length > 0);
  if (withParts.length === 0) return new Map();
  const types = read(CONTENT_TYPES_PATH);
  if (types === null) throw new Error(`The written workbook has no ${CONTENT_TYPES_PATH}`);
  const ids = withParts.flatMap((sheet) => sheet.parts.map((part) => part.id));
  return new Map([...withParts.flatMap((sheet) => sheetEntries(read, sheet)), [CONTENT_TYPES_PATH, withTableContentTypes(types, ids)]]);
}
