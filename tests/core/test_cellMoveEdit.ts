// The move edit: the reference rule (cellMove.ts, withReferencesMoved) and the workbook move (cellMoveEdit.ts) in
// both directions, the op through applyWorkbookEdits and the tool call, and a generated property: after a move to
// cells nothing reads, every cell left where it was calculates to what it did, and each moved cell calculates at
// its new place to what it did at its old one (calculatedRange). The run prints its seed; rerun with MOVE_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { movedReference, type CellMove } from "../../src/engine/cellMove.ts";
import { withReferencesMoved } from "../../src/engine/referenceShift.ts";
import { withBlockMoved, type CellMovePlan } from "../../src/core/cellMoveEdit.ts";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.ts";
import { readEdits } from "../../src/core/editRequests.ts";
import { calculatedRange } from "../../src/core/rangeValues.ts";
import { pluginCore } from "../../src/core/plugin.ts";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";
import { hostContext, memoryFiles } from "./memoryFiles.ts";
import { forTrials, pick, type Random } from "../engine/seededRandom.ts";

const area = (top: number, left: number, bottom: number, right: number) => ({ top, left, bottom, right });

/** Data!A1:B2 moved three columns right on Data. */
const RIGHT: CellMove = { sheet: "Data", area: area(1, 1, 2, 2), toSheet: "Data", rows: 0, cols: 3 };
const HOME = { sheet: "Data", sheetNames: ["Data", "Other"] };

const moved = (formula: string, move: CellMove = RIGHT, home = HOME, writtenOn?: string): string => withReferencesMoved(formula, home, move, writtenOn);

describe("movedReference", () => {
  it("moves a reference whose cells all lie in the block, onto the sheet it lands on", () => {
    assert.deepEqual(movedReference("Data", area(1, 1, 2, 2), RIGHT), { kind: "moved", sheet: "Data", area: area(1, 4, 2, 5) });
    assert.deepEqual(movedReference("Data", area(2, 2, 2, 2), { ...RIGHT, toSheet: "Other" }), { kind: "moved", sheet: "Other", area: area(2, 5, 2, 5) });
  });

  it("turns a reference wholly in the cells the paste replaced to #REF!, and leaves any other", () => {
    assert.deepEqual(movedReference("Data", area(1, 5, 1, 5), RIGHT), { kind: "gone" });
    [
      ["Data", area(1, 1, 3, 2)],
      ["Data", area(1, 3, 1, 4)],
      ["Other", area(1, 1, 1, 1)],
      ["Other", area(1, 5, 1, 5)],
      ["Data", area(3, 5, 3, 5)],
    ].forEach(([sheet, read]) => assert.equal(movedReference(String(sheet), typeof read === "object" ? read : area(0, 0, 0, 0), RIGHT), null));
  });

  it("moves a reference in both the block and the destination with the block", () => {
    const overlapping: CellMove = { ...RIGHT, cols: 1 };
    assert.deepEqual(movedReference("Data", area(1, 2, 1, 2), overlapping), { kind: "moved", sheet: "Data", area: area(1, 3, 1, 3) });
  });
});

