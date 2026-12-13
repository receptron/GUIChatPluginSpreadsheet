// The files a call's `export` asks for, written through `files.artifacts` with the writers of the View's Download
// buttons, so a file holds what the button would download for the card opened fresh: each sheet's opening filter
// view applied, dates in the workbook's own order or else month first, as an `en` card writes them. A JSON file holds
// one sheet's records (sheetJson.ts). The files are made first (`madeExports`), before the call writes its workbook,
// so a sheet a JSON file cannot hold refuses the call with nothing written; then written (`writtenMadeExports`).

import type { FileOps } from "gui-chat-protocol";
import { loadCustomFunctions, type CustomFunctionSet } from "agentcalc/internal/customFunctions";
import { openingFilters } from "./filteredEngineSheets";
import { exportNote, type WrittenExport } from "./exportNote";
import type { ExportTarget } from "./exportTargets";
import { cutText } from "./cutText";
import { toArtifactsRelative } from "./paths";
import { odsShortfall } from "./odsShortfall";
import type { SpreadsheetSheet } from "./types";
import type { DownloadOptions } from "../vue/excelDownload";

const UTF8_TEXT = new TextEncoder();
const MONTH_FIRST = false;

/** The text of one sheet's .csv or JSON file. */
async function sheetText(target: ExportTarget, sheetIndex: number, sheets: SpreadsheetSheet[], options: DownloadOptions): Promise<string> {
  if (target.format === "csv")
    return (await import("../vue/csvDownload")).csvFileOf(sheets, sheetIndex, undefined, { ...options, withFormulas: false })?.text ?? "";
  try {
    return (await import("../vue/sheetJson")).jsonFileText(sheets, sheetIndex, options, target.format === "jsonl") ?? "";
  } catch (error) {
    throw new Error(`export "${cutText(target.file)}": ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

/** What one target's file holds, and what it could not keep. The writers, and SheetJS with them, are loaded only when a call writes a file. */
async function contentOf(target: ExportTarget, sheets: SpreadsheetSheet[], functions: CustomFunctionSet): Promise<{ content: Uint8Array; shortfall: string }> {
  const options = { customFunctions: functions, preferDDMMYYYY: MONTH_FIRST, filters: openingFilters(sheets) };
  if (target.format === "ods") {
    const { bytes, report } = (await import("../vue/odsDownload")).odsFile(sheets, options);
    return { content: bytes, shortfall: odsShortfall(report) };
  }
  if (target.sheetIndex === null) return { content: (await import("../vue/excelDownload")).workbookFileBytes(sheets, options), shortfall: "" };
  return { content: UTF8_TEXT.encode(await sheetText(target, target.sheetIndex, sheets, options)), shortfall: "" };
}

/** A file made and not yet written: where it goes, what it holds, and the sheet it holds (null for the whole workbook). */
export interface MadeExport {
  file: string;
  content: Uint8Array;
  sheetName: string | null;
  /** What the file could not keep, as a sentence; "" for nothing. */
  shortfall: string;
}

/** Each target's file made from `sheets`, one after another; throws, writing nothing, when a sheet cannot be written as asked. */
export async function madeExports(sheets: SpreadsheetSheet[], targets: readonly ExportTarget[]): Promise<MadeExport[]> {
  if (targets.length === 0) return [];
  const functions = await loadCustomFunctions(sheets);
  try {
    return await targets.reduce<Promise<MadeExport[]>>(async (done, target) => {
      const made = await done;
      const sheetName = target.sheetIndex === null ? null : (sheets[target.sheetIndex]?.name ?? "");
      made.push({ file: target.file, ...(await contentOf(target, sheets, functions)), sheetName });
      return made;
    }, Promise.resolve([]));
  } finally {
    functions.dispose();
  }
}

/** Writes one made file, saying whether it replaced one. */
async function writtenFile(artifacts: FileOps, made: MadeExport): Promise<WrittenExport> {
  const relPath = toArtifactsRelative(made.file);
  const replaced = await artifacts.exists(relPath);
  await artifacts.write(relPath, made.content);
  return { file: made.file, sheetName: made.sheetName, replaced, shortfall: made.shortfall };
}

/** Writes the made files, and the reply's sentence about them ("" for none). One after another: when the disk takes two
 *  names for one file (a case or Unicode form it folds), the later one wins and the reply says so. */
export async function writtenMadeExports(artifacts: FileOps, made: readonly MadeExport[]): Promise<string> {
  const written = await made.reduce<Promise<WrittenExport[]>>(async (done, file) => {
    const files = await done;
    files.push(await writtenFile(artifacts, file));
    return files;
  }, Promise.resolve([]));
  return exportNote(written);
}
