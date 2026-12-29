// The spreadsheet's check of a `table@1` reading against a primary's bytes (Revision 25, §7): a CSV has no sheets, a
// workbook has no default sheet, and each sheet a reading names must be one the workbook has. The package's own parts
// are read for the names (no cells are built, so repeated rows cannot expand), within the limits opening a workbook
// keeps; anything that cannot be read so, an .xls included, is unknown, never present.

import type { CellsVerdict, CheckCells } from "./dataDescription/cellsCheck.js";
import { isCsvFormat, namedSheets } from "./dataDescription/table1.js";
import { cutText } from "./cutText";
import { attributesOf, worksheetParts } from "./xlsxDataTableImport";
import { MAX_XLSX_MB, MAX_XLSX_UNPACKED_MB } from "./xlsxImport";
import { PREFIX } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";
import { zipParts, type PackageParts } from "./zipParts";
import { zipUnpackedBytes } from "./zipSize";

const BYTES_PER_MB = 1024 * 1024;
const MAX_WORKBOOK_BYTES = MAX_XLSX_MB * BYTES_PER_MB;
const MAX_UNPACKED_BYTES = MAX_XLSX_UNPACKED_MB * BYTES_PER_MB;
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const XLSX_WORKBOOK = "xl/workbook.xml";
const XLSX_RELATIONSHIPS = "xl/_rels/workbook.xml.rels";
const ODS_CONTENT = "content.xml";
/** An ODS table's start tag, whatever prefix the document binds; not `table-row` or the like. */
const ODS_TABLE = new RegExp(`<${PREFIX}table(?=[\\s/>])([^>]*)>`, "g");

const PRESENT: CellsVerdict = { kind: "present" };
const UNKNOWN: CellsVerdict = { kind: "unknown" };
const absent = (problem: string): CellsVerdict => ({ kind: "absent", problem });

const isZip = (bytes: Uint8Array): boolean => ZIP_SIGNATURE.every((byte, index) => bytes[index] === byte);

/** The package's parts, when `bytes` are a zip within both limits; SheetJS's zip reader is loaded only here. */
async function packageOf(bytes: Uint8Array): Promise<PackageParts | null> {
  if (bytes.length > MAX_WORKBOOK_BYTES || !isZip(bytes)) return null;
  const unpacked = zipUnpackedBytes(bytes);
  if (unpacked === null || unpacked > MAX_UNPACKED_BYTES) return null;
  const XLSX = await import("xlsx");
  return zipParts(XLSX.CFB.read(bytes, { type: "array" }));
}

/** An .xlsx's sheets whose part the package holds, by their names as written (entities decoded). */
function xlsxSheets({ parts, partText }: PackageParts): string[] {
  const present = new Set(parts);
  return [...worksheetParts(partText(XLSX_WORKBOOK), partText(XLSX_RELATIONSHIPS))].filter(([, part]) => present.has(part)).map(([name]) => name);
}

/** An .ods's table names, entities decoded. */
const odsSheets = ({ partText }: PackageParts): string[] =>
  [...plainXmlMarkup(partText(ODS_CONTENT)).matchAll(ODS_TABLE)].flatMap(([, tag = ""]) => {
    const name = attributesOf(tag).get("name");
    return name === undefined ? [] : [name];
  });

/** The workbook's sheet names, or null when the bytes cannot be read as an .xlsx or .ods package. */
async function workbookSheetNames(bytes: Uint8Array): Promise<string[] | null> {
  try {
    const parts = await packageOf(bytes);
    if (parts === null) return null;
    if (parts.parts.includes(XLSX_WORKBOOK)) return xlsxSheets(parts);
    return parts.parts.includes(ODS_CONTENT) ? odsSheets(parts) : null;
  } catch {
    return null;
  }
}

export const checkTable1Cells: CheckCells = async (reading, primary) => {
  const sheets = namedSheets(reading);
  if (isCsvFormat(reading.format)) return sheets.some((sheet) => sheet !== undefined) ? absent("names a sheet, and a CSV file has none") : PRESENT;
  const names = await workbookSheetNames(primary);
  if (names === null) return UNKNOWN;
  if (sheets.some((sheet) => sheet === undefined)) return absent("names no sheet, and a workbook has no default sheet");
  const missing = sheets.find((sheet) => sheet !== undefined && !names.includes(sheet));
  return missing === undefined ? PRESENT : absent(`names the sheet ${JSON.stringify(cutText(missing))}, which the workbook lacks`);
};
