// Applying an agent's edits to a saved workbook: each op on its own, in both directions, and the
// conflicts and problems that refuse a whole call.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyWorkbookEdits, type WorkbookEditResult } from "../../src/core/workbookEdits.js";
import { writtenCell } from "../../src/core/workbookEditState.js";
import { editCallsOn } from "./editCalls.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const workbook = (): SpreadsheetSheet[] => [
  {
    name: "Data",
    data: [
      [{ v: "Item" }, { v: "Amount" }],
      [{ v: "A" }, { v: 10, f: "#,##0" }],
      [{ v: "B" }, { v: 20 }],
    ],
  },
  { name: "Summary", data: [[{ v: "Total" }, { v: "=SUM(Data!B2:B3)" }]] },
];

const { edits, applied, refused } = editCallsOn(workbook);

const sheetNamed = (result: WorkbookEditResult, name: string): SpreadsheetSheet => {
  const sheet = result.sheets.find((each) => each.name === name);
  assert.ok(sheet, `sheet ${name}`);
  return sheet;
};

describe("writtenCell", () => {
  it("keeps the cell's own value or format where the write gives none", () => {
    assert.deepEqual(writtenCell({ v: 1, f: "0%" }, { v: 2 }), { v: 2, f: "0%" });
    assert.deepEqual(writtenCell({ v: 1, f: "0%" }, { f: "0.0" }), { v: 1, f: "0.0" });
    assert.deepEqual(writtenCell(5, { f: "0.0" }), { v: 5, f: "0.0" });
    assert.deepEqual(writtenCell(null, { f: "0.0" }), { f: "0.0" });
    assert.deepEqual(writtenCell(undefined, { v: "" }), { v: "" });
    assert.deepEqual(writtenCell({ v: null, f: "@" }, { v: false }), { v: false, f: "@" });
    assert.deepEqual(writtenCell({ v: 7 }, { v: 0 }), { v: 0 }, "a falsy value is still written");
  });

  it("keeps the cell's own style where the write gives none, and writes the one it gives", () => {
    const bold = { bold: true };
    assert.deepEqual(writtenCell({ v: 1, f: "0%", s: bold }, { v: 2 }), { v: 2, f: "0%", s: bold });
    assert.deepEqual(writtenCell({ v: 1, s: bold }, { s: { italic: true } }), { v: 1, s: { italic: true } });
    assert.deepEqual(writtenCell(null, { s: bold }), { s: bold });
    assert.deepEqual(writtenCell(3, { s: bold }), { v: 3, s: bold });
  });

  it("keeps the cell's rich text only where the write leaves the value", () => {
    const runs = [{ t: "x", s: { bold: true } }];
    assert.deepEqual(writtenCell({ v: "x", runs }, { s: { italic: true } }), { v: "x", s: { italic: true }, runs });
    assert.deepEqual(writtenCell({ v: "x", runs }, { f: "@" }), { v: "x", f: "@", runs });
    assert.deepEqual(writtenCell({ v: "x", runs }, { v: "x" }), { v: "x" }, "a value written again drops the runs");
    assert.deepEqual(writtenCell({ v: "x", runs }, { v: "y", s: { bold: true } }), { v: "y", s: { bold: true } });
  });

  it('removes the style for "s": null, and leaves a cell that held only a style blank', () => {
    const bold = { bold: true };
    assert.deepEqual(writtenCell({ v: 1, f: "0%", s: bold }, { s: null }), { v: 1, f: "0%" });
    assert.deepEqual(writtenCell({ v: 1, s: bold }, { v: 2, s: null }), { v: 2 });
    assert.equal(writtenCell({ s: bold }, { s: null }), null);
    assert.equal(writtenCell(null, { s: null }), null);
    assert.deepEqual(writtenCell(4, { s: null }), { v: 4 });
  });
});

const pivot = (source: string) => ({ source, at: "B2", rows: ["Item"], values: [{ field: "Amount", function: "sum" }], note: "kept" });

