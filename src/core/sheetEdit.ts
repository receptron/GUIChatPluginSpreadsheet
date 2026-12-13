// A workbook's sheets added, renamed, deleted and reordered as Excel's tab bar does it: a rename
// rewrites every formula that names the sheet, a delete turns references to it into `#REF!`
// (sheetReferenceEdit.ts), and a reorder rewrites nothing, since a 3-D span is read by tab position. Pure.

import { withSheetChange, type SheetChange } from "agentcalc/internal/sheetReferenceEdit";
import { VALIDATION_FORMULA_KEYS, withRuleFormulasRewritten } from "./conditionalFormatRewrite";
import { withFormulasRewritten } from "./formulaRewrite";
import { definitionBody, isDefinedNameSpec, isFormulaDefinition } from "agentcalc/internal/definedNames";
import type { DefinedNameSpec } from "agentcalc/internal/types";
import { withSheetOnReferences } from "agentcalc/internal/sheetlessReferences";
import { pivotsAfterSheetChange } from "./pivotShift";
import { tablesGoneWith } from "./tablesGone";
import { sheetNameProblem } from "./sheetNameRules";
import type { SpreadsheetSheet } from "./types";
import { withSettingsKeptFirst } from "./workbookSettings";

const NEW_SHEET_STEM = "Sheet";

/** The first of `Sheet1`, `Sheet2`, … that no sheet is named, compared without case. */
export function newSheetName(names: readonly string[]): string {
  const taken = new Set(names.map((name) => name.toLowerCase()));
  const free = Array.from({ length: names.length + 1 }, (_, index) => `${NEW_SHEET_STEM}${index + 1}`).find((name) => !taken.has(name.toLowerCase()));
  return free ?? `${NEW_SHEET_STEM}${names.length + 1}`;
}

/** The workbook with an empty sheet inserted after the sheet at `after`, and the new sheet's index. */
export function withSheetAdded(sheets: readonly SpreadsheetSheet[], after: number): { sheets: SpreadsheetSheet[]; index: number } {
  const index = Math.min(Math.max(after + 1, 0), sheets.length);
  const added: SpreadsheetSheet = { name: newSheetName(sheets.map((sheet) => sheet.name)), data: [] };
  return { sheets: withSettingsKeptFirst(sheets, [...sheets.slice(0, index), added, ...sheets.slice(index)]), index };
}

const namesOf = (sheets: readonly SpreadsheetSheet[]): string[] => sheets.map((sheet) => sheet.name);

/** A formula after `change`: its sheet prefixes followed, and on a delete its references to the deleted sheet's tables `#REF!`. */
function sheetChangeRewrite(sheets: readonly SpreadsheetSheet[], change: SheetChange): (formula: string) => string {
  const sheetNames = namesOf(sheets);
  const tablesGone = change.kind === "delete" ? tablesGoneWith(sheets, change.sheet) : (formula: string): string => formula;
  return (formula) => tablesGone(withSheetChange(formula, sheetNames, change));
}

/** A sheet with its conditional formats' and data validation's formulas (by `rewrite`) and its pivots' sources following `change`; a list it does not have stays absent. */
function withAsidesRewritten(
  sheet: SpreadsheetSheet,
  sheetNames: readonly string[],
  change: SheetChange,
  rewrite: (formula: string) => string,
): SpreadsheetSheet {
  const formats = sheet.conditionalFormats === undefined ? {} : { conditionalFormats: withRuleFormulasRewritten(sheet.conditionalFormats, rewrite) };
  const pivots = sheet.pivots === undefined ? {} : { pivots: pivotsAfterSheetChange(sheet.pivots, sheetNames, change) };
  const validations = sheet.validations === undefined ? {} : { validations: withRuleFormulasRewritten(sheet.validations, rewrite, VALIDATION_FORMULA_KEYS) };
  return { ...sheet, ...formats, ...pivots, ...validations };
}

/** The workbook with every formula following `change`: the cells', the names', the conditional formats', the data validation's and the pivots' sources. */
const rewritten = (sheets: readonly SpreadsheetSheet[], change: SheetChange): SpreadsheetSheet[] => {
  const rewrite = sheetChangeRewrite(sheets, change);
  return withFormulasRewritten(sheets, rewrite).map((sheet) => withAsidesRewritten(sheet, namesOf(sheets), change, rewrite));
};

/** The workbook with the sheet at `index` named `to` and every formula naming it following, or why it cannot be. */
export function withSheetRenamed(sheets: readonly SpreadsheetSheet[], index: number, to: string): SpreadsheetSheet[] | string {
  const sheet = sheets[index];
  if (sheet === undefined) return "there is no such sheet";
  if (sheet.name === to) return [...sheets];
  const problem = sheetNameProblem(
    to,
    namesOf(sheets).filter((_, position) => position !== index),
  );
  if (problem !== null) return problem;
  const renamed = rewritten(sheets, { kind: "rename", sheet: sheet.name, to });
  return renamed.with(index, { ...(renamed[index] ?? sheet), name: to });
}

/** The sheet whose `functions` a deleted sheet's are given to: the one before it, or the new first. */
const heirIndex = (index: number): number => Math.max(index - 1, 0);

