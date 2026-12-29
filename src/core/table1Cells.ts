// The spreadsheet's check of a `table@1` reading against a primary's bytes (Revision 25, §7): a CSV has no sheets, a
// workbook has no default sheet, and each sheet a reading names must be one the workbook has. Only the sheet names are
// read, within the limits opening a workbook keeps; anything that cannot be read is unknown, never present.

import type { CellsVerdict, CheckCells } from "./dataDescription/cellsCheck.js";
import { isCsvFormat, namedSheets } from "./dataDescription/table1.js";
import { cutText } from "./cutText";
import { xlsContainerProblem } from "./xlsContainer";
import { MAX_XLSX_MB, MAX_XLSX_UNPACKED_MB } from "./xlsxImport";
import { xlsWorkbookStream } from "./xlsImport";
import { zipUnpackedBytes } from "./zipSize";

const BYTES_PER_MB = 1024 * 1024;
const MAX_WORKBOOK_BYTES = MAX_XLSX_MB * BYTES_PER_MB;
const MAX_UNPACKED_BYTES = MAX_XLSX_UNPACKED_MB * BYTES_PER_MB;
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];

const PRESENT: CellsVerdict = { kind: "present" };
const UNKNOWN: CellsVerdict = { kind: "unknown" };
const absent = (problem: string): CellsVerdict => ({ kind: "absent", problem });

const isZip = (bytes: Uint8Array): boolean => ZIP_SIGNATURE.every((byte, index) => bytes[index] === byte);

/** The bytes SheetJS may be given: a zip package (.xlsx, .ods) unpacking within the limit, or an .xls compound file. */
function readableWorkbook(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length > MAX_WORKBOOK_BYTES) return null;
  if (isZip(bytes)) {
    const unpacked = zipUnpackedBytes(bytes);
    return unpacked !== null && unpacked <= MAX_UNPACKED_BYTES ? bytes : null;
  }
  return xlsContainerProblem(bytes) === null ? xlsWorkbookStream(bytes).readable : null;
}

/** The workbook's sheet names, or null when the bytes cannot be read as a workbook. SheetJS is loaded only here. */
async function workbookSheetNames(bytes: Uint8Array): Promise<string[] | null> {
  try {
    const readable = readableWorkbook(bytes);
    if (readable === null) return null;
    const XLSX = await import("xlsx");
    return XLSX.read(readable, { type: "array", bookSheets: true }).SheetNames;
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
