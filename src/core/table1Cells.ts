// The spreadsheet's check of a `table@1` reading against a primary's bytes (Revision 25, §7): a CSV has no sheets, a
// workbook has no default sheet, and each sheet a reading names must be a worksheet opening the bytes gives. The
// opener itself answers, so its limits and checks hold, and a sheet is present exactly when opening would show it;
// bytes the opener refuses are unknown, never present.

import type { CellsVerdict, CheckCells } from "./dataDescription/cellsCheck.js";
import { isCsvFormat, namedSheets } from "./dataDescription/table1.js";
import { cutText } from "./cutText";
import { xlsContainerProblem } from "./xlsContainer";
import { MAX_XLSX_MB, MAX_XLSX_UNPACKED_MB, openedSheetNames } from "./xlsxImport";
import { zipParts } from "./zipParts";
import { zipUnpackedBytes } from "./zipSize";

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
// The opener picks a workbook's format by its file name; these name the bytes by what they hold, never by what a
// description claims, so an .ods package is always read with the .ods checks.
const XLS_NAME = "workbook.xls";
const XLSX_NAME = "workbook.xlsx";
const ODS_NAME = "workbook.ods";
// SheetJS finds a package's part by its name in any letter case, written with `/` or with `\`, and reads one holding
// a manifest as an .ods, or one holding the others as formats the opener does not check. The opener's .ods checks read
// `content.xml` by its exact name, so an .ods is opened only when that is the one content part SheetJS can find.
const ODS_MANIFEST = "META-INF/manifest.xml";
const ODS_CONTENT = "content.xml";
const OTHER_PACKAGES = ["objectdata.xml", "Index/Document.iwa"];
const BYTES_PER_MB = 1024 * 1024;
const MAX_WORKBOOK_BYTES = MAX_XLSX_MB * BYTES_PER_MB;
const MAX_UNPACKED_BYTES = MAX_XLSX_UNPACKED_MB * BYTES_PER_MB;

const PRESENT: CellsVerdict = { kind: "present" };
const UNKNOWN: CellsVerdict = { kind: "unknown" };
const absent = (problem: string): CellsVerdict => ({ kind: "absent", problem });

const isZip = (bytes: Uint8Array): boolean => ZIP_SIGNATURE.every((byte, index) => bytes[index] === byte);

/** The parts SheetJS could take for `name`: the same name ignoring case, with either separator throughout. */
function partsFound(parts: readonly string[], name: string): string[] {
  const slashed = name.toLowerCase();
  const backslashed = slashed.replaceAll("/", "\\");
  return parts.filter((part) => [slashed, backslashed].includes(part.toLowerCase()));
}

/** The name a package holding `parts` is opened under, as SheetJS would take it, or null when the opener's checks
 *  would not cover it. Anything else SheetJS reads as an .xlsx, finding its workbook part as it does. */
function packageKind(parts: readonly string[]): string | null {
  if (OTHER_PACKAGES.some((name) => partsFound(parts, name).length > 0)) return null;
  if (partsFound(parts, ODS_MANIFEST).length === 0) return XLSX_NAME;
  const contents = partsFound(parts, ODS_CONTENT);
  return contents.length === 1 && contents[0] === ODS_CONTENT ? ODS_NAME : null;
}

/** The name the opener reads a zip package's bytes under, or null; its parts are listed only within the opener's limits. */
async function packageName(bytes: Uint8Array): Promise<string | null> {
  const unpacked = zipUnpackedBytes(bytes);
  if (bytes.length > MAX_WORKBOOK_BYTES || unpacked === null || unpacked > MAX_UNPACKED_BYTES) return null;
  const XLSX = await import("xlsx");
  return packageKind(zipParts(XLSX.CFB.read(bytes, { type: "array" })).parts);
}

/** The worksheets opening `bytes` gives, or null when the opener refuses them or they are no workbook it reads. */
async function workbookSheetNames(bytes: Uint8Array): Promise<string[] | null> {
  try {
    const name = xlsContainerProblem(bytes) === null ? XLS_NAME : isZip(bytes) ? await packageName(bytes) : null;
    return name === null ? null : await openedSheetNames(name, bytes);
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
