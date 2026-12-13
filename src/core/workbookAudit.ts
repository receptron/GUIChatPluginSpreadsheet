// The formula audit's part of the reply: the always-on note by Excel's default rules, or, when the
// agent asked for `audit`, every finding of the sheets it named. The workbook is calculated only when an
// audit is asked for: the always-on rules read the formulas and numbers as written.

import type { CustomFunctionSet } from "agentcalc/internal/customFunctions";
import { formulaAudit, type AuditSource } from "./formulaAudit";
import { askedAuditNote, formulaAuditNote } from "./formulaAuditNote";
import type { SheetsRequest } from "./sheetsRequest";
import { requestedSheets } from "./sheetsRequest";
import type { SpreadsheetSheet } from "./types";
import { calculatedWorkbook, type Workbook } from "./workbookCells";

/** `make`, called once, on first use. */
function once<T>(make: () => T): () => T {
  const made: T[] = [];
  return () => {
    if (made.length === 0) made.push(make());
    return made[0] ?? make();
  };
}

/** The reply's formula audit: always-on when `request` is null, else the full audit of the sheets asked for. */
export function workbookAuditNote(sheets: SpreadsheetSheet[], request: SheetsRequest, functions: CustomFunctionSet): string {
  const source: AuditSource = { sheets, calculated: once((): Workbook => calculatedWorkbook(sheets, functions)) };
  if (request === null)
    return formulaAuditNote(
      formulaAudit(
        source,
        sheets.map((_, index) => index),
        false,
      ),
    );
  const { indices, unknownSheets } = requestedSheets(source.calculated(), request);
  return askedAuditNote(formulaAudit(source, indices, true), unknownSheets);
}