const reportPivots = (result: WorkbookEditResult): unknown => result.sheets.find((sheet) => sheet.name === "Report")?.pivots;

describe("applyWorkbookEdits: what a sheet holds besides its cells", () => {
  it("keeps a sheet's conditional formats, pivots and functions through a write and a rename", () => {
    const conditionalFormats = [{ range: "A1:A9", type: "cellValue", operator: ">", value: 1, fill: "#FFC7CE" }];
    const functions = [{ name: "DOUBLE", params: ["x"], body: "return x * 2;" }];
    const pivots = [{ source: "A1:B9", at: "D1", rows: ["Region"], values: [{ field: "Sales" }] }];
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: 1 }]], conditionalFormats, functions, pivots }];
    const result = applied(
      [
        { op: "set", cell: "A1", v: 2 },
        { op: "renameSheet", sheet: "S", name: "U" },
      ],
      sheets,
    );
    assert.deepEqual(result.sheets[0], { name: "U", data: [[{ v: 2 }]], conditionalFormats, functions, pivots });
  });

  it("moves a pivot's source on another sheet with a renameSheet, and keeps the pivot with a #REF! source on a deleteSheet", () => {
    const withPivot = (): SpreadsheetSheet[] => [...workbook(), { name: "Report", data: [[null]], pivots: [pivot("Data!A1:B3")] }];
    assert.deepEqual(reportPivots(applied([{ op: "renameSheet", sheet: "Data", name: "Raw" }], withPivot())), [pivot("Raw!A1:B3")]);
    assert.deepEqual(reportPivots(applied([{ op: "renameSheet", sheet: "Data", name: "Raw data" }], withPivot())), [pivot("'Raw data'!A1:B3")]);
    assert.deepEqual(reportPivots(applied([{ op: "deleteSheet", sheet: "Data" }], withPivot())), [pivot("#REF!")]);
  });
});

describe("applyWorkbookEdits: defined names", () => {
  it("rewrites a name's definition with a renamed sheet, and carries a deleted sheet's workbook names to its heir, its cells as #REF!", () => {
    const sheets: SpreadsheetSheet[] = [
      { name: "S", data: [[{ v: 1 }], [{ v: 2 }]], names: [{ name: "Sales", refersTo: "=S!$A$1:$A$2" }] },
      { name: "T", data: [[{ v: "=SUM(Sales)" }]], names: [{ name: "Rate", refersTo: "=$A$1" }] },
    ];
    const result = applied(
      [
        { op: "renameSheet", sheet: "S", name: "U" },
        { op: "deleteSheet", sheet: "T" },
      ],
      sheets,
    );
    assert.deepEqual(result.sheets[0]?.names, [
      { name: "Sales", refersTo: "=U!$A$1:$A$2" },
      { name: "Rate", refersTo: "=#REF!" },
    ]);
  });
});

const styledSheets = (): SpreadsheetSheet[] => [
  { name: "S", data: [[{ v: 1, s: { bold: true } }, { v: 2 }]] },
  { name: "T", data: [[{ v: "=S!A1", s: { italic: true } }]] },
];

