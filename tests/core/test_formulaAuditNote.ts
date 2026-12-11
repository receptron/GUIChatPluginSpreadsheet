// The formula audit in the reply: the always-on note, the audit asked for, and their bounds.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { executeSpreadsheet } from "../../src/core/plugin.ts";
import { askedAuditNote, AUDIT_SAMPLES, formulaAuditNote } from "../../src/core/formulaAuditNote.ts";
import { askedSheets } from "../../src/core/sheetsRequest.ts";
import { FORMULA_QUOTE_LIMIT } from "../../src/core/calculationErrors.ts";
import { ERROR_SAMPLES } from "../../src/core/listedFew.ts";
import type { PatternBreak } from "../../src/core/patternBreaks.ts";
import type { SpreadsheetArgs, SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";

const MICROSOFT: SpreadsheetSheet = {
  name: "S",
  data: [
    [{ v: 1 }, { v: 2 }, { v: "=A1*B1" }],
    [{ v: 3 }, { v: 4 }, { v: "=A2*B2" }],
    [{ v: 5 }, { v: 6 }, { v: "=A3*B3" }],
    [{ v: 7 }, { v: 8 }, { v: "=A4*B2" }],
  ],
};
const CLEAN: SpreadsheetSheet = {
  name: "S",
  data: [
    [{ v: 1 }, { v: "=A1*2" }],
    [{ v: 2 }, { v: "=A2*2" }],
    [{ v: "=SUM(A1:A2)" }, { v: "=SUM(B1:B2)" }],
  ],
};

const reply = async (sheets: SpreadsheetSheet[], asked: Partial<SpreadsheetArgs> = {}): Promise<string> =>
  (await executeSpreadsheet({}, { title: "t", sheets, ...asked })).message;

describe("the always-on formula audit note", () => {
  it("names C4 of Microsoft's example with the formula the pattern gives", async () => {
    assert.equal(
      await reply([MICROSOFT]),
      "Created spreadsheet: t Excel's error checking would flag these formula cells: S!C4 =A4*B2 differs from C2 and C3, whose pattern gives =A4*B4 here. Send audit for each sheet's full list; leave a cell as it is when it is meant to differ.",
    );
  });

  it("adds nothing for a clean workbook", async () => {
    assert.equal(await reply([CLEAN]), "Created spreadsheet: t");
    assert.equal(formulaAuditNote([]), "");
    assert.equal(formulaAuditNote([{ sheet: "S", breaks: [], omitted: [], empty: [] }]), "");
  });

  it("never names empty references unless audit asks for them", async () => {
    assert.equal(await reply([{ name: "S", data: [[{ v: "=A9+1" }]] }]), "Created spreadsheet: t");
  });

  it("names the first few and counts the rest, each formula cut", async () => {
    const long = `=A1*B1+${"A1+".repeat(60)}0`;
    const rows: StorableCell[][] = Array.from({ length: 20 }, (_, row) => [
      { v: row },
      { v: 1 },
      { v: row % 2 === 1 ? `=A${row + 1}*7+${"0+".repeat(60)}0` : `=A${row + 1}*B${row + 1}` },
    ]);
    const note = await reply([{ name: "S", data: rows }]);
    assert.match(note, new RegExp(`, and \\d+ more\\. Send audit`));
    assert.equal(note.match(/ S!C\d+ /g)?.length, ERROR_SAMPLES);
    assert.ok(!note.includes(long));
    assert.ok(note.length < ERROR_SAMPLES * 3 * FORMULA_QUOTE_LIMIT + 400, `${note.length} characters`);
  });
});

describe("one finding a cell", () => {
  // C4 both breaks the pattern of C5:C6 and leaves C3 out of its range; Excel marks it once.
  const TWICE: SpreadsheetSheet = {
    name: "S",
    data: [[{ v: 1 }], [{ v: 2 }], [{ v: 3 }], [{ v: "=SUM(C1:C2)" }], [{ v: "=$A$1*2" }], [{ v: "=$A$1*2" }]].map(([cell]) => [null, null, cell ?? null]),
  };

  it("names a cell two rules flag once, by the first rule, in the note and in the audit", async () => {
    const [always, asked] = [await reply([TWICE]), await reply([TWICE], { audit: true })];
    [always, asked].forEach((message) => {
      assert.equal(message.split("C4 =SUM(C1:C2)").length, 2, message);
      assert.match(message, /differs from C5 and C6/);
    });
  });
});

describe("the audit asked for", () => {
  it("lists every rule's findings, empty references included", async () => {
    const message = await reply([{ name: "S", data: [...(MICROSOFT.data ?? []), [null, null, { v: "=D9*2" }]] }], { audit: true });
    assert.match(
      message,
      / Formula audit, by Excel's error-checking rules .*: Sheet "S": C4 =A4\*B2 differs from C2 and C3, whose pattern gives =A4\*B4 here; C5 =D9\*2 reads D9, which is empty\.$/,
    );
    assert.ok(!message.includes("Excel's error checking would flag"));
  });

  it("says when nothing is found, and names sheets that are not there", async () => {
    assert.match(await reply([CLEAN], { audit: ["S", "Gone"] }), / Formula audit, .*: nothing found\. audit names no sheet of this workbook: "Gone"\.$/);
    assert.equal(askedAuditNote([], ["Gone"]), ' audit names no sheet of this workbook: "Gone".');
    assert.equal(askedAuditNote([], []), "");
  });

  it("caps each sheet's findings", () => {
    const breaks = Array.from({ length: AUDIT_SAMPLES + 3 }, (_, row): PatternBreak => ({
      cell: { row, col: 2 },
      kind: "inconsistent",
      written: "=X1",
      expected: "=Y1",
      pattern: [
        { row, col: 0 },
        { row, col: 1 },
      ],
    }));
    assert.match(askedAuditNote([{ sheet: "S", breaks, omitted: [], empty: [] }], []), /, and 3 more\.$/);
  });

  it("reads audit as profile is read, answering anything else", async () => {
    assert.deepEqual(askedSheets("audit", true), { request: { sheets: "all" }, problems: [] });
    assert.deepEqual(askedSheets("audit", "S").problems, ['audit must be true, or a list of sheet names such as ["Sales"], not the text "S".']);
    assert.match(await reply([CLEAN], { audit: [] as string[] }), /- audit is an empty list/);
  });
});
