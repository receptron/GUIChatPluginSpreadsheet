// A workbook as the parts of an OpenDocument spreadsheet: content.xml with each sheet's table (odsTableWrite.ts), the
// automatic styles they use (data styles, column widths, row heights, hidden sheets) and the defined names, then the
// package around it: `mimetype` first and stored, the manifest, styles.xml and meta.xml. Pure.

import { indexToColumn } from "agentcalc/internal/parser";
import { odsNameDefinition, odsSheetName } from "./odsFormulaWrite";
import { odsNumberStyle } from "./odsNumberStyle";
import { odsTableXml, type PlacedNotes, type StyleNames, type TableSource } from "./odsTableWrite";
import { xmlText } from "./odsXml";
import { storedZip } from "./storedZip";

/** A defined name as the Excel download writes it: its definition without `=`, and the index of the sheet it belongs to. */
export interface WrittenName {
  name: string;
  ref: string;
  sheet?: number;
}

/** What the file could not carry as the workbook has it, for the reply to name. */
export interface OdsReport {
  /** Functions in the file's formulas that LibreOffice does not have (it shows #NAME? for them when it recalculates). */
  lacking: string[];
  /** Cells whose formula OpenFormula cannot hold, written as their values: `Sheet!A1`. */
  keptAsValues: string[];
  /** How many number cells have a format ODS has no style for here, so they show in General. */
  generalCells: number;
  /** Names whose definition OpenFormula cannot hold, left out. */
  droppedNames: string[];
}

const MIMETYPE = "application/vnd.oasis.opendocument.spreadsheet";
const ODF_VERSION = "1.3";
const PX_PER_INCH = 96;
const INCH_DIGITS = 4;
const NAMESPACES = [
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"',
  'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"',
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"',
  'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"',
  'xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0"',
  'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"',
  'xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0"',
  'xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2"',
].join(" ");
const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';
const SHOWN_TABLE = "ta1";
const HIDDEN_TABLE = "ta2";

const inches = (px: number): string => `${(px / PX_PER_INCH).toFixed(INCH_DIGITS)}in`;

/** A namer of the styles one kind of key needs, `prefix1`, `prefix2`, …, in the order first asked for. */
function namer(prefix: string): { nameOf: (key: string) => string; entries: () => [string, string][] } {
  const names = new Map<string, string>();
  return {
    nameOf: (key) => names.get(key) ?? names.set(key, `${prefix}${names.size + 1}`).get(key) ?? "",
    entries: () => [...names],
  };
}

interface StyleRegistry extends StyleNames {
  xml: () => string;
}

function styleRegistry(): StyleRegistry {
  const [cells, columns, rows] = [namer("ce"), namer("co"), namer("ro")];
  const cellStyleXml = ([format, name]: [string, string]): string => {
    const style = odsNumberStyle(format);
    if (style === null) return "";
    return `<${style.element} style:name="N${name}">${style.body}</${style.element}><style:style style:name="${name}" style:family="table-cell" style:data-style-name="N${name}"/>`;
  };
  const columnXml = ([width, name]: [string, string]): string =>
    `<style:style style:name="${name}" style:family="table-column"><style:table-column-properties style:column-width="${inches(Number(width))}"/></style:style>`;
  const rowXml = ([height, name]: [string, string]): string =>
    `<style:style style:name="${name}" style:family="table-row"><style:table-row-properties style:row-height="${inches(Number(height))}" style:use-optimal-row-height="false"/></style:style>`;
  const tables = [SHOWN_TABLE, HIDDEN_TABLE].map(
    (name) => `<style:style style:name="${name}" style:family="table"><style:table-properties table:display="${name === SHOWN_TABLE}"/></style:style>`,
  );
  return {
    cellStyle: cells.nameOf,
    columnStyle: (width) => columns.nameOf(String(width)),
    rowStyle: (height) => rows.nameOf(String(height)),
    xml: () => [...cells.entries().map(cellStyleXml), ...columns.entries().map(columnXml), ...rows.entries().map(rowXml), ...tables].join(""),
  };
}

/** One name's element, or null when OpenFormula cannot hold its definition. */
function nameXml(written: WrittenName, sheetName: string): string | null {
  const definition = odsNameDefinition(written.ref, sheetName);
  if (definition === null) return null;
  const base = `table:name="${xmlText(written.name)}" table:base-cell-address="${xmlText(odsSheetName(sheetName))}.$A$1"`;
  return "range" in definition
    ? `<table:named-range ${base} table:cell-range-address="${xmlText(definition.range)}"/>`
    : `<table:named-expression ${base} table:expression="${xmlText(definition.expression)}"/>`;
}

