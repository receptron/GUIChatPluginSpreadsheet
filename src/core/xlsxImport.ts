// A tool call's `xlsx: { file }`: the Excel or OpenDocument workbook read through `files.artifacts`, parsed with
// SheetJS, and turned into sheets (xlsxWorkbook.ts) before anything else reads the workbook, with the reply's sentences.

import type { FileOps } from "gui-chat-protocol";
import { errorMessage, isRecord } from "agentcalc/internal/guards";
import { isArtifactsXlsxPath, toArtifactsRelative } from "./paths";
import { cutText } from "./cutText";
import { withinLoadedRowsOf } from "./loadedRowsClip";
import { droppedFeatures } from "./xlsxDropped";
import { droppedAfterRules, withImportedRules, xlsxRulesNote } from "./xlsxRulesImport";
import { checkedOdsTables, openedOds } from "./odsImport";
import { xlsContainerProblem } from "./xlsContainer";
import { xlsWorkbookStream } from "./xlsImport";
import { zipParts } from "./zipParts";
import { zipUnpackedBytes } from "./zipSize";
import { zipInflateProblem } from "./zipInflate";
import { declaredSheetElements, onlyDeclaredSheets } from "./declaredSheets";
import { attributesOf } from "./xlsxDataTableImport";
import { plainXmlMarkup } from "./xmlLexical";
import { xlsxImportNote } from "./xlsxImportNote";
import { worksheetNames, type StoredXlsxWorkbook } from "./xlsxWorkbook";
import { withImportedDataTables } from "./xlsxDataTableImport";
import { importedWithTables } from "./xlsxTableImport";
import { withImportedProtection } from "./xlsxProtectionImport";
import { xlsxProtectionNote } from "./xlsxProtectionNote";
import { withImportedAutoFilters } from "./xlsxAutoFilterImport";
import { xlsxAutoFilterNote } from "./xlsxAutoFilterNote";
import { withImportedPivots } from "./xlsxPivotImport";
import { droppedAfterPivots, xlsxPivotNote } from "./xlsxPivotNote";
import { withImportedSlicers } from "./xlsxSlicerImport";
import { droppedAfterSlicers, xlsxSlicerNote } from "./xlsxSlicerNote";
import { withoutReadCacheNames } from "./slicerCacheNames";
import { splitPanesNote, withImportedLayout } from "./xlsxLayoutImport";
import { withImportedScenarios } from "./xlsxScenarioImport";
import { withImportedStyles } from "./xlsxCellStyleImport";
import { xlsxStyleNote } from "./xlsxStyleNote";
import { hyperlinksDropped, withImportedHyperlinks } from "./xlsxHyperlinkImport";
import { printSettingsDropped } from "./xlsxPrintSettings";
import type { SpreadsheetSheet } from "./types";

/** The largest .xlsx file opened, in megabytes. */
export const MAX_XLSX_MB = 16;
const BYTES_PER_MB = 1024 * 1024;
const MAX_XLSX_BYTES = MAX_XLSX_MB * BYTES_PER_MB;
/** The most a workbook's package may unpack to, in megabytes: a small file can unpack to far more than it holds. */
export const MAX_XLSX_UNPACKED_MB = 256;
const MAX_XLSX_UNPACKED_BYTES = MAX_XLSX_UNPACKED_MB * BYTES_PER_MB;
// Every .xlsx and .ods is a zip package, which starts with the local file header "PK\x03\x04".
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const ODS_FILE = /\.ods$/i;
const XLS_FILE = /\.xls$/i;

/** What a sentence calls the workbook `file` names: an .ods or .xls workbook, or an .xlsx one (an .xlsm included). */
const formatOf = (file: string): string => (ODS_FILE.test(file) ? ".ods" : XLS_FILE.test(file) ? ".xls" : ".xlsx");

export interface OpenedWorkbook {
  sheets: SpreadsheetSheet[];
  note: string;
}

/** The file a call's `xlsx` names, or throws the sentence saying what is wrong with it. */
function requestedFile(request: unknown): string {
  const file = isRecord(request) ? request["file"] : undefined;
  if (typeof file !== "string") throw new Error('xlsx must be { "file": "artifacts/…/book.xlsx" }');
  if (!isArtifactsXlsxPath(file)) throw new Error(`xlsx.file "${cutText(file)}" must be a .xlsx, .xlsm, .xls or .ods file under artifacts/ in the workspace`);
  return file;
}

const tooLarge = (file: string, size: number): Error => new Error(`${cutText(file)} is ${size} bytes; opening a workbook reads at most ${MAX_XLSX_BYTES}`);