/** The remaining sheets, the deleted sheet's workbook functions carried onto its heir. */
function withFunctionsInherited(remaining: SpreadsheetSheet[], deleted: SpreadsheetSheet, heir: number): SpreadsheetSheet[] {
  const kept = remaining[heir];
  if (deleted.functions === undefined || deleted.functions.length === 0 || kept === undefined) return remaining;
  return remaining.with(heir, { ...kept, functions: [...(kept.functions ?? []), ...deleted.functions] });
}

/** `sheet` with the references its names' definitions write without a sheet put on it, so they still name it once it is gone. */
function withNamesOnItsCells(sheet: SpreadsheetSheet): SpreadsheetSheet {
  if (!Array.isArray(sheet.names)) return sheet;
  const qualified = (spec: DefinedNameSpec): DefinedNameSpec =>
    isFormulaDefinition(spec.refersTo) ? { ...spec, refersTo: `=${withSheetOnReferences(definitionBody(spec.refersTo), sheet.name)}` } : spec;
  return { ...sheet, names: sheet.names.map((entry) => (isDefinedNameSpec(entry) ? qualified(entry) : entry)) };
}

/** The remaining sheets, the deleted sheet's workbook names carried onto its heir; its own sheet names go with it, as in Excel. */
function withNamesInherited(remaining: SpreadsheetSheet[], deleted: SpreadsheetSheet, heir: number): SpreadsheetSheet[] {
  const kept = remaining[heir];
  const carried = Array.isArray(deleted.names) ? deleted.names.filter((entry) => isDefinedNameSpec(entry) && entry.scope !== "sheet") : [];
  if (carried.length === 0 || kept === undefined) return remaining;
  return remaining.with(heir, { ...kept, names: [...(Array.isArray(kept.names) ? kept.names : []), ...carried] });
}

/** The workbook without the sheet at `index`, references to it `#REF!`, or why it cannot be (the last sheet stays). */
export function withSheetDeleted(sheets: readonly SpreadsheetSheet[], index: number): SpreadsheetSheet[] | string {
  const sheet = sheets[index];
  if (sheet === undefined) return "there is no such sheet";
  if (sheets.length === 1) return "a workbook keeps at least one sheet";
  const all = rewritten(sheets.with(index, withNamesOnItsCells(sheet)), { kind: "delete", sheet: sheet.name });
  const remaining = all.filter((_, position) => position !== index);
  return withSettingsKeptFirst(sheets, withNamesInherited(withFunctionsInherited(remaining, sheet, heirIndex(index)), all[index] ?? sheet, heirIndex(index)));
}

/** The objects a copied sheet may not hold, their names being the workbook's own: Excel renames them and the
 *  structured references to them on the copy, which a copy here does not do. */
const WORKBOOK_NAMED_OBJECTS: readonly ("tables" | "pivots" | "slicers")[] = ["tables", "pivots", "slicers"];

const holds = (field: unknown): boolean => field !== undefined && field !== null && !(Array.isArray(field) && field.length === 0);

/** `sheet` as its copy named `name` starts: everything of its own, and none of the workbook's (functions, settings,
 *  iterative calculation, workbook names). */
function copiedSheet(sheet: SpreadsheetSheet, name: string): SpreadsheetSheet {
  const copy: SpreadsheetSheet = { ...structuredClone(sheet), name };
  delete copy.functions;
  delete copy.settings;
  delete copy.iterativeCalculation;
  const own = (copy.names ?? []).filter((entry) => isDefinedNameSpec(entry) && entry.scope === "sheet");
  if (own.length > 0) copy.names = own;
  else delete copy.names;
  return copy;
}

/** The workbook with a copy of the sheet at `index`, named `name`, right after it, or why there can be none. The
 *  copy's formulas naming the sheet name the copy instead, as Excel's Move or Copy writes them; other sheets are unchanged. */
export function withSheetDuplicated(sheets: readonly SpreadsheetSheet[], index: number, name: string): { sheets: SpreadsheetSheet[]; index: number } | string {
  const sheet = sheets[index];
  if (sheet === undefined) return "there is no such sheet";
  const problem = sheetNameProblem(name, namesOf(sheets));
  if (problem !== null) return problem;
  const held = WORKBOOK_NAMED_OBJECTS.find((field) => holds(sheet[field]));
  if (held !== undefined) return `the sheet holds ${held}, whose names belong to the whole workbook; a copy of it is not made yet`;
  const change: SheetChange = { kind: "rename", sheet: sheet.name, to: name };
  const rewrite = (formula: string): string => withSheetChange(formula, namesOf(sheets), change);
  const [copied = sheet] = withFormulasRewritten([copiedSheet(sheet, name)], rewrite);
  const copy = withAsidesRewritten(copied, namesOf(sheets), change, rewrite);
  return { sheets: withSettingsKeptFirst(sheets, [...sheets.slice(0, index + 1), copy, ...sheets.slice(index + 1)]), index: index + 1 };
}

/** The workbook with the sheet at `from` moved to position `to`; formulas are unchanged. */
export function withSheetMoved(sheets: readonly SpreadsheetSheet[], from: number, to: number): SpreadsheetSheet[] {
  const sheet = sheets[from];
  if (sheet === undefined || to < 0 || to >= sheets.length || from === to) return [...sheets];
  const without = sheets.filter((_, position) => position !== from);
  return withSettingsKeptFirst(sheets, [...without.slice(0, to), sheet, ...without.slice(to)]);
}