describe("applyWorkbookEdits: cell styles", () => {
  it("keeps a styled cell's style through a set, a setRows and a rename's formula rewrite", () => {
    const result = applied(
      [
        { op: "set", cell: "S!A1", v: 5 },
        { op: "setRows", cell: "S!B1", rows: [[{ v: 6, s: { fill: "#FFF2CC" } }]] },
        { op: "renameSheet", sheet: "S", name: "U" },
      ],
      styledSheets(),
    );
    assert.deepEqual(sheetNamed(result, "U").data[0], [
      { v: 5, s: { bold: true } },
      { v: 6, s: { fill: "#FFF2CC" } },
    ]);
    assert.deepEqual(sheetNamed(result, "T").data[0]?.[0], { v: "=U!A1", s: { italic: true } });
  });

  it("styles a cell without touching its value, and clears the style with the value", () => {
    const restyled = applied([{ op: "set", cell: "S!A1", s: { italic: true } }], styledSheets());
    assert.deepEqual(sheetNamed(restyled, "S").data[0]?.[0], { v: 1, s: { italic: true } });
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[{ s: { fill: "red" } }, { v: 1, s: { bold: true } }]] }];
    const cleared = applied([{ op: "clear", range: "A1:B1" }], sheets);
    assert.deepEqual(cleared.sheets[0]?.data[0], [null, null]);
    assert.equal(cleared.cleared.length, 2, "a style-only cell held something");
  });

  it("keeps a cell's rich text through a style or format write, and drops it with a new value", () => {
    const runs = [{ t: "a", s: { bold: true } }, { t: "b" }];
    const sheets = (): SpreadsheetSheet[] => [
      {
        name: "S",
        data: [
          [
            { v: "ab", runs },
            { v: "ab", runs },
            { v: "ab", runs },
          ],
        ],
      },
    ];
    const kept = applied(
      [
        { op: "set", cell: "S!A1", s: { fill: "red" } },
        { op: "setRows", cell: "S!B1", rows: [[{ s: { italic: true }, f: "@" }]] },
      ],
      sheets(),
    );
    assert.deepEqual(sheetNamed(kept, "S").data[0]?.slice(0, 2), [
      { v: "ab", s: { fill: "red" }, runs },
      { v: "ab", f: "@", s: { italic: true }, runs },
    ]);
    const rewritten = applied([{ op: "setRows", cell: "S!A1", rows: [[{ v: "ab" }, { v: "cd", s: { bold: true } }]] }], sheets());
    assert.deepEqual(sheetNamed(rewritten, "S").data[0], [{ v: "ab" }, { v: "cd", s: { bold: true } }, { v: "ab", runs }]);
  });

  it('removes a cell\'s style for "s": null and keeps its value, in a set and in a setRows entry', () => {
    const unstyled = applied(
      [
        { op: "set", cell: "S!A1", s: null },
        { op: "setRows", cell: "S!B1", rows: [[{ s: null }]] },
      ],
      [
        {
          name: "S",
          data: [
            [
              { v: 1, s: { bold: true } },
              { v: 2, f: "0%", s: { italic: true } },
            ],
          ],
        },
      ],
    );
    assert.deepEqual(sheetNamed(unstyled, "S").data[0], [{ v: 1 }, { v: 2, f: "0%" }]);
  });
});