describe("withReferencesMoved", () => {
  it("follows the block, keeping each $ and the range's own spelling", () => {
    assert.equal(moved("=A1+$B$2"), "=D1+$E$2");
    assert.equal(moved("=SUM(A1:B2)"), "=SUM(D1:E2)");
    assert.equal(moved("=SUM($A1 : B$2)"), "=SUM($D1 : E$2)");
    assert.equal(moved("=Data!A1"), "=Data!D1");
    assert.equal(moved("=B2:A1"), "=E2:D1");
    assert.equal(moved("=SUM(B$2:$A1)"), "=SUM(E$2:$D1)");
  });

  it("names the sheet a reference lands on when it is not the formula's", () => {
    const across: CellMove = { ...RIGHT, toSheet: "Other" };
    assert.equal(moved("=A1*2", across), "=Other!D1*2");
    assert.equal(moved("=A1*2", across, { ...HOME, sheet: "Other" }), "=A1*2");
    assert.equal(moved("=Data!A1*2", across, { ...HOME, sheet: "Other" }), "=Other!D1*2");
    assert.equal(moved("=SUM(A1:Data!B2)", across, { ...HOME, sheet: "Other" }), "=SUM(A1:Data!B2)");
    assert.equal(
      moved("=SUM('Data'!A1:B2)", { ...RIGHT, toSheet: "My Sheet" }, { sheet: "Other", sheetNames: ["Data", "Other", "My Sheet"] }),
      "=SUM('My Sheet'!D1:E2)",
    );
  });

  it("keeps a moved formula reading the cells it read, naming their sheet when it changes sheet", () => {
    const across: CellMove = { ...RIGHT, toSheet: "Other" };
    assert.equal(moved("=A1+C5+SUM(F:F)", across, HOME, "Other"), "=D1+Data!C5+SUM(Data!F:F)");
    assert.equal(moved("=Other!A1+Data!C5", across, HOME, "Other"), "=Other!A1+Data!C5");
    assert.equal(moved("=#REF!A1+A1", across, HOME, "Other"), "=#REF!A1+D1");
  });

  it("moves a whole column or row with a block that spans it", () => {
    const column: CellMove = { sheet: "Data", area: area(1, 1, 1_048_576, 2), toSheet: "Data", rows: 0, cols: 3 };
    assert.equal(moved("=SUM(A:A)+SUM($A:B)+A5", column), "=SUM(D:D)+SUM($D:E)+D5");
    assert.equal(moved("=SUM(E:E)", column), "=SUM(#REF!)");
    const row: CellMove = { sheet: "Data", area: area(1, 1, 1, 16_384), toSheet: "Other", rows: 4, cols: 0 };
    assert.equal(moved("=SUM(1:1)+SUM(1:2)", row), "=SUM(Other!5:5)+SUM(1:2)");
  });

  it("turns a reference to the cells the paste replaced to #REF!", () => {
    assert.equal(moved("=E1+1"), "=#REF!+1");
    assert.equal(moved("=Data!D1:E2", RIGHT, { ...HOME, sheet: "Other" }), "=Data!#REF!");
  });

  it("leaves a reference partly in the block, a whole column or row, a 3-D span, text and other sheets alone", () => {
    [
      "=#REF!A1",
      "=SUM(#REF!A1:B2)",
      "=SUM(A1:A3)",
      "=SUM(A:A)",
      "=SUM(1:2)",
      "=SUM(Data:Other!A1)",
      "=SUM(Other!A1:Data!B2)",
      '="A1"',
      "=Other!A1",
      "=C3",
      "=NOSUCH!A1",
    ].forEach((formula) => assert.equal(moved(formula), formula));
  });
});

const plan = (from: number, block: ReturnType<typeof area>, to: number, top: number, left: number): CellMovePlan => ({ from, area: block, to, top, left });

const blockMoveBook = (): SpreadsheetSheet[] => [
  {
    name: "Data",
    data: [
      [1, 2, "=A1+B1"],
      [3, 4],
    ],
    names: [{ name: "Rate", refersTo: "=Data!$B$1" }],
    notes: [
      { cell: "A1", text: "moves" },
      { cell: "E1", text: "replaced" },
      { cell: "C1", text: "stays" },
    ],
    conditionalFormats: [{ range: "H1:H2", type: "formula", formula: "=$A$1>0", style: { bold: true } }],
    validations: [{ range: "H3", type: "list", source: "=$A$1:$B$1" }],
  },
  { name: "Other", data: [["=SUM(Data!A1:B2)"]], pivots: [{ source: "Data!A1:B2", at: "F1", rows: ["x"], values: ["y"] }] },
];

