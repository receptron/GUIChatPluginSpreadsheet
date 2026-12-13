// An edit of a saved workbook, end to end: read the file under the same lock the View's saves take,
// refuse a stale `baseVersion`, apply the edits, check the result as a create is checked, write it
// back over the same file, and tell the agent what changed.

import type { FileOps, ToolResult } from "gui-chat-protocol";
import { loadCustomFunctions } from "agentcalc/internal/customFunctions";
import { currentText, lockFor, parseSheetsText } from "./dispatch";
import { contentVersion, isStaleBase } from "./contentVersion";
import { isSpreadsheetArtifactPath, toArtifactsRelative } from "./paths";
import { readEdits, type WorkbookEdit } from "./editRequests";
import { applyWorkbookEdits, type EditedCell, type WorkbookEditOutcome, type WorkbookEditResult } from "./workbookEdits";
import { editNote } from "./editNote";
import { unchangedOrigins } from "./editOrigins";
import { editProblemsText } from "./editProblems";
import { cutText } from "./cutText";
import { mergedCellsNote, withWorkbookMerges, type SheetMergeReport } from "./mergedCells";
import { indexToColumn } from "agentcalc/internal/parser";
import type { SpreadsheetEditArgs, SpreadsheetSheet, SpreadsheetToolData } from "./types";
import { givenSettingsChange, withSettingsChange } from "./workbookSettingsCall";
import type { SettingsChange } from "./workbookSettings";

/** What an edit borrows from a create: its check of a workbook and the notes its reply carries. */
export interface EditChecks {
  validate: (sheets: SpreadsheetSheet[]) => void;
  notes: (sheets: SpreadsheetSheet[]) => Promise<string>;
  /** Makes the files the call's `export` asks for from the edited workbook, before it is written (throwing on a
   *  problem), giving what writes them afterwards and returns the reply's sentence about them. */
  exports: (sheets: SpreadsheetSheet[]) => Promise<() => Promise<string>>;
}

type FileEdit =
  | { kind: "conflict"; version: string }
  | { kind: "edited"; result: WorkbookEditResult; version: string; mergeNote: string; settingsNote: string; writeExports: () => Promise<string> };

/** What an edit call asks for: the edits, and the change to the workbook's settings (null for none). */
interface EditRequest {
  edits: WorkbookEdit[];
  settings: SettingsChange | null;
}

/** The written cells a merge pass left in place: a value written into a covered cell was dropped, not written. */
const keptWrites = (written: EditedCell[], reports: readonly SheetMergeReport[]): EditedCell[] => {
  const dropped = new Set(reports.flatMap(({ sheet, dropped: cells }) => cells.map((cell) => `${sheet}!${cell}`)));
  return written.filter(({ sheet, row, col }) => !dropped.has(`${sheet}!${indexToColumn(col)}${row + 1}`));
};

/** `sheets` with `edits` applied; as they are, nothing written or changed, for a call that changes only the settings. A sort
 *  and a paste of values read calculated values, so the workbook's own functions are loaded for one. */
async function editedSheets(sheets: SpreadsheetSheet[], edits: WorkbookEdit[]): Promise<WorkbookEditOutcome> {
  if (edits.length === 0) return { ok: true, sheets, written: [], cleared: [], changes: [], before: sheets, origins: unchangedOrigins(sheets.length) };
  if (!edits.some((edit) => edit.op === "sort" || edit.op === "pasteValues" || edit.op === "move" || edit.op === "removeDuplicates"))
    return applyWorkbookEdits(sheets, edits);
  const functions = await loadCustomFunctions(sheets);
  try {
    return applyWorkbookEdits(sheets, edits, functions);
  } finally {
    functions.dispose();
  }
}

/** Writes `outcome`'s sheets to the file, as a create writes a workbook: a value written into a merged block's covered
 *  cell dropped, and said so; the settings asked for applied; the files `export` asks for made first. */
