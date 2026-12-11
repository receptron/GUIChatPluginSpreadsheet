// The pasteValues edit: the rule (pasteValuesEdit.ts) in both directions, the op through applyWorkbookEdits and
// the tool call, and a generated property: an accepted paste leaves every cell of the workbook calculating to
// what it did (calculatedRange, the issue's ground truth), with no reference left in the range. The run prints
// its seed; rerun one with PASTE_VALUES_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pasteSpillProblem, pastedCells, pastedValue } from "../../src/core/pasteValuesEdit.ts";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.ts";
import { readEdits } from "../../src/core/editRequests.ts";
import { calculatedRange, parseRange } from "../../src/core/rangeValues.ts";
import { pluginCore } from "../../src/core/plugin.ts";
import { SPREADSHEET_ERRORS, SpreadsheetError } from "../../src/engine/spreadsheet-errors.ts";
import type { SpreadsheetCellValue, SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";
import { hostContext, memoryFiles } from "./memoryFiles.ts";
import { forTrials, pick, type Random } from "../engine/seededRandom.ts";

const block = (top: number, left: number, bottom: number, right: number) => ({ top, left, bottom, right });

const spill = (top: number, left: number, bottom: number, right: number) => ({ anchor: { row: top, col: left }, area: block(top, left, bottom, right) });

/** Rows written short: a bare value is the cell `{ v }`, an object or null as it is. */
const cells = (rows: StorableCell[][]): StorableCell[][] =>
  rows.map((row) => row.map((cell) => (cell === null || typeof cell === "object" ? cell : { v: cell })));

function applied(sheets: SpreadsheetSheet[], raw: unknown[]): SpreadsheetSheet[] | string[] {
  const read = readEdits(raw);
  assert.deepEqual(read.problems, []);
  const outcome = applyWorkbookEdits(sheets, read.requests);
  return outcome.ok ? outcome.sheets : outcome.problems;
}

const isSheets = (result: SpreadsheetSheet[] | string[]): result is SpreadsheetSheet[] => result.every((entry) => typeof entry !== "string");

describe("pastedValue", () => {
  it("keeps numbers, logical values and text that reads back as itself", () => {
    assert.equal(pastedValue(12.5, undefined, false), 12.5);
    assert.equal(pastedValue(0, "0.00%", false), 0);
    assert.equal(pastedValue(true, undefined, false), true);
    assert.equal(pastedValue(false, undefined, false), false);
    assert.equal(pastedValue("a", undefined, false), "a");
    assert.equal(pastedValue("TRUE", undefined, false), "TRUE");
    assert.equal(pastedValue("007", undefined, false), "007");
  });

  it("keeps text that would read as a number, date or formula as a constant formula, quotes doubled", () => {
    assert.equal(pastedValue("1,200", undefined, false), '="1,200"');
    assert.equal(pastedValue("01/05/2024", undefined, false), '="01/05/2024"');
    assert.equal(pastedValue("=A1", undefined, false), '="=A1"');
    assert.equal(pastedValue('=say "hi"', undefined, false), '="=say ""hi"""');
  });

  it("keeps such text as it is in a cell formatted as text, but never one that starts with =", () => {
    assert.equal(pastedValue("1,200", "@", false), "1,200");
    assert.equal(pastedValue("=A1", "@", false), '="=A1"');
  });

  it("writes an error as its code, empty text as a formula giving it, and a blank or unreadable answer as a blank cell", () => {
    SPREADSHEET_ERRORS.forEach((code) => assert.equal(pastedValue(new SpreadsheetError(code), undefined, false), `=${code}`));
    [null, undefined, Number.NaN, Number.POSITIVE_INFINITY].forEach((value) => assert.equal(pastedValue(value, undefined, false), ""));
    assert.equal(pastedValue("", undefined, false), '=""');
  });
});

describe("pasteSpillProblem", () => {
  it("allows a range that holds a spill whole, or misses it", () => {
    assert.equal(pasteSpillProblem([], block(0, 0, 5, 5)), null);
    assert.equal(pasteSpillProblem([spill(1, 1, 3, 2)], block(0, 0, 3, 2)), null);
    assert.equal(pasteSpillProblem([spill(1, 1, 3, 2)], block(4, 0, 9, 9)), null);
  });

  it("refuses a range that cuts a spill, whether it holds its anchor or not", () => {
    assert.match(
      String(pasteSpillProblem([spill(1, 1, 3, 2)], block(0, 0, 1, 1))),
      /part of the answer spilled over B2:C4: paste the whole answer or none of it/,
    );
    assert.match(String(pasteSpillProblem([spill(1, 1, 3, 2)], block(3, 2, 3, 2))), /B2:C4/);
  });
});

describe("pastedCells", () => {
  const source = {
    stored: cells([
      [1, "=A1*2", { v: "=A1", f: "0.0%", s: { bold: true } }, "=SEQUENCE(2)"],
      ["x", null, "=DATE(2024,1,5)", null],
    ]),
    values: [
      [1, 2, 1, 1],
      ["x", null, 45296, 2],
    ],
    shown: [
      [1, 2, "100.0%", 1],
      ["x", null, "01/05/2024", 2],
    ],
    spills: [spill(0, 3, 1, 3)],
    preferDDMMYYYY: false,
  };

  it("writes each formula and spilled cell with its value, its own format and style, or the format it shows in", () => {
    assert.deepEqual(pastedCells(source, block(0, 0, 1, 3)), [
      { row: 0, col: 1, cell: { v: 2 } },
      { row: 0, col: 2, cell: { v: 1, f: "0.0%", s: { bold: true } } },
      { row: 0, col: 3, cell: { v: 1 } },
      { row: 1, col: 2, cell: { v: 45296, f: "MM/DD/YYYY" } },
      { row: 1, col: 3, cell: { v: 2 } },
    ]);
  });

  it("writes nothing for a range of values, past the sheet's cells, or of a sheet with none", () => {
    assert.deepEqual(pastedCells(source, block(0, 0, 1, 0)), []);
    assert.deepEqual(pastedCells(source, block(50, 50, 1_000_000, 16_000)), []);
    assert.deepEqual(pastedCells({ ...source, stored: [], values: [], shown: [], spills: [] }, block(0, 0, 9, 9)), []);
  });
});

const book = (): SpreadsheetSheet[] => [
  { name: "Raw", data: cells([[" a "], ["b  "], [3]]) },
  {
    name: "Clean",
    data: cells([
      ["=TRIM(Raw!A1)", "=SEQUENCE(2,2)", null, "=1/0"],
      ["=TRIM(Raw!A2)", null, null, '="="&"A1"'],
      ["=Raw!A3*2", "plain", { v: "=DATE(2024,1,5)", s: { fill: "#FFF2CC" } }, '=TEXT(1200,"#,##0")'],
    ]),
    arrayFormulas: ["E1:E2"],
  },
];

describe("applyWorkbookEdits: pasteValues", () => {
  it("freezes the range so a deleteSheet of what it read leaves no #REF!", () => {
    const result = applied(book(), [
      { op: "pasteValues", range: "Clean!A1:D3" },
      { op: "deleteSheet", sheet: "Raw" },
    ]);
    assert.ok(isSheets(result), result.join(" | "));
    assert.deepEqual(
      result[0]?.data,
      cells([
        ["a", 1, 2, "=#DIV/0!"],
        ["b", 3, 4, '="=A1"'],
        [6, "plain", { v: 45296, f: "MM/DD/YYYY", s: { fill: "#FFF2CC" } }, '="1,200"'],
      ]),
    );
  });

  it("turns a whole array formula into its values, and refuses part of one or part of a spill", () => {
    const sheets = book();
    sheets[1]?.data[0]?.push({ v: "=A1:A2" });
    const whole = applied(sheets, [{ op: "pasteValues", range: "Clean!E1:E2" }]);
    assert.ok(isSheets(whole), whole.join(" | "));
    assert.equal(whole[1]?.arrayFormulas, undefined);
    assert.deepEqual([whole[1]?.data[0]?.[4], whole[1]?.data[1]?.[4]], [{ v: "a" }, { v: "b" }]);
    assert.deepEqual(applied(sheets, [{ op: "pasteValues", range: "Clean!E1" }]), [
      "edit 1 (pasteValues): it would change part of the array formula over E1:E2, which Excel does not allow; paste the whole range or none of it",
    ]);
    assert.match(String(applied(book(), [{ op: "pasteValues", range: "Clean!B1:B2" }])), /part of the answer spilled over B1:C2/);
  });

  it("refuses a paste over a cell another edit of the call writes, and a range that names no sheet", () => {
    assert.match(
      String(
        applied(book(), [
          { op: "set", cell: "Clean!A1", v: "=Raw!A3" },
          { op: "pasteValues", range: "Clean!A1:A3" },
        ]),
      ),
      /edits 1 and 2 conflict/,
    );
    assert.match(String(applied(book(), [{ op: "pasteValues", range: "Nope!A1" }])), /no sheet named "Nope"/);
    assert.match(String(applied(book(), [{ op: "pasteValues", range: "A1:" }])), /is not a cell or range/);
  });
});

describe("pasteValues through the tool call", () => {
  it("answers with the cells written, and a later deleteSheet in another call turns nothing to #REF!", async () => {
    const files = memoryFiles();
    const created = await pluginCore.execute(hostContext(files), { title: "Clean", sheets: book() });
    const path = /Saved to (\S+) \(version/.exec(created.message)?.[1] ?? "";
    const paste = await pluginCore.execute(hostContext(files), { title: "Clean", path, edits: [{ op: "pasteValues", range: "Clean!A1:A3" }] });
    assert.match(paste.message, /Pasted values over Clean!A1:A3, replacing 3 formula or spilled cell\(s\) with what they calculated to\./);
    assert.match(paste.message, /Cells written \(3\), recalculated: Clean!A1 = "a"; Clean!A2 = "b"; Clean!A3 = 6\./);
    const removed = await pluginCore.execute(hostContext(files), { title: "Clean", path, edits: [{ op: "deleteSheet", sheet: "Raw" }] });
    assert.match(removed.message, /turning 0 formula\(s\) that named it to #REF!/);
  });
});

describe("pasteValues keeps a cell's own format", () => {
  it("for text and logicals, whose format no number shows", () => {
    const sheets: SpreadsheetSheet[] = [
      {
        name: "S",
        data: [
          [
            { v: '="x"', f: "@" },
            { v: "=TRUE()", f: "0.00" },
            { v: '="1,200"', f: "@" },
          ],
        ],
      },
    ];
    const [after] = applied(sheets, [{ op: "pasteValues", range: "S!A1:C1" }]);
    assert.ok(after !== undefined && typeof after === "object");
    assert.deepEqual(after.data, [
      [
        { v: "x", f: "@" },
        { v: true, f: "0.00" },
        { v: "1,200", f: "@" },
      ],
    ]);
  });
});

const SEED = Number(process.env["PASTE_VALUES_SEED"] ?? Date.now() % 1_000_000);
const TRIALS = 60;
const ROWS = 5;
const COLS = 4;

const rawValue = (random: Random): SpreadsheetCellValue => pick(random, [Math.round(random() * 20) - 5, " padded ", "x", true, "01/02/2024", "1,500", 0, ""]);

const FORMULAS: readonly ((row: number) => string)[] = [
  (row) => `=Raw!A${row}*2`,
  (row) => `=TRIM(Raw!A${row})`,
  (row) => `=UPPER(Raw!A${row})`,
  () => "=1/0",
  () => "=NA()",
  (row) => `=DATE(2024,1,${row})`,
  (row) => `=TEXT(Raw!A${row},"#,##0")`,
  () => '="="&"B2"',
  () => '="say ""hi"""',
  () => "=SEQUENCE(2,2)",
  (row) => `=IF(ISNUMBER(Raw!A${row}),Raw!A${row}>3,"")`,
  (row) => `=Raw!A${row}`,
  (row) => `=Clean!A${row}&"!"`,
];

function generatedBook(random: Random): SpreadsheetSheet[] {
  // Raw's readers of Clean tell a pasted "" from a blank; Clean reads only Raw!A, so no reference goes round a loop.
  const raw = Array.from({ length: ROWS }, (_, row) => [
    { v: rawValue(random) },
    { v: `=ISBLANK(Clean!B${row + 1})` },
    { v: `=COUNTA(Clean!A${row + 1}:D${row + 1})` },
  ]);
  const clean = Array.from({ length: ROWS }, (_, row) =>
    Array.from({ length: COLS }, (): StorableCell => {
      const draw = random();
      if (draw < 0.2) return null;
      if (draw < 0.3) return { v: "kept" };
      return { v: pick(random, FORMULAS)(row + 1), ...(random() < 0.2 ? { f: pick(random, ["0.00", "0%", "yyyy-mm-dd", "@"]) } : {}) };
    }),
  );
  return [
    { name: "Raw", data: raw },
    { name: "Clean", data: clean },
  ];
}

/** Every sheet's cells as calculatedRange reads them, over the area the generator fills and the spills past it. */
const everything = (sheets: SpreadsheetSheet[]): unknown =>
  sheets.map((sheet) => calculatedRange(sheets, `'${sheet.name}'!A1:${String.fromCodePoint(65 + COLS + 1)}${ROWS + 2}`));

const isConstantFormula = (text: string): boolean => /^=(#[A-Z0-9/!?_]+|"(?:[^"]|"")*")$/.test(text);

describe(`pasteValues against the calculation (seed ${SEED})`, () => {
  it("leaves every cell calculating to what it did, and no reference in the range", () => {
    const accepted = { count: 0 };
    forTrials(SEED, TRIALS, (random) => {
      const sheets = generatedBook(random);
      const [top, left] = [Math.floor(random() * ROWS), Math.floor(random() * COLS)];
      const range = `Clean!${String.fromCodePoint(65 + left)}${top + 1}:${String.fromCodePoint(65 + left + Math.floor(random() * (COLS - left)))}${top + 1 + Math.floor(random() * (ROWS - top))}`;
      const result = applied(sheets, [{ op: "pasteValues", range }]);
      if (!isSheets(result)) {
        assert.match(result.join(" | "), /spilled over/, `seed ${SEED}: ${range} ${JSON.stringify(sheets)}`);
        return;
      }
      accepted.count += 1;
      assert.deepEqual(everything(result), everything(sheets), `seed ${SEED}: ${range} ${JSON.stringify(sheets)}`);
      const leftOver = referencesIn(result, range);
      assert.deepEqual(leftOver, [], `seed ${SEED}: ${range} left formulas reading cells`);
    });
    assert.ok(accepted.count > TRIALS / 2, `seed ${SEED}: only ${accepted.count} pastes accepted`);
  });
});

/** The formulas left in `range` that are not constants. */
function referencesIn(sheets: SpreadsheetSheet[], range: string): string[] {
  const area = parseRange(range);
  assert.ok(area !== null);
  const rows = (sheets[1]?.data ?? []).slice(area.startRow, area.endRow + 1);
  const values = rows.flatMap((row) => row.slice(area.startCol, area.endCol + 1).map((cell) => (cell !== null && typeof cell === "object" ? cell.v : cell)));
  return values.filter((value): value is string => typeof value === "string" && value.startsWith("=") && !isConstantFormula(value));
}