describe("withBlockMoved", () => {
  it("moves the cells and notes, empties the source and makes every formula, name, rule and pivot follow", () => {
    const after = withBlockMoved(blockMoveBook(), plan(0, area(0, 0, 1, 1), 0, 0, 3), [[], []]);
    assert.ok(Array.isArray(after));
    const [data, other] = after;
    assert.deepEqual(data?.data, [
      [null, null, "=D1+E1", 1, 2],
      [null, null, null, 3, 4],
    ]);
    assert.deepEqual(data?.names, [{ name: "Rate", refersTo: "=Data!$E$1" }]);
    assert.deepEqual(data?.notes, [
      { cell: "D1", text: "moves" },
      { cell: "C1", text: "stays" },
    ]);
    assert.deepEqual(data?.conditionalFormats, [{ range: "H1:H2", type: "formula", formula: "=$D$1>0", style: { bold: true } }]);
    assert.deepEqual(data?.validations, [{ range: "H3", type: "list", source: "=$D$1:$E$1" }]);
    assert.deepEqual(other?.data, [["=SUM(Data!D1:E2)"]]);
    assert.deepEqual(other?.pivots, [{ source: "Data!D1:E2", at: "F1", rows: ["x"], values: ["y"] }]);
  });

  it("carries the block to another sheet, adding rows only for the cells it writes", () => {
    const after = withBlockMoved(blockMoveBook(), plan(0, area(0, 0, 0, 2), 1, 2, 1), [[], []]);
    assert.ok(Array.isArray(after));
    assert.deepEqual(after[0]?.data, [
      [null, null, null],
      [3, 4],
    ]);
    assert.deepEqual(after[1]?.data, [["=SUM(Data!A1:B2)"], [], [null, 1, 2, "=B3+C3"]]);
    assert.deepEqual(after[1]?.notes, [
      { cell: "B3", text: "moves" },
      { cell: "D3", text: "stays" },
    ]);
    assert.deepEqual(after[0]?.names, [{ name: "Rate", refersTo: "=Other!$C$3" }]);
  });

  it("leaves the workbook as it was when moved onto itself", () => {
    assert.deepEqual(withBlockMoved(blockMoveBook(), plan(0, area(0, 0, 1, 2), 0, 0, 0), [[], []]), blockMoveBook());
  });

  it("refuses to cut a merged block, an array formula, a table, a pivot, a rule's range or part of a spill", () => {
    const refused = (sheet: Partial<SpreadsheetSheet>, block = area(0, 0, 1, 1), spills: ReturnType<typeof area>[] = []): unknown =>
      withBlockMoved([{ name: "S", data: [[1]], ...sheet }], plan(0, block, 0, 5, 5), [spills]);
    assert.match(String(refused({ merges: ["B2:C2"] })), /a merged block covers B2:C2/);
    assert.match(String(refused({ arrayFormulas: ["A2:A3"] })), /an array formula covers A2:A3/);
    assert.match(String(refused({ tables: [{ name: "T", range: "A1:C4" }] })), /a table covers A1:C4/);
    assert.match(String(refused({ pivots: [{ source: "X!A1:B2", at: "B1", rows: [], values: [] }] })), /a pivot table covers B1/);
    assert.match(String(refused({ conditionalFormats: [{ range: "F6:F9", type: "dataBar" }] })), /a conditional format covers F6:F9/);
    assert.match(String(refused({ validations: [{ range: "A1:A9", type: "checkbox" }] })), /a data validation rule covers A1:A9/);
    assert.match(String(refused({ conditionalFormats: [{ range: "A:A", type: "dataBar" }] }, area(4, 0, 4, 0))), /a conditional format covers A1:A1048576/);
    assert.match(String(refused({}, area(0, 0, 1, 1), [area(1, 0, 3, 0)])), /cuts the answer spilled over A2:A4/);
    assert.match(String(refused({}, area(0, 0, 0, 0), [area(5, 5, 5, 7)])), /cuts the answer spilled over F6:H6/);
    const anchorOnly = withBlockMoved([{ name: "S", data: [[1], ["=SEQUENCE(2)"]] }], plan(0, area(0, 0, 1, 0), 0, 1, 0), [[area(1, 0, 2, 0)]]);
    assert.match(String(anchorOnly), /cuts the answer spilled over A2:A3/);
    assert.match(String(withBlockMoved([{ name: "S", data: [[1]] }], plan(0, area(0, 0, 0, 1), 0, 0, 16_383), [[]])), /past Excel's grid/);
  });

  it("moves a spill whole, and replaces one wholly inside the destination", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [["=SEQUENCE(2)"]] }];
    assert.deepEqual(withBlockMoved(sheets, plan(0, area(0, 0, 1, 0), 0, 0, 2), [[area(0, 0, 1, 0)]]), [{ name: "S", data: [[null, null, "=SEQUENCE(2)"]] }]);
    const onto: SpreadsheetSheet[] = [{ name: "S", data: [[5, null, "=SEQUENCE(2)"]] }];
    assert.deepEqual(withBlockMoved(onto, plan(0, area(0, 0, 1, 0), 0, 0, 2), [[area(0, 2, 1, 2)]]), [{ name: "S", data: [[null, null, 5]] }]);
    assert.match(String(withBlockMoved(onto, plan(0, area(0, 0, 0, 0), 0, 0, 2), [[area(0, 2, 1, 2)]])), /cuts the answer spilled over C1:C2/);
  });
});