async function writtenEdit(
  artifacts: FileOps,
  relPath: string,
  outcome: { ok: true } & WorkbookEditResult,
  settings: SettingsChange | null,
  checks: EditChecks,
): Promise<FileEdit> {
  const merged = withWorkbookMerges(outcome.sheets);
  const { reports } = merged;
  const { sheets, note: settingsNote } = withSettingsChange(merged.sheets, settings);
  const writeExports = await checks.exports(sheets);
  const text = JSON.stringify(sheets);
  await artifacts.write(relPath, text);
  const result = { ...outcome, sheets, written: keptWrites(outcome.written, reports) };
  return { kind: "edited", result, version: await contentVersion(text), mergeNote: mergedCellsNote(reports), settingsNote, writeExports };
}

/** Applies the edits to the file under its lock, or finds it changed since `baseVersion`. Throws, writing nothing, on any problem. */
async function editFile(artifacts: FileOps, path: string, request: EditRequest, baseVersion: string | undefined, checks: EditChecks): Promise<FileEdit> {
  const relPath = toArtifactsRelative(path);
  return lockFor(relPath)(async (): Promise<FileEdit> => {
    const current = await currentText(artifacts, relPath);
    if (current === null) throw new Error(`There is no saved workbook at ${cutText(path)}.`);
    const version = await contentVersion(current);
    if (isStaleBase(baseVersion, version)) return { kind: "conflict", version };
    const outcome = await editedSheets(parseSheetsText(current, path), request.edits);
    if (!outcome.ok) throw new Error(`Did not edit ${cutText(path)}, and nothing was written: ${editProblemsText(outcome.problems, "; ")}.`);
    checks.validate(outcome.sheets);
    return writtenEdit(artifacts, relPath, outcome, request.settings, checks);
  });
}

/** The account of what an edit changed, the workbook calculated with its own functions before and after the edit. */
async function changeNote(result: WorkbookEditResult): Promise<string> {
  const after = await loadCustomFunctions(result.sheets);
  try {
    const before = await loadCustomFunctions(result.before);
    try {
      return editNote(result, { after, before });
    } finally {
      before.dispose();
    }
  } finally {
    after.dispose();
  }
}

const conflictMessage = (path: string, baseVersion: string, version: string): string =>
  [
    `Did not edit spreadsheet ${cutText(path)}: it changed since version ${cutText(baseVersion)} (the user or another call edited it), and nothing was written.`,
    `Its version is now ${version}: read the file, then send the edits again with that baseVersion, or without baseVersion to apply them to the file as it is now.`,
  ].join(" ");

/** The edits a call asks for; none, and no problem, when it changes only the settings. */
const editsAsked = (raw: unknown, settings: SettingsChange | null): ReturnType<typeof readEdits> =>
  settings !== null && (raw === undefined || (Array.isArray(raw) && raw.length === 0)) ? { requests: [], problems: [] } : readEdits(raw);

/** Edits the workbook saved at `args.path`. */
export async function executeSpreadsheetEdit(
  artifacts: FileOps,
  args: SpreadsheetEditArgs,
  checks: EditChecks,
): Promise<ToolResult<SpreadsheetToolData, never>> {
  const { path, baseVersion } = args;
  if (!isSpreadsheetArtifactPath(path))
    throw new Error("path must be the saved workbook's .json file under artifacts/spreadsheets/, as the reply that created it names it.");
  const settings = givenSettingsChange(args.settings);
  const edits = editsAsked(args.edits, settings);
  if (edits.problems.length > 0) throw new Error(`Did not edit ${cutText(path)}, and nothing was written: ${editProblemsText(edits.problems, " ")}`);
  const edited = await editFile(artifacts, path, { edits: edits.requests, settings }, baseVersion, checks);
  if (edited.kind === "conflict") return { message: conflictMessage(path, baseVersion ?? "", edited.version) };
  const title = args.title || path;
  const [change, notes] = [await changeNote(edited.result), await checks.notes(edited.result.sheets)];
  const exported = await edited.writeExports();
  return {
    message: `Edited spreadsheet: ${title}. Saved to ${cutText(path)} (version ${edited.version}).${change}${edited.mergeNote}${edited.settingsNote}${notes}${exported}`,
    title,
    data: { sheets: path },
    instructions: "Acknowledge that the spreadsheet has been edited and the edited version is displayed to the user.",
  };
}
