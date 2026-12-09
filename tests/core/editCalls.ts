// One call of applyWorkbookEdits from what a tool call would send, for the table tests: the edits read,
// then applied (failing the test when refused) or refused (failing it when applied).

import assert from "node:assert/strict";
import { applyWorkbookEdits, type WorkbookEditResult } from "../../src/core/workbookEdits.js";
import { readEdits, type WorkbookEdit } from "../../src/core/editRequests.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

/** The edits read from what a tool call would send; a test of a malformed entry is in test_editRequests. */
const editsRead = (raw: unknown[]): WorkbookEdit[] => {
  const read = readEdits(raw);
  assert.deepEqual(read.problems, [], "the edits are readable");
  return read.requests;
};

const editsApplied = (raw: unknown[], sheets: SpreadsheetSheet[]): WorkbookEditResult => {
  const outcome = applyWorkbookEdits(sheets, editsRead(raw));
  assert.ok(outcome.ok, `expected the edits to apply: ${outcome.ok ? "" : outcome.problems.join(" | ")}`);
  return outcome;
};

const editsRefused = (raw: unknown[], sheets: SpreadsheetSheet[]): string[] => {
  const outcome = applyWorkbookEdits(sheets, editsRead(raw));
  assert.equal(outcome.ok, false, "expected the edits to be refused");
  return outcome.ok ? [] : outcome.problems;
};

interface EditCalls {
  edits: (raw: unknown[]) => WorkbookEdit[];
  applied: (raw: unknown[], sheets?: SpreadsheetSheet[]) => WorkbookEditResult;
  refused: (raw: unknown[], sheets?: SpreadsheetSheet[]) => string[];
}

/** The three helpers with `workbook` as the sheets a call edits when a test gives none. */
export const editCallsOn = (workbook: () => SpreadsheetSheet[]): EditCalls => ({
  edits: editsRead,
  applied: (raw: unknown[], sheets: SpreadsheetSheet[] = workbook()): WorkbookEditResult => editsApplied(raw, sheets),
  refused: (raw: unknown[], sheets: SpreadsheetSheet[] = workbook()): string[] => editsRefused(raw, sheets),
});