function applied(sheets: SpreadsheetSheet[], raw: unknown[]): SpreadsheetSheet[] | string[] {
  const read = readEdits(raw);
  assert.deepEqual(read.problems, []);
  const outcome = applyWorkbookEdits(sheets, read.requests);
  return outcome.ok ? outcome.sheets : outcome.problems;
}

const isSheets = (result: SpreadsheetSheet[] | string[]): result is SpreadsheetSheet[] => result.every((entry) => typeof entry === "object");

const pivoted = (): SpreadsheetSheet[] => [
  {
    name: "S",
    data: [
      ["k", "v"],
      ["a", 1],
      ["b", 2],
    ],
    pivots: [{ source: "S!A1:B3", at: "D1", rows: ["k"], values: ["v"] }],
  },
];

const editMoveBook = (): SpreadsheetSheet[] => [
  { name: "Data", data: [[1, 2, "=A1+B1"]] },
  { name: "Other", data: [["=Data!C1"]] },
];

describe("move through applyWorkbookEdits", () => {
  it("takes `to` as one cell or a range of the block's size, and refuses another", () => {
    const [one, sized] = [
      applied(editMoveBook(), [{ op: "move", range: "Data!A1:B1", to: "Other!B2" }]),
      applied(editMoveBook(), [{ op: "move", range: "Data!A1:B1", to: "Other!B2:C2" }]),
    ];
    assert.deepEqual(one, sized);
    assert.deepEqual(applied(editMoveBook(), [{ op: "move", range: "Data!A1:B1", to: "Other!B2:D2" }]), [
      'edit 1 (move): "Other!B2:D2" is not where the block lands: give the one cell its top-left goes to, such as Archive!E1',
    ]);
  });

  it("refuses a move over a cell an earlier edit wrote or cleared, and a later write to the cells it moved", () => {
    assert.deepEqual(
      applied(editMoveBook(), [
        { op: "set", cell: "Data!E1", v: 1 },
        { op: "move", range: "Data!A1:B1", to: "Data!D1" },
      ]),
      ["edit 2 (move): edits 1 and 2 conflict: edit 1 writes Data!E1 and edit 2 moves over it"],
    );
    assert.deepEqual(
      applied(editMoveBook(), [
        { op: "clear", range: "Data!A1" },
        { op: "move", range: "Data!A1:B1", to: "Data!D1" },
      ]),
      ["edit 2 (move): edits 1 and 2 conflict: edit 1 clears Data!A1 and edit 2 moves over it"],
    );
    assert.match(
      String(
        applied(editMoveBook(), [
          { op: "move", range: "Data!A1:B1", to: "Data!D1" },
          { op: "set", cell: "Data!D1", v: 9 },
        ]),
      ),
      /edits 1 and 2 conflict/,
    );
    assert.match(
      String(
        applied(editMoveBook(), [
          { op: "move", range: "Data!A1:B1", to: "Data!D1" },
          { op: "set", cell: "Data!A1", v: 9 },
        ]),
      ),
      /edits 1 and 2 conflict/,
    );
  });

  it("refuses a move into or out of part of a pivot's calculated output, not only its anchor", () => {
    assert.match(String(applied(pivoted(), [{ op: "move", range: "S!D2", to: "S!F1" }])), /cuts the answer spilled over D1:E4/);
    assert.match(String(applied(pivoted(), [{ op: "move", range: "S!H1", to: "S!D3" }])), /cuts the answer spilled over D1:E4/);
  });

  it("refuses a later write to a blank cell the move replaced", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[1, null]] }];
    assert.match(
      String(
        applied(sheets, [
          { op: "move", range: "S!A1:B1", to: "S!B1" },
          { op: "set", cell: "S!C1", v: 9 },
        ]),
      ),
      /edits 1 and 2 conflict/,
    );
  });

  it("reports the cells it emptied that held something, and those it filled, as cleared and written", () => {
    const read = readEdits([{ op: "move", range: "S!A1:C1", to: "S!B1" }]);
    const outcome = applyWorkbookEdits([{ name: "S", data: [[1, { v: null, s: { bold: true } }, null]] }], read.requests);
    assert.ok(outcome.ok);
    assert.deepEqual(outcome.cleared, [{ sheet: "S", row: 0, col: 0 }]);
    assert.deepEqual(outcome.written, [
      { sheet: "S", row: 0, col: 1 },
      { sheet: "S", row: 0, col: 2 },
    ]);
  });

  it("refuses a sheet or range that is not there", () => {
    assert.match(String(applied(editMoveBook(), [{ op: "move", range: "Nope!A1", to: "Data!D1" }])), /no sheet named "Nope"/);
    assert.match(String(applied(editMoveBook(), [{ op: "move", range: "Data!A1", to: "nowhere" }])), /"nowhere" is not a cell or range/);
  });
});