const namedExpressions = (elements: readonly string[]): string =>
  elements.length === 0 ? "" : `<table:named-expressions>${elements.join("")}</table:named-expressions>`;

/** The names' elements: the workbook's, and each sheet's own by index; and those left out. */
function namesOf(names: readonly WrittenName[], sheetNames: readonly string[]): { workbook: string; sheets: string[]; dropped: string[] } {
  const placed = names.map((written) => ({ written, xml: nameXml(written, sheetNames[written.sheet ?? 0] ?? "") }));
  const kept = placed.filter((entry): entry is { written: WrittenName; xml: string } => entry.xml !== null);
  return {
    workbook: namedExpressions(kept.filter(({ written }) => written.sheet === undefined).map(({ xml }) => xml)),
    sheets: sheetNames.map((_, index) => namedExpressions(kept.filter(({ written }) => written.sheet === index).map(({ xml }) => xml))),
    dropped: placed.filter((entry) => entry.xml === null).map(({ written }) => written.name),
  };
}

/** The report of what writing the sheets' cells met. */
function reportOf(notes: readonly { sheet: string; placed: readonly PlacedNotes[] }[], dropped: string[]): OdsReport {
  const all = notes.flatMap(({ sheet, placed }) => placed.map((note) => ({ sheet, note })));
  return {
    lacking: [...new Set(all.flatMap(({ note }) => note.lacking))].toSorted(),
    keptAsValues: all.filter(({ note }) => note.keptAsValue).map(({ sheet, note }) => `${sheet}!${indexToColumn(note.col)}${note.row + 1}`),
    generalCells: all.filter(({ note }) => note.general).length,
    droppedNames: dropped,
  };
}

/** The content.xml of a workbook of `sources` (their `namesXml` filled in here) and `names`, with its report. */
export function odsContentXml(sources: readonly Omit<TableSource, "namesXml">[], names: readonly WrittenName[]): { xml: string; report: OdsReport } {
  const styles = styleRegistry();
  const named = namesOf(
    names,
    sources.map((source) => source.name),
  );
  const tables = sources.map((source, index) =>
    odsTableXml({ ...source, namesXml: named.sheets[index] ?? "" }, styles, source.hidden ? HIDDEN_TABLE : SHOWN_TABLE),
  );
  const body = `<office:body><office:spreadsheet>${tables.map((table) => table.xml).join("")}${named.workbook}</office:spreadsheet></office:body>`;
  const xml = `${XML_DECLARATION}<office:document-content ${NAMESPACES} office:version="${ODF_VERSION}"><office:automatic-styles>${styles.xml()}</office:automatic-styles>${body}</office:document-content>`;
  const notes = tables.map((table, index) => ({ sheet: sources[index]?.name ?? "", placed: table.notes }));
  return { xml, report: reportOf(notes, named.dropped) };
}

const MANIFEST = `${XML_DECLARATION}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="${ODF_VERSION}">${[
  `<manifest:file-entry manifest:full-path="/" manifest:version="${ODF_VERSION}" manifest:media-type="${MIMETYPE}"/>`,
  ...["content.xml", "styles.xml", "meta.xml"].map((path) => `<manifest:file-entry manifest:full-path="${path}" manifest:media-type="text/xml"/>`),
].join("")}</manifest:manifest>`;
const STYLES = `${XML_DECLARATION}<office:document-styles ${NAMESPACES} office:version="${ODF_VERSION}"><office:styles/></office:document-styles>`;
const META = `${XML_DECLARATION}<office:document-meta ${NAMESPACES} office:version="${ODF_VERSION}"><office:meta/></office:document-meta>`;

/** The .ods file holding `contentXml`. */
export function odsPackage(contentXml: string): Uint8Array {
  const encoder = new TextEncoder();
  const parts: [string, string][] = [
    ["mimetype", MIMETYPE],
    ["META-INF/manifest.xml", MANIFEST],
    ["content.xml", contentXml],
    ["styles.xml", STYLES],
    ["meta.xml", META],
  ];
  return storedZip(parts.map(([path, text]) => ({ path, content: encoder.encode(text) })));
}
