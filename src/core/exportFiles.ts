// The files a call's `export` asks for, written through `files.artifacts` with the writers of the View's Download
// buttons, so a file holds what the button would download for the card opened fresh: each sheet's opening filter
// view applied, dates in the workbook's own order or else month first, as an `en` card writes them.

import type { FileOps } from "gui-chat-protocol";
import { loadCustomFunctions, type CustomFunctionSet } from "../engine/customFunctions";
import { openingFilters } from "./filteredEngineSheets";
import { exportNote, type WrittenExport } from "./exportNote";
import type { ExportTarget } from "./exportTargets";
import { toArtifactsRelative } from "./paths";
import type { SpreadsheetSheet } from "./types";

const UTF8_TEXT = new TextEncoder();
const MONTH_FIRST = false;

/** What one target's file holds. The writers, and SheetJS with them, are loaded only when a call writes a file. */
async function contentOf(target: ExportTarget, sheets: SpreadsheetSheet[], functions: CustomFunctionSet): Promise<Uint8Array> {
  const options = { customFunctions: functions, preferDDMMYYYY: MONTH_FIRST, filters: openingFilters(sheets) };
  if (target.sheetIndex === null) return (await import("../vue/excelDownload")).workbookFileBytes(sheets, options);
  const csv = (await import("../vue/csvDownload")).csvFileOf(sheets, target.sheetIndex, undefined, { ...options, withFormulas: false });
  return UTF8_TEXT.encode(csv?.text ?? "");
}

/** Writes one target's file, saying whether it replaced one. */
async function writtenFile(artifacts: FileOps, target: ExportTarget, sheets: SpreadsheetSheet[], functions: CustomFunctionSet): Promise<WrittenExport> {
  const relPath = toArtifactsRelative(target.file);
  const content = await contentOf(target, sheets, functions);
  const replaced = await artifacts.exists(relPath);
  await artifacts.write(relPath, content);
  return { file: target.file, sheetName: target.sheetIndex === null ? null : (sheets[target.sheetIndex]?.name ?? ""), replaced };
}

/** Writes each target's file from `sheets`, and the reply's sentence about them ("" for none). One after another: when
 *  the disk takes two names for one file (a case or Unicode form it folds), the later one wins and the reply says so. */
export async function writtenExports(artifacts: FileOps, sheets: SpreadsheetSheet[], targets: readonly ExportTarget[]): Promise<string> {
  if (targets.length === 0) return "";
  const functions = await loadCustomFunctions(sheets);
  try {
    const written = await targets.reduce<Promise<WrittenExport[]>>(
      async (done, target) => [...(await done), await writtenFile(artifacts, target, sheets, functions)],
      Promise.resolve([]),
    );
    return exportNote(written);
  } finally {
    functions.dispose();
  }
}
