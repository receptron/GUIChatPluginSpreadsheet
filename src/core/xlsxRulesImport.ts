// An opened .xlsx file's notes, conditional formats and data validation put on its sheets, and the reply's
// sentence naming what was not kept. Pure: the parsed workbook and the package's parts come in.

import { cutText } from "./cutText";
import { listedFew } from "./listedFew";
import { worksheetParts } from "./xlsxDataTableImport";
import { worksheetConditionalFormats } from "./xlsxConditionalFormatImport";
import { differentialFormats } from "./xlsxDxfImport";
import { importedFormula } from "./xlsxFormulaImport";
import { worksheetNotes, type NoteSpec } from "./xlsxNoteImport";
import { worksheetValidations, type FormulaReader, type RuleNotKept } from "./xlsxValidationImport";
import type { SpreadsheetSheet } from "./types";

/** The most rules not kept the reply names before saying how many more there are. */
const LISTED = 10;
const NO_NAMES: ReadonlySet<string> = new Set();

interface RulesNotKept {
  sheet: string;
  kind: "conditional format" | "data validation rule";
  rule: RuleNotKept;
}

/** A sheet's rules of one kind left unread, the sheet holding more than `readLimit`. */
interface RulesUnread {
  sheet: string;
  kind: RulesNotKept["kind"];
  readLimit: number;
}

export interface RulesImportReport {
  notKept: RulesNotKept[];
  /** Notes left out past the limit, by sheet. */
  notesCut: { sheet: string; count: number }[];
  /** Each sheet's rules of a kind not read, the sheet holding more than are read. */
  unread: RulesUnread[];
}

/** A rule's formula as this engine reads it; null for none, or one reading another workbook or an Excel table. */
export const ruleFormulaReader: FormulaReader = (stored) => {
  if (stored.trim() === "") return null;
  const read = importedFormula(stored, NO_NAMES);
  return "formula" in read ? read.formula : null;
};

interface SheetRules {
  sheet: SpreadsheetSheet;
  notKept: RulesNotKept[];
  notesCut: number;
  unread: RulesUnread[];
}

/** The kinds of `sheet`'s rules left unread, from what each reader told. */
const unreadOf = (sheet: string, told: { kind: RulesNotKept["kind"]; readLimit?: number }[]): RulesUnread[] =>
  told.flatMap(({ kind, readLimit }) => (readLimit === undefined ? [] : [{ sheet, kind, readLimit }]));

/** `sheet` with what its worksheet holds: `xml` its markup, `cells` SheetJS's worksheet. */
function withRules(sheet: SpreadsheetSheet, xml: string, cells: Record<string, unknown>, dxfs: ReturnType<typeof differentialFormats>): SheetRules {
  const notes: { notes: NoteSpec[]; cut: number } = worksheetNotes(cells);
  const formats = worksheetConditionalFormats(xml, ruleFormulaReader, dxfs);
  const validations = worksheetValidations(xml, ruleFormulaReader);
  const added = {
    ...(notes.notes.length === 0 ? {} : { notes: notes.notes }),
    ...(formats.conditionalFormats.length === 0 ? {} : { conditionalFormats: formats.conditionalFormats }),
    ...(validations.validations.length === 0 ? {} : { validations: validations.validations }),
  };
  const tagged =
    (kind: RulesNotKept["kind"]) =>
    (rule: RuleNotKept): RulesNotKept => ({ sheet: sheet.name, kind, rule });
  const notKept = [...formats.notKept.map(tagged("conditional format")), ...validations.notKept.map(tagged("data validation rule"))];
  const unread = unreadOf(sheet.name, [
    { kind: "conditional format", readLimit: formats.readLimit },
    { kind: "data validation rule", readLimit: validations.readLimit },
  ]);
  return { sheet: { ...sheet, ...added }, notKept, notesCut: notes.cut, unread };
}

/** `sheets` with the notes, conditional formats and data validation of the file's worksheets, and what was not kept. */
export function withImportedRules(
  sheets: readonly SpreadsheetSheet[],
  worksheets: Readonly<Record<string, Record<string, unknown>>>,
  partText: (part: string) => string,
): { sheets: SpreadsheetSheet[]; report: RulesImportReport } {
  const parts = worksheetParts(partText("xl/workbook.xml"), partText("xl/_rels/workbook.xml.rels"));
  const dxfs = differentialFormats(partText("xl/styles.xml"));
  const read = sheets.map((sheet) => {
    const part = parts.get(sheet.name);
    return withRules(sheet, part === undefined ? "" : partText(part), worksheets[sheet.name] ?? {}, dxfs);
  });
  return {
    sheets: read.map(({ sheet }) => sheet),
    report: {
      notKept: read.flatMap(({ notKept }) => notKept),
      notesCut: read.flatMap(({ sheet, notesCut }) => (notesCut === 0 ? [] : [{ sheet: sheet.name, count: notesCut }])),
      unread: read.flatMap(({ unread }) => unread),
    },
  };
}

// What the file held that `withImportedRules` now reads, as `droppedFeatures` names it.
const RULE_FEATURES: ReadonlySet<string> = new Set(["comments and notes", "conditional formatting", "data validation"]);

/** `dropped` without the features this reads; a rule of them not kept is named by `xlsxRulesNote`. */
export const droppedAfterRules = (dropped: readonly string[]): string[] => dropped.filter((feature) => !RULE_FEATURES.has(feature));

const notKeptText = ({ sheet, kind, rule }: RulesNotKept): string =>
  `the ${kind} on ${JSON.stringify(cutText(sheet))}!${cutText(rule.range)} (${cutText(rule.reason)})`;

const unreadText = ({ sheet, kind, readLimit }: RulesUnread): string => `the ${kind}s on ${JSON.stringify(cutText(sheet))} (more than ${readLimit})`;

/** The reply's sentences about `report`, or "" when everything was kept. */
export function xlsxRulesNote(report: RulesImportReport): string {
  const cut = report.notesCut.map(({ sheet, count }) => `${count} on ${JSON.stringify(cutText(sheet))}`);
  return [
    report.notKept.length === 0 ? "" : ` Not kept from the file's rules: ${listedFew(report.notKept.map(notKeptText), ", ", LISTED)}.`,
    cut.length === 0 ? "" : ` Notes past the most a sheet keeps were left out: ${listedFew(cut, ", ", LISTED)}.`,
    report.unread.length === 0 ? "" : ` Not read, a sheet holding more rules than are read: ${listedFew(report.unread.map(unreadText), ", ", LISTED)}.`,
  ].join("");
}