/** The bytes of `file`, read through `files.artifacts` within the size limit. */
async function fileBytes(file: string, artifacts: FileOps | null): Promise<Uint8Array> {
  if (!artifacts) throw new Error(`This host does not provide files.artifacts, so xlsx.file "${cutText(file)}" cannot be read`);
  const relPath = toArtifactsRelative(file);
  if (!(await artifacts.exists(relPath))) throw new Error(`xlsx.file "${cutText(file)}" does not exist`);
  const { size } = await artifacts.stat(relPath);
  if (size > MAX_XLSX_BYTES) throw tooLarge(file, size);
  const bytes = await artifacts.readBytes(relPath);
  if (bytes.length > MAX_XLSX_BYTES) throw tooLarge(file, bytes.length);
  return bytes;
}

/** The parsed workbook with its package's part names, a part's text, the features not kept, and the
 *  sentences its format adds to the reply. */
interface ParsedPackage {
  workbook: StoredXlsxWorkbook;
  parts: string[];
  partText: (part: string) => string;
  dropped: string[];
  formatNote: string;
}

const isContent = (value: unknown): value is Uint8Array => value instanceof Uint8Array;

/** The text of each part SheetJS kept (`bookFiles`), read off its `files` record, which its types do not declare. */
function packageParts(parsed: unknown): Pick<ParsedPackage, "parts" | "partText"> {
  const files = isRecord(parsed) && isRecord(parsed["files"]) ? parsed["files"] : {};
  const decoder = new TextDecoder();
  const partText = (part: string): string => {
    const entry = files[part];
    const content = isRecord(entry) ? entry["content"] : undefined;
    return isContent(content) ? decoder.decode(content) : "";
  };
  return { parts: Object.keys(files), partText };
}

/** Throws the sentence naming `file` unless `bytes` are a zip package that unpacks within the limit, or for an
 *  .xls, a compound file. */
function checkPackage(file: string, bytes: Uint8Array): void {
  const format = formatOf(file);
  if (XLS_FILE.test(file)) {
    const problem = xlsContainerProblem(bytes);
    if (problem !== null) throw new Error(`${cutText(file)} is not an .xls workbook: ${problem}`);
    return;
  }
  if (!ZIP_SIGNATURE.every((byte, index) => bytes[index] === byte)) throw new Error(`${cutText(file)} is not an ${format} workbook: it is not a zip package`);
  const unpacked = zipUnpackedBytes(bytes);
  if (unpacked === null) throw new Error(`${cutText(file)} could not be read as an ${format} workbook: its zip directory is missing or damaged`);
  if (unpacked > MAX_XLSX_UNPACKED_BYTES)
    throw new Error(`${cutText(file)} unpacks to ${unpacked} bytes; opening a workbook unpacks at most ${MAX_XLSX_UNPACKED_BYTES}`);
}

/** Throws the sentence naming `file` unless each part of the zip package `bytes` unpacks to exactly its declared size. */
async function checkUnpacking(file: string, bytes: Uint8Array): Promise<void> {
  if (XLS_FILE.test(file)) return;
  const problem = await zipInflateProblem(bytes);
  if (problem !== null) throw new Error(`${cutText(file)} could not be read as an ${formatOf(file)} workbook: ${problem}`);
}

type SheetJs = typeof import("xlsx");

const WORKBOOK_PART = "xl/workbook.xml";

/** The sheet names `workbookXml`'s sheet list declares, in order. */
const declaredSheetNames = (workbookXml: string): string[] =>
  declaredSheetElements(plainXmlMarkup(workbookXml)).flatMap(({ attributes }) => attributesOf(attributes).get("name") ?? []);

/** `bytes` read by SheetJS, with the parts, dropped features and reply sentences of the file's format. */
function readPackage(XLSX: SheetJs, file: string, bytes: Uint8Array): ParsedPackage {
  const read = (content: Uint8Array = bytes): StoredXlsxWorkbook =>
    XLSX.read(content, { type: "array", cellFormula: true, cellNF: true, xlfn: true, bookFiles: true, cellDates: false, cellHTML: false, cellStyles: true });
  if (XLS_FILE.test(file)) {
    const xls = xlsWorkbookStream(bytes);
    return { workbook: read(xls.readable), parts: [], partText: () => "", dropped: xls.dropped, formatNote: "" };
  }
  if (!ODS_FILE.test(file)) {
    const parsed = read();
    const parts = packageParts(parsed);
    const workbook = onlyDeclaredSheets(parsed, declaredSheetNames(parts.partText(WORKBOOK_PART)));
    if (typeof workbook === "string") throw new Error(workbook);
    return { workbook, ...parts, dropped: droppedFeatures(parts.parts, parts.partText), formatNote: "" };
  }
  // SheetJS keeps no parts of an .ods, so the package is read for them, and checked before SheetJS builds its cells.
  const parts = zipParts(XLSX.CFB.read(bytes, { type: "array" }));
  const tables = checkedOdsTables(parts);
  const ods = openedOds(read(), parts, tables);
  return { ...parts, workbook: ods.workbook, dropped: ods.dropped, formatNote: ods.note };
}