describe("move through the tool call", () => {
  it("saves the moved cells, names the move in the reply, and writes nothing when refused", async () => {
    const files = memoryFiles();
    const sheets: SpreadsheetSheet[] = [
      { name: "Data", data: [[{ v: 1 }, { v: 2 }, { v: "=A1+B1" }]], merges: ["A5:B5"] },
      { name: "Report", data: [[{ v: "=Data!C1*10" }]] },
    ];
    const created = await pluginCore.execute(hostContext(files), { title: "Book", sheets });
    const path = /Saved to (\S+) \(version/.exec(created.message)?.[1];
    assert.ok(path !== undefined);
    const stored = (): unknown => JSON.parse(files.store.get(path.slice("artifacts/".length)) ?? "null");
    const result = await pluginCore.execute(hostContext(files), { title: "Book", path, edits: [{ op: "move", range: "Data!A1:C1", to: "Report!B3" }] });
    assert.match(result.message, /Moved Data!A1:C1 to Report!B3:D3\./);
    assert.match(result.message, /Report!D3 = 3/);
    const saved = JSON.stringify(stored());
    assert.match(saved, /"=Report!D3\*10"/);
    await assert.rejects(
      pluginCore.execute(hostContext(files), { title: "Book", path, edits: [{ op: "move", range: "Data!A4:B5", to: "Data!E1" }] }),
      /nothing was written: edit 1 \(move\): a merged block covers A5:B5/,
    );
    assert.equal(JSON.stringify(stored()), saved);
  });
});

const SEED = Number(process.env["MOVE_SEED"] ?? Date.now() % 1_000_000);
const TRIALS = 60;
const ROWS = 5;
const COLS = 4;
/** The destination lies in rows and columns nothing reads: below and right of the generated cells. */
const FREE_ROW = 8;
const FREE_COL = 6;
const SHEETS = ["Data", "Other"];

const letter = (col: number): string => String.fromCodePoint(65 + col);
const cellRef = (random: Random): string => {
  const dollar = (): string => (random() < 0.3 ? "$" : "");
  return `${dollar()}${letter(Math.floor(random() * COLS))}${dollar()}${1 + Math.floor(random() * ROWS)}`;
};
const sheetPart = (random: Random): string => (random() < 0.4 ? `${pick(random, SHEETS)}!` : "");

// Single cells only: a range partly in the block keeps its address, as in Excel, so what it adds up changes.
const FORMULAS: readonly ((random: Random) => string)[] = [
  (random) => `=${sheetPart(random)}${cellRef(random)}*2`,
  (random) => `=SUM(${sheetPart(random)}${cellRef(random)},${cellRef(random)})`,
  (random) => `=${cellRef(random)}+${sheetPart(random)}${cellRef(random)}`,
  (random) => `=IF(ISBLANK(${sheetPart(random)}${cellRef(random)}),"blank",${cellRef(random)})`,
];

function generatedBook(random: Random): SpreadsheetSheet[] {
  const sheet = (name: string): SpreadsheetSheet => ({
    name,
    data: Array.from({ length: ROWS }, () =>
      Array.from({ length: COLS }, (): StorableCell => {
        const draw = random();
        if (draw < 0.15) return null;
        return draw < 0.55 ? { v: Math.round(random() * 20) } : { v: pick(random, FORMULAS)(random) };
      }),
    ),
  });
  return [sheet("Data"), sheet("Other")];
}

const valuesOf = (sheets: SpreadsheetSheet[], sheet: string): unknown[][] =>
  calculatedRange(sheets, `${sheet}!A1:${letter(FREE_COL + COLS)}${FREE_ROW + ROWS + 1}`);

describe(`move against the calculation (seed ${SEED})`, () => {
  it("leaves every other cell calculating to what it did, and each moved cell to what it did where it was", () => {
    forTrials(SEED, TRIALS, (random) => {
      const sheets = generatedBook(random);
      const [top, left] = [Math.floor(random() * ROWS), Math.floor(random() * COLS)];
      const [bottom, right] = [top + Math.floor(random() * (ROWS - top)), left + Math.floor(random() * (COLS - left))];
      const [from, to] = [pick(random, SHEETS), pick(random, SHEETS)];
      const [toRow, toCol] = [FREE_ROW + Math.floor(random() * 2), FREE_COL + Math.floor(random() * 2)];
      const range = `${from}!${letter(left)}${top + 1}:${letter(right)}${bottom + 1}`;
      const label = `seed ${SEED}: ${range} to ${to}!${letter(toCol)}${toRow + 1} ${JSON.stringify(sheets)}`;
      const result = applied(sheets, [{ op: "move", range, to: `${to}!${letter(toCol)}${toRow + 1}` }]);
      assert.ok(isSheets(result), `${label}: ${JSON.stringify(result)}`);
      const landed = valuesOf(result, to);
      const inSource = (sheet: string, row: number, col: number): boolean => sheet === from && top <= row && row <= bottom && left <= col && col <= right;
      SHEETS.forEach((sheet) => {
        const [before, after] = [valuesOf(sheets, sheet), valuesOf(result, sheet)];
        before.slice(0, ROWS).forEach((cells, row) =>
          cells.slice(0, COLS).forEach((value, col) => {
            if (inSource(sheet, row, col))
              assert.deepEqual(landed[toRow + row - top]?.[toCol + col - left], value, `${label} ${sheet}!${letter(col)}${row + 1}`);
            else assert.deepEqual(after[row]?.[col], value, `${label} ${sheet}!${letter(col)}${row + 1} stayed`);
          }),
        );
      });
    });
  });
});
