// The spreadsheet's check of a `table@1` reading against a primary's bytes (Revision 25, §7): a CSV has no sheets, a
// workbook has no default sheet, and each sheet a reading names must be a worksheet opening the bytes gives. The
// opener itself answers, so its limits and checks hold, and a sheet is present exactly when opening would show it;
// bytes the opener refuses are unknown, never present.

import { presentCells, unknownCells, type CellsVerdict, type CheckCells } from "./dataDescription/cellsCheck.js";
import { isCsvFormat } from "./dataDescription/table1.js";
import { cutText } from "./cutText";
import { xlsContainerProblem } from "./xlsContainer";
import { MAX_XLSX_MB, MAX_XLSX_UNPACKED_MB, openedSheetNames } from "./xlsxImport";
import { zipEntryNames } from "./zipParts";
import { zipUnpackedBytes } from "./zipSize";
import { zipInflateProblem } from "./zipInflate";

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const CFB_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
// The opener picks a workbook's format by its file name; these name the bytes by what they hold, never by what a
// description claims, so an .ods package is always read with the .ods checks.
const XLS_NAME = "workbook.xls";
const XLSX_NAME = "workbook.xlsx";
const ODS_NAME = "workbook.ods";
// How SheetJS's `parse_zip` takes a package, in its order: a manifest or `objectdata.xml` makes an .ods, read from
// `content.xml`; `Index/Document.iwa` makes a format the opener does not check; `[Content_Types].xml` makes an .xlsx;
// without it SheetJS may read a nested package. It finds a part by its name in any letter case, written with `/` or
// with `\`. The opener's .ods checks read `content.xml` by its exact name, so an .ods is opened only when that is the
// one entry SheetJS could take for it.
const ODS_MARKERS = ["META-INF/manifest.xml", "objectdata.xml"];
const ODS_CONTENT = "content.xml";
const UNCHECKED_PACKAGE = "Index/Document.iwa";
const XLSX_MARKER = "[Content_Types].xml";
const BYTES_PER_MB = 1024 * 1024;
const MAX_WORKBOOK_BYTES = MAX_XLSX_MB * BYTES_PER_MB;
const MAX_UNPACKED_BYTES = MAX_XLSX_UNPACKED_MB * BYTES_PER_MB;

const absent = (problem: string): CellsVerdict => ({ kind: "absent", problem });

const isZip = (bytes: Uint8Array): boolean => ZIP_SIGNATURE.every((byte, index) => bytes[index] === byte);

/** The parts SheetJS could take for `name`: the same name ignoring case, with either separator throughout. */
function partsFound(parts: readonly string[], name: string): string[] {
  const slashed = name.toLowerCase();
  const backslashed = slashed.replaceAll("/", "\\");
  return parts.filter((part) => [slashed, backslashed].includes(part.toLowerCase()));
}

/** The name a package whose entries are `entries` is opened under, taken as SheetJS takes it, or null when the
 *  opener's checks would not cover what SheetJS reads. */
function packageKind(entries: readonly string[]): string | null {
  const found = (name: string): boolean => partsFound(entries, name).length > 0;
  if (ODS_MARKERS.some(found)) {
    const contents = partsFound(entries, ODS_CONTENT);
    return contents.length === 1 && contents[0] === ODS_CONTENT ? ODS_NAME : null;
  }
  if (found(UNCHECKED_PACKAGE)) return null;
  return found(XLSX_MARKER) ? XLSX_NAME : null;
}

/** The name the opener reads a zip package's bytes under, or null; its parts are listed only within the opener's limits. */
async function packageName(bytes: Uint8Array): Promise<string | null> {
  const unpacked = zipUnpackedBytes(bytes);
  if (bytes.length > MAX_WORKBOOK_BYTES || unpacked === null || unpacked > MAX_UNPACKED_BYTES) return null;
  if ((await zipInflateProblem(bytes)) !== null) return null;
  const XLSX = await import("xlsx");
  return packageKind(zipEntryNames(XLSX.CFB.read(bytes, { type: "array" })));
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

/** Whether `bytes` start as a workbook package does: a zip, or a compound file (an .xls). */
const startsLikePackage = (bytes: Uint8Array): boolean => isZip(bytes) || CFB_SIGNATURE.every((byte, index) => bytes[index] === byte);

/** A CSV reading's verdict: a CSV has no sheets, and bytes that open as a workbook are no CSV. Bytes that start as a
 *  package but do not open (too large, damaged, zip64) cannot be told apart from a workbook, so they are unknown: a text
 *  whose first characters happen to spell a package signature (a UTF-16 CSV can) is not confirmed. */
async function csvVerdict(sheets: readonly (string | undefined)[], primary: Uint8Array): Promise<CellsVerdict> {
  if (sheets.some((sheet) => sheet !== undefined)) return absent("names a sheet, and a CSV file has none");
  if ((await workbookSheetNames(primary)) !== null) return absent("is read as CSV, and the file is a workbook");
  return startsLikePackage(primary) ? unknownCells() : presentCells();
}

export const checkTable1Cells: CheckCells = async (reading, primary) => {
  const places = reading.places;
  const sheets = places.map((place) => place.sheet);
  if (isCsvFormat(reading.format)) return csvVerdict(sheets, primary);
  const names = await workbookSheetNames(primary);
  if (names === null) return unknownCells();
  if (places.some((place) => place.csv)) return absent("has CSV settings, and the file is a workbook");
  if (sheets.some((sheet) => sheet === undefined)) return absent("names no sheet, and a workbook has no default sheet");
  const opened = new Set(names);
  const missing = sheets.find((sheet) => sheet !== undefined && !opened.has(sheet));
  return missing === undefined ? presentCells() : absent(`names the sheet ${JSON.stringify(cutText(missing))}, which the workbook lacks`);
};