describe("applyWorkbookEdits: set", () => {
  it("writes one cell, keeping its format, and reports it", () => {
    const result = applied([{ op: "set", cell: "Data!B2", v: 15 }]);
    assert.deepEqual(sheetNamed(result, "Data").data[1]?.[1], { v: 15, f: "#,##0" });
    assert.deepEqual(result.written, [{ sheet: "Data", row: 1, col: 1 }]);
    assert.deepEqual(result.changes, []);
  });

  it("reads a cell without a sheet name as on the first sheet, and a sheet name in any case", () => {
    assert.deepEqual(sheetNamed(applied([{ op: "set", cell: "a1", v: "x" }]), "Data").data[0]?.[0], { v: "x" });
    assert.deepEqual(sheetNamed(applied([{ op: "set", cell: "summary!$A$1", v: "x" }]), "Summary").data[0]?.[0], { v: "x" });
  });

  it("grows the sheet with empty rows and blank cells to reach a cell past its data", () => {
    const data = sheetNamed(applied([{ op: "set", cell: "Summary!D4", v: 1 }]), "Summary").data;
    assert.deepEqual(data, [[{ v: "Total" }, { v: "=SUM(Data!B2:B3)" }], [], [], [null, null, null, { v: 1 }]]);
  });

  it("writes into a row a sparse caller left out", () => {
    const data: SpreadsheetSheet["data"] = [[{ v: 1 }], [], []];
    delete data[1];
    const written = sheetNamed(applied([{ op: "set", cell: "S!A2", v: 7 }], [{ name: "S", data }]), "S").data;
    assert.deepEqual(written[1], [{ v: 7 }]);
  });

  it("reaches the last cell of Excel's grid", () => {
    const data = sheetNamed(applied([{ op: "set", cell: "Summary!XFD1048576", v: 1 }]), "Summary").data;
    assert.equal(data.length, 1_048_576);
    assert.deepEqual(data.at(-1)?.at(-1), { v: 1 });
    assert.equal(data.at(-1)?.length, 16_384);
  });

  it("does not change the workbook it was given", () => {
    const sheets = workbook();
    const before = JSON.stringify(sheets);
    applied(
      [
        { op: "set", cell: "Data!B2", v: 15 },
        { op: "renameSheet", sheet: "Data", name: "D" },
        { op: "deleteSheet", sheet: "Summary" },
      ],
      sheets,
    );
    assert.equal(JSON.stringify(sheets), before);
  });

  const outside: [string, RegExp][] = [
    ["Data!XFE1", /past Excel's grid/],
    ["Data!A1048577", /past Excel's grid|not a cell/],
    ["Data!A0", /past Excel's grid|not a cell/],
    ["Nope!A1", /no sheet named "Nope"/],
    ["Data!B2:C3", /is a range/],
    ["B", /not a cell/],
    ["", /not a cell/],
  ];
  outside.forEach(([cell, expected]) => {
    it(`refuses ${JSON.stringify(cell)}`, () => {
      const [problem] = refused([{ op: "set", cell, v: 1 }]);
      assert.match(problem ?? "", expected);
      assert.match(problem ?? "", /^edit 1 \(set\): /);
    });
  });
});

describe("applyWorkbookEdits: setRows", () => {
  it("writes a block from its top-left cell, a null leaving its cell as it is", () => {
    const result = applied([
      {
        op: "setRows",
        cell: "Data!A2",
        rows: [
          ["A2", null],
          ["B2", { f: "0.0" }],
        ],
      },
    ]);
    const data = sheetNamed(result, "Data").data;
    assert.deepEqual(data[1], [{ v: "A2" }, { v: 10, f: "#,##0" }]);
    assert.deepEqual(data[2], [{ v: "B2" }, { v: 20, f: "0.0" }]);
    assert.deepEqual(result.written, [
      { sheet: "Data", row: 1, col: 0 },
      { sheet: "Data", row: 2, col: 0 },
      { sheet: "Data", row: 2, col: 1 },
    ]);
  });

  it("refuses a block that runs past Excel's grid, and one that starts at a range", () => {
    assert.match(refused([{ op: "setRows", cell: "Data!XFD1", rows: [[1, 2]] }])[0] ?? "", /run past Excel's grid/);
    assert.match(refused([{ op: "setRows", cell: "Data!A1048576", rows: [[1], [2]] }])[0] ?? "", /run past Excel's grid/);
    assert.match(refused([{ op: "setRows", cell: "Data!A1:B2", rows: [[1]] }])[0] ?? "", /is a range/);
  });
});

describe("applyWorkbookEdits: clear", () => {
  it("blanks the cells of the range on the sheet's data, value and format, without growing it", () => {
    const result = applied([{ op: "clear", range: "Data!B2:Z99" }]);
    const data = sheetNamed(result, "Data").data;
    assert.deepEqual(data, [
      [{ v: "Item" }, { v: "Amount" }],
      [{ v: "A" }, null],
      [{ v: "B" }, null],
    ]);
    assert.deepEqual(result.cleared, [
      { sheet: "Data", row: 1, col: 1 },
      { sheet: "Data", row: 2, col: 1 },
    ]);
    assert.deepEqual(result.changes, ["cleared Data!B2:Z99"]);
    assert.deepEqual(result.written, []);
  });

  it("counts a format-only cell as cleared but not one already blank", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[{ f: "0%" }, null, { v: "" }]] }];
    assert.deepEqual(applied([{ op: "clear", range: "A1:C1" }], sheets).cleared, [{ sheet: "S", row: 0, col: 0 }]);
  });

  it("allows two clears over the same cells", () => {
    assert.equal(
      applied([
        { op: "clear", range: "Data!A1:B2" },
        { op: "clear", range: "Data!B2:B3" },
      ]).changes.length,
      2,
    );
  });

  it("refuses a range past Excel's grid or on a missing sheet", () => {
    assert.match(refused([{ op: "clear", range: "Data!A1:XFE2" }])[0] ?? "", /past Excel's grid/);
    assert.match(refused([{ op: "clear", range: "Gone!A1:B2" }])[0] ?? "", /no sheet named "Gone"/);
  });
});

describe("applyWorkbookEdits: appendRows", () => {
  it("writes from column A below the last row holding a value", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: "h" }], [{ v: 1 }], [{ f: "0%" }], [null], []] }];
    const result = applied([{ op: "appendRows", sheet: "S", rows: [[2, 3], [], [4]] }], sheets);
    assert.deepEqual(sheetNamed(result, "S").data, [[{ v: "h" }], [{ v: 1 }], [{ v: 2, f: "0%" }, { v: 3 }], [null], [{ v: 4 }]]);
  });

  it("starts at row 1 on a sheet holding no value", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[]] }];
    assert.deepEqual(sheetNamed(applied([{ op: "appendRows", sheet: "S", rows: [[1]] }], sheets), "S").data, [[{ v: 1 }]]);
  });

  it("puts a second append of the same call below the first", () => {
    const data = sheetNamed(
      applied([
        { op: "appendRows", sheet: "Data", rows: [["C", 30]] },
        { op: "appendRows", sheet: "Data", rows: [["D", 40]] },
      ]),
      "Data",
    ).data;
    assert.deepEqual(data.slice(3), [
      [{ v: "C" }, { v: 30 }],
      [{ v: "D" }, { v: 40 }],
    ]);
  });

  it("refuses a missing sheet and rows past the grid's last row", () => {
    assert.match(refused([{ op: "appendRows", sheet: "Nope", rows: [[1]] }])[0] ?? "", /no sheet named "Nope"/);
    const full: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: 1 }]] }];
    const filled = applied([{ op: "set", cell: "A1048576", v: 1 }], full).sheets;
    assert.match(refused([{ op: "appendRows", sheet: "S", rows: [[2]] }], filled)[0] ?? "", /run past Excel's grid/);
  });
});

