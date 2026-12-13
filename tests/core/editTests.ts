// What the edit-op tests share: a block of cells, an axis change, and an edit list run through applyWorkbookEdits.

import assert from "node:assert/strict";
import type { SheetAxisChange } from "agentcalc/internal/referenceShift";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.ts";
import { readEdits } from "../../src/core/editRequests.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";

export const block = (top: number, left: number, bottom: number, right: number) => ({ top, left, bottom, right });

export const axisChange = (sheet: string, axis: SheetAxisChange["axis"], kind: SheetAxisChange["kind"], at: number, count = 1): SheetAxisChange => ({
  sheet,
  axis,
  kind,
  at,
  count,
});

/** The sheets `raw` edits leave, or the problems they were refused with; the edits themselves must read cleanly. */
export function applied(sheets: SpreadsheetSheet[], raw: unknown[]): SpreadsheetSheet[] | string[] {
  const read = readEdits(raw);
  assert.deepEqual(read.problems, []);
  const outcome = applyWorkbookEdits(sheets, read.requests);
  return outcome.ok ? outcome.sheets : outcome.problems;
}