/** `bytes` parsed as an .xlsx, .xls or .ods workbook, or throws a sentence naming `file`. SheetJS is loaded only when a call opens a file. */
async function parsedPackage(file: string, bytes: Uint8Array): Promise<ParsedPackage> {
  checkPackage(file, bytes);
  await checkUnpacking(file, bytes);
  const XLSX = await import("xlsx");
  try {
    return readPackage(XLSX, file, bytes);
  } catch (error) {
    throw new Error(`${cutText(file)} could not be read as an ${formatOf(file)} workbook: ${errorMessage(error, "unknown error")}`, { cause: error });
  }
}

/** The worksheets opening `bytes` as `file` would give, by name, within the same limits and checks; or throws the
 *  sentence opening would. */
export async function openedSheetNames(file: string, bytes: Uint8Array): Promise<string[]> {
  if (bytes.length > MAX_XLSX_BYTES) throw tooLarge(file, bytes.length);
  return worksheetNames((await parsedPackage(file, bytes)).workbook);
}

/** The workbook a call's `xlsx` names, opened as sheets, with the reply's sentences; no sheets and no note without one. */
export async function openedWorkbook(request: unknown, artifacts: FileOps | null): Promise<OpenedWorkbook> {
  if (request === undefined) return { sheets: [], note: "" };
  const file = requestedFile(request);
  const { workbook, partText, dropped, formatNote } = await parsedPackage(file, await fileBytes(file, artifacts));
  const imported = importedWithTables(workbook, partText);
  const { report } = imported;
  const cutShort = new Set(report.sheets.filter((sheet) => sheet.rows < sheet.totalRows).map((sheet) => sheet.name));
  const kept = withImportedProtection(withImportedScenarios(withImportedDataTables(imported.sheets, partText), partText), partText, cutShort);
  if (kept.sheets.length === 0) throw new Error(`${cutText(file)} has no worksheets to open`);
  const laidOut = withImportedLayout(kept.sheets, partText);
  const filtered = withImportedAutoFilters(laidOut.sheets, partText);
  const sliced = withImportedSlicers(filtered.sheets, partText);
  const linked = withImportedHyperlinks(sliced.sheets, workbook.Sheets);
  const leftBehind = [hyperlinksDropped(linked.report), printSettingsDropped(partText)].flatMap((feature) => (feature === null ? [] : [feature]));
  const styled = withImportedStyles(linked.sheets, partText, cutShort);
  const pivoted = withImportedPivots(styled.sheets, partText);
  const ruled = formatOf(file) === ".xlsx" ? withImportedRules(pivoted.sheets, workbook.Sheets, partText) : null;
  const afterPivots = droppedAfterPivots(droppedAfterSlicers(dropped, sliced.report), pivoted.report);
  const notes = [
    xlsxImportNote(
      file,
      withoutReadCacheNames(report, sliced.report),
      [...(ruled === null ? afterPivots : droppedAfterRules(afterPivots)), ...leftBehind],
      imported.tables,
      formatOf(file) === ".xlsx",
    ),
    formatNote,
    splitPanesNote(laidOut.splitPanes),
    xlsxProtectionNote(kept.report),
    xlsxAutoFilterNote(filtered.report),
    xlsxSlicerNote(sliced.report),
    xlsxPivotNote(pivoted.report),
    xlsxStyleNote(styled.report),
    ruled === null ? "" : xlsxRulesNote(ruled.report),
  ];
  return { sheets: withinLoadedRowsOf(ruled?.sheets ?? pivoted.sheets, report.sheets), note: notes.join("") };
}

/** The opened sheets followed by the sheets the call gave, or throws when a given sheet takes an opened one's name. */
export function withOpenedSheets(opened: readonly SpreadsheetSheet[], given: unknown): unknown {
  if (opened.length === 0) return given;
  const extra: unknown[] = given === undefined ? [] : Array.isArray(given) ? given : [given];
  const openedNames = new Set(opened.map((sheet) => sheet.name.toUpperCase()));
  const clash = extra.find((sheet) => isRecord(sheet) && typeof sheet["name"] === "string" && openedNames.has(sheet["name"].toUpperCase()));
  if (isRecord(clash)) throw new Error(`Sheet "${cutText(String(clash["name"]))}" is also a sheet of the opened workbook; give it another name`);
  return [...opened, ...extra];
}