describe("applyWorkbookEdits: addSheet", () => {
  it("adds a sheet at the end, with its rows written", () => {
    const result = applied([{ op: "addSheet", name: "Q2", rows: [["x", "=Data!B2*2"]] }]);
    assert.deepEqual(
      result.sheets.map((sheet) => sheet.name),
      ["Data", "Summary", "Q2"],
    );
    assert.deepEqual(sheetNamed(result, "Q2").data, [[{ v: "x" }, { v: "=Data!B2*2" }]]);
    assert.deepEqual(result.changes, ['added sheet "Q2"']);
    assert.equal(result.written.length, 2);
  });

  it("adds an empty sheet without rows, which later edits of the call can write", () => {
    const result = applied([
      { op: "addSheet", name: "Empty" },
      { op: "set", cell: "Empty!B2", v: 1 },
    ]);
    assert.deepEqual(sheetNamed(result, "Empty").data, [[], [null, { v: 1 }]]);
  });

  it("refuses a name taken in any case, a blank one, and one Excel does not allow", () => {
    assert.match(refused([{ op: "addSheet", name: "data" }])[0] ?? "", /"data" is already the name of a sheet \("Data"/);
    assert.match(refused([{ op: "addSheet", name: "" }])[0] ?? "", /is blank/);
    assert.match(refused([{ op: "addSheet", name: "Q1/Q2" }])[0] ?? "", /"Q1\/Q2" holds \//);
  });
});

describe("applyWorkbookEdits: renameSheet", () => {
  it("renames the sheet and rewrites every formula naming it", () => {
    const result = applied([{ op: "renameSheet", sheet: "Data", name: "Sales 2025" }]);
    assert.deepEqual(
      result.sheets.map((sheet) => sheet.name),
      ["Sales 2025", "Summary"],
    );
    assert.deepEqual(sheetNamed(result, "Summary").data[0]?.[1], { v: "=SUM('Sales 2025'!B2:B3)" });
    assert.match(result.changes[0] ?? "", /renamed sheet "Data" to "Sales 2025", rewriting 1 formula/);
  });

  it("lets later edits name the sheet by its new name, and not by its old one", () => {
    assert.equal(
      applied([
        { op: "renameSheet", sheet: "Data", name: "D" },
        { op: "set", cell: "D!A1", v: 1 },
      ]).written.length,
      1,
    );
    assert.match(
      refused([
        { op: "renameSheet", sheet: "Data", name: "D" },
        { op: "set", cell: "Data!A1", v: 1 },
      ])[0] ?? "",
      /no sheet named "Data"/,
    );
  });

  it("allows a change of case only, and refuses another sheet's name or a missing sheet", () => {
    assert.equal(applied([{ op: "renameSheet", sheet: "Data", name: "DATA" }]).sheets[0]?.name, "DATA");
    assert.match(refused([{ op: "renameSheet", sheet: "Data", name: "summary" }])[0] ?? "", /"summary" is already the name of a sheet \("Summary"/);
    assert.match(refused([{ op: "renameSheet", sheet: "Nope", name: "X" }])[0] ?? "", /no sheet named "Nope"/);
    assert.match(refused([{ op: "renameSheet", sheet: "Data", name: "" }])[0] ?? "", /is blank/);
    assert.match(refused([{ op: "renameSheet", sheet: "Data", name: "History" }])[0] ?? "", /a name Excel keeps for itself/);
  });
});

describe("applyWorkbookEdits: a rename to the very same name", () => {
  it("changes nothing, reports nothing, and does not stop a later delete", () => {
    const same = applied([{ op: "renameSheet", sheet: "Data", name: "Data" }]);
    assert.deepEqual(same.changes, []);
    assert.deepEqual(same.sheets, workbook());
    const thenDeleted = applied([
      { op: "renameSheet", sheet: "Data", name: "Data" },
      { op: "deleteSheet", sheet: "Data" },
    ]);
    assert.deepEqual(
      thenDeleted.sheets.map((sheet) => sheet.name),
      ["Summary"],
    );
  });

  it("still counts a change of case as a rename, which a later delete conflicts with", () => {
    assert.match(
      refused([
        { op: "renameSheet", sheet: "Data", name: "DATA" },
        { op: "deleteSheet", sheet: "DATA" },
      ])[0] ?? "",
      /edits 1 and 2 conflict/,
    );
  });
});

describe("applyWorkbookEdits: deleteSheet", () => {
  it("deletes the sheet and turns references to it into #REF!, as the tab bar and Excel do", () => {
    const result = applied([{ op: "deleteSheet", sheet: "data" }]);
    assert.deepEqual(
      result.sheets.map((sheet) => sheet.name),
      ["Summary"],
    );
    assert.deepEqual(result.sheets[0]?.data[0]?.[1], { v: "=SUM(#REF!)" });
    assert.deepEqual(result.changes, ['deleted sheet "Data", turning 1 formula(s) that named it to #REF!']);
  });

  it("carries a deleted sheet's functions and the others' conditional-format formulas as the tab bar does", () => {
    const functions = [{ name: "DOUBLE", params: ["x"], body: "return x * 2;" }];
    const rule = { range: "A1", type: "formula", formula: "=Gone!A1>0", style: { bold: true } };
    const sheets: SpreadsheetSheet[] = [
      { name: "Keep", data: [[{ v: "=Gone!A1" }]], conditionalFormats: [rule] },
      { name: "Gone", data: [[1]], functions },
    ];
    const kept = applied([{ op: "deleteSheet", sheet: "Gone" }], sheets).sheets;
    assert.deepEqual(kept, [{ name: "Keep", data: [[{ v: "=#REF!" }]], conditionalFormats: [{ ...rule, formula: "=#REF!>0" }], functions }]);
    const renamed = applied([{ op: "renameSheet", sheet: "Gone", name: "Moved" }], sheets).sheets[0];
    assert.deepEqual(renamed?.conditionalFormats, [{ ...rule, formula: "=Moved!A1>0" }]);
  });

  it("refuses the only sheet and a missing one", () => {
    assert.match(
      refused([
        { op: "deleteSheet", sheet: "Summary" },
        { op: "deleteSheet", sheet: "Data" },
      ])[0] ?? "",
      /only sheet/,
    );
    assert.match(refused([{ op: "deleteSheet", sheet: "Nope" }])[0] ?? "", /no sheet named "Nope"/);
  });

  it("allows a sheet of the same name to be added after the delete", () => {
    const result = applied([
      { op: "deleteSheet", sheet: "Data" },
      { op: "addSheet", name: "Data", rows: [[1]] },
    ]);
    assert.deepEqual(
      result.sheets.map((sheet) => sheet.name),
      ["Summary", "Data"],
    );
  });
});

describe("applyWorkbookEdits: conflicting edits in one call", () => {
  const conflicts: [string, unknown[]][] = [
    [
      "two writes of one cell",
      [
        { op: "set", cell: "Data!B2", v: 1 },
        { op: "set", cell: "Data!B2", v: 2 },
      ],
    ],
    [
      "a write inside a block written by another edit",
      [
        { op: "setRows", cell: "Data!A1", rows: [[1, 2]] },
        { op: "set", cell: "Data!B1", v: 3 },
      ],
    ],
    [
      "a clear after a write",
      [
        { op: "set", cell: "Data!B2", v: 1 },
        { op: "clear", range: "Data!A1:C3" },
      ],
    ],
    [
      "a write after a clear",
      [
        { op: "clear", range: "Data!A1:C3" },
        { op: "set", cell: "Data!B2", v: 1 },
      ],
    ],
    [
      "writes through a sheet's old and new names",
      [
        { op: "set", cell: "Data!B2", v: 1 },
        { op: "renameSheet", sheet: "Data", name: "D" },
        { op: "set", cell: "D!B2", v: 2 },
      ],
    ],
    [
      "a write into an added sheet's rows",
      [
        { op: "addSheet", name: "N", rows: [[1]] },
        { op: "set", cell: "N!A1", v: 2 },
      ],
    ],
    [
      "a write to a sheet then its delete",
      [
        { op: "set", cell: "Data!B2", v: 1 },
        { op: "deleteSheet", sheet: "Data" },
      ],
    ],
    [
      "a clear of a sheet then its delete",
      [
        { op: "clear", range: "Data!A1" },
        { op: "deleteSheet", sheet: "Data" },
      ],
    ],
    [
      "a rename of a sheet then its delete",
      [
        { op: "renameSheet", sheet: "Data", name: "Sales" },
        { op: "deleteSheet", sheet: "Sales" },
      ],
    ],
    [
      "an append onto a block written below the data",
      [
        { op: "set", cell: "Data!A4", v: "x" },
        { op: "setRows", cell: "Data!A5", rows: [[1]] },
        { op: "set", cell: "Data!A5", v: 2 },
      ],
    ],
  ];
  conflicts.forEach(([label, raw]) => {
    it(`refuses ${label}, naming both edits`, () => {
      const problems = refused(raw);
      assert.equal(problems.length, 1, problems.join(" | "));
      assert.match(problems[0] ?? "", /edits \d+ and \d+ conflict/);
    });
  });

  it("rewrites a formula an earlier edit wrote when a later edit renames the sheet it names", () => {
    const result = applied([
      { op: "set", cell: "Summary!A1", v: "=Data!A1" },
      { op: "renameSheet", sheet: "Data", name: "Sales" },
    ]);
    assert.deepEqual(sheetNamed(result, "Summary").data[0]?.[0], { v: "=Sales!A1" });
  });

  it("accepts writes of neighbouring cells and a write to a sheet deleted and added again", () => {
    applied([
      { op: "set", cell: "Data!B2", v: 1 },
      { op: "set", cell: "Data!B3", v: 2 },
      { op: "setRows", cell: "Data!C2", rows: [[3], [4]] },
    ]);
    applied([
      { op: "clear", range: "Summary!A1" },
      { op: "deleteSheet", sheet: "Data" },
      { op: "addSheet", name: "Data" },
      { op: "set", cell: "Data!A1", v: 1 },
    ]);
  });
});

describe("applyWorkbookEdits: problems", () => {
  it("refuses an empty edit list", () => {
    assert.deepEqual(applyWorkbookEdits(workbook(), []), { ok: false, problems: ["there are no edits: nothing would change"] });
  });

  it("lists every problem of the call, each naming its edit, and returns no workbook", () => {
    const outcome = applyWorkbookEdits(
      workbook(),
      edits([
        { op: "set", cell: "Nope!A1", v: 1 },
        { op: "set", cell: "Data!A1", v: "fine" },
        { op: "deleteSheet", sheet: "Gone" },
      ]),
    );
    assert.deepEqual(outcome, {
      ok: false,
      problems: ['edit 1 (set): the workbook has no sheet named "Nope"', 'edit 3 (deleteSheet): the workbook has no sheet named "Gone"'],
    });
  });
});

const arrayed = (): SpreadsheetSheet[] => [{ name: "S", data: [[{ v: "=SEQUENCE(2)" }], [null], [5]], arrayFormulas: ["A1:A2"] }];

describe("applyWorkbookEdits: array formulas", () => {
  it("refuses a value written into part of an array, naming the cell and the array, and writes nothing", () => {
    const problems = refused([{ op: "set", cell: "S!A2", v: 9 }], arrayed());
    assert.match(problems[0] ?? "", /^edit 1 \(set\): S!A2: it would change part of the array formula over A1:A2/);
    assert.match(refused([{ op: "setRows", cell: "S!A1", rows: [[1], [2]] }], arrayed())[0] ?? "", /S!A1: .*over A1:A2/);
  });

  it("re-enters the array with a formula at its top-left cell, and styles a part of it", () => {
    const reentered = applied([{ op: "set", cell: "S!A1", v: "=SEQUENCE(2)*2" }], arrayed());
    assert.deepEqual(sheetNamed(reentered, "S").arrayFormulas, ["A1:A2"]);
    const styled = applied([{ op: "set", cell: "S!A2", s: { bold: true } }], arrayed());
    assert.deepEqual(sheetNamed(styled, "S").data[1]?.[0], { s: { bold: true } });
  });

  it("drops an array a clear covers whole, so a later formula there is an ordinary one, and refuses a clear of part", () => {
    const cleared = applied([{ op: "clear", range: "S!A1:A3" }], arrayed());
    assert.equal(sheetNamed(cleared, "S").arrayFormulas, undefined);
    assert.match(refused([{ op: "clear", range: "S!A2:A3" }], arrayed())[0] ?? "", /^edit 1 \(clear\): it would change part of the array formula over A1:A2/);
    const outside = applied([{ op: "clear", range: "S!A3" }], arrayed());
    assert.deepEqual(sheetNamed(outside, "S").arrayFormulas, ["A1:A2"]);
  });
});
