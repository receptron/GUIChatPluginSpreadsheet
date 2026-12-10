// The input cells a result rests on, through any number of formulas, as presentSpreadsheet tells the
// agent that asked. Rerun the generated check with PRECEDENTS_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PRECEDENTS_CELLS, PRECEDENTS_LISTED, PRECEDENT_RANGE_NOTES, precedentCells, precedentCellsNote } from "../../src/core/precedentCells.js";
import { PRECEDENTS_TRACED, loopFrom } from "../../src/core/precedentWalk.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { sheet, type Written } from "./writtenSheet.js";

const traceOf = (sheets: SpreadsheetSheet[], cell: string): string => precedentCells(sheets, [cell])[0] ?? "";

const MODEL: SpreadsheetSheet[] = [
  {
    ...sheet("Inputs", [
      ["Price", 100],
      ["Discount", 0.2],
    ]),
    notes: [{ cell: "B1", text: "Price from the 2025 list", author: "Ann" }],
  },
  sheet("Model", [
    ["Net", "=Inputs!B1*(1-Inputs!B2)"],
    ["Annual", "=Model!B1*12"],
  ]),
];

describe("the inputs a result rests on", () => {
  it("are the issue's example: two inputs on another sheet, through one formula, with the note", () => {
    assert.equal(
      traceOf(MODEL, "Model!B2"),
      'Model!B2 = 960, from =Model!B1*12. It rests on 2 input(s): Inputs!B1 = 100, read by B1, its note by "Ann": "Price from the 2025 list"; Inputs!B2 = 0.2, read by B1. Through 1 formula cell(s): B1 = 80.',
    );
  });

  it("are the cell itself for a value or a blank, with its note", () => {
    assert.equal(traceOf(MODEL, "Inputs!B1"), 'Inputs!B1 = 100: it holds no formula, so it is an input itself, its note by "Ann": "Price from the 2025 list".');
    assert.equal(traceOf(MODEL, "Inputs!C9"), "Inputs!C9 is blank: it holds no formula, so it is an input itself.");
  });

  it("are none for a formula reading no cell", () => {
    assert.equal(traceOf([sheet("S", [["=1+2"]])], "A1"), "S!A1 = 3, from =1+2. It rests on no input cell.");
  });

  it("include a blank cell a formula reads, and one cell read twice is listed once", () => {
    assert.equal(
      traceOf([sheet("S", [[2, "", "=A1*B1+A1"]])], "C1"),
      "S!C1 = 2, from =A1*B1+A1. It rests on 2 input(s): A1 = 2, read by C1; B1 is blank, read by C1.",
    );
  });

  it("list a range read whole as one input, with its kinds of cells, its notes and the formulas inside walked through; a cell of it read alone too", () => {
    const data = { ...sheet("D", [[1], [2], ["=A1+A2"], ["x"]]), notes: [{ cell: "A2", text: "from the ledger" }] };
    const sheets = [data, sheet("S", [["=SUM(D!A1:A6)"]])];
    assert.equal(
      traceOf(sheets, "S!A1"),
      'S!A1 = 6, from =SUM(D!A1:A6). It rests on 3 input(s): D!A1:A6 (6 cells: 2 number, 1 text, 2 blank; 1 formula cell(s) inside, walked through), read by A1, notes inside: D!A2 "from the ledger"; D!A1 = 1, read by D!A3; D!A2 = 2, read by D!A3, its note: "from the ledger". Through 1 formula cell(s): D!A3 = 3.',
    );
  });

  it("cut a whole column to the sheet's data, and count a long explicit range's blanks without a place each", () => {
    assert.match(traceOf([sheet("S", [[1, "=SUM(A:A)"], [2]])], "B1"), /It rests on 1 input\(s\): A1:A2 \(2 cells: 2 number\), read by B1\.$/);
    assert.match(traceOf([sheet("S", [[1, "=SUM(A1:A1000000)"]])], "B1"), /A1:A1000000 \(1000000 cells: 1 number, 999999 blank\), read by B1\.$/);
  });

  it("leave out a range holding only formula cells", () => {
    assert.equal(
      traceOf([sheet("S", [[1, "=A1", "=A1*2", "=SUM(B1:C1)"]])], "D1"),
      "S!D1 = 3, from =SUM(B1:C1). It rests on 1 input(s): A1 = 1, read by B1. Through 2 formula cell(s): B1 = 1; C1 = 2.",
    );
  });

  it("follow a defined name, a sheet-scoped one and a constant one", () => {
    const inputs = {
      ...sheet("Inputs", [[0.1], [5]]),
      names: [
        { name: "Rate", refersTo: "=Inputs!$A$1" },
        { name: "Local", refersTo: "=$A$2", scope: "sheet" as const },
      ],
    };
    const sheets = [inputs, sheet("S", [["=Rate*Inputs!Local", "=Rate*2"]])];
    assert.equal(
      traceOf(sheets, "S!A1"),
      "S!A1 = 0.5, from =Rate*Inputs!Local. It rests on 2 input(s): Inputs!A1 = 0.1, read by A1; Inputs!A2 = 5, read by A1.",
    );
    const constant = [{ ...sheet("S", [["=Tax*2"]]), names: [{ name: "Tax", refersTo: "=0.08" }] }];
    assert.equal(traceOf(constant, "S!A1"), "S!A1 = 0.16, from =Tax*2. It rests on no input cell.");
  });

  it("follow a structured reference to the table's cells", () => {
    const data = {
      ...sheet("Data", [
        ["Item", "Price"],
        ["a", 3],
        ["b", 4],
      ]),
      tables: [{ name: "Sales", range: "A1:B3" }],
    };
    const sheets = [data, sheet("S", [["=SUM(Sales[Price])"]])];
    assert.equal(traceOf(sheets, "S!A1"), "S!A1 = 7, from =SUM(Sales[Price]). It rests on 1 input(s): Data!B2:B3 (2 cells: 2 number), read by A1.");
  });

  it("follow a reference across several sheets onto each of them", () => {
    const sheets = [sheet("S", [["=SUM(P:Q!A1)"]]), sheet("P", [[1]]), sheet("Q", [[2]])];
    assert.equal(traceOf(sheets, "S!A1"), "S!A1 = 3, from =SUM(P:Q!A1). It rests on 2 input(s): P!A1 = 1, read by A1; Q!A1 = 2, read by A1.");
  });

  it("walk a spilled cell, and a reference to a spill, to the formula it spilled from", () => {
    const sheets = [sheet("S", [[2, "=SEQUENCE(A1)", "=B2*10", "=SUM(B1#)"]])];
    assert.equal(traceOf(sheets, "C1"), "S!C1 = 20, from =B2*10. It rests on 1 input(s): A1 = 2, read by B1. Through 1 formula cell(s): B1 = 1.");
    assert.equal(traceOf(sheets, "D1"), "S!D1 = 3, from =SUM(B1#). It rests on 1 input(s): A1 = 2, read by B1. Through 1 formula cell(s): B1 = 1.");
    assert.equal(
      traceOf(sheets, "B2"),
      "S!B2 = 2, spilled from =SEQUENCE(A1) in B1. It rests on 1 input(s): A1 = 2, read by B1. Through 1 formula cell(s): B1 = 1.",
    );
    const blanks = [sheet("S", [[3, '=IF(SEQUENCE(A1),"","")']])];
    assert.equal(
      traceOf(blanks, "B2"),
      'S!B2 is blank, spilled from =IF(SEQUENCE(A1),"","") in B1. It rests on 1 input(s): A1 = 3, read by B1. Through 1 formula cell(s): B1 = "".',
    );
  });

  it("name the formulas calling INDIRECT or OFFSET, following what they name as written", () => {
    const sheets = [sheet("S", [[1, 2, '=INDIRECT("A1")+B1', "=SUM(OFFSET(A1,0,0,1,2))", '="OFFSET("&A1']])];
    assert.equal(
      traceOf(sheets, "C1"),
      'S!C1 = 3, from =INDIRECT("A1")+B1. It rests on 1 input(s): B1 = 2, read by C1. The cells INDIRECT or OFFSET choose while calculating are not followed, in C1.',
    );
    assert.match(
      traceOf(sheets, "D1"),
      /It rests on 1 input\(s\): A1 = 1, read by D1\. The cells INDIRECT or OFFSET choose while calculating are not followed, in D1\.$/,
    );
    assert.doesNotMatch(traceOf(sheets, "E1"), /INDIRECT or OFFSET/);
  });

  it("walk each cell of a cycle once and name the loop", () => {
    const sheets = [sheet("S", [[1, "=A1+C1", "=B1", "=C1"]])];
    assert.equal(
      traceOf(sheets, "D1"),
      "S!D1 = #REF!, from =C1. It rests on 1 input(s): A1 = 1, read by B1. Through 2 formula cell(s): C1 = #REF!; B1 = #REF!. It reads itself back through a circular reference: C1 → B1 → C1.",
    );
    assert.match(traceOf([sheet("S", [["=A1+1"]])], "A1"), /It rests on no input cell\. It reads itself back through a circular reference: A1 → A1\.$/);
  });

  it("are said to be wrongly asked for, as an explanation is", () => {
    assert.equal(traceOf(MODEL, "A1:B2"), '"A1:B2" is not one cell such as Summary!B4.');
    assert.equal(traceOf(MODEL, "Nope!A1"), 'Nope!A1: the workbook has no sheet named "Nope".');
    assert.equal(traceOf(MODEL, "XFE1"), `"XFE1" is not a cell: Excel's rows run 1 to 1048576 and its columns A to XFD.`);
  });

  it("leave out a reference to a sheet the workbook does not have", () => {
    assert.match(traceOf([sheet("S", [[1, "=Gone!A1+A1"]])], "B1"), /It rests on 1 input\(s\): A1 = 1, read by B1\.$/);
  });
});

describe("the limits", () => {
  it("list at most PRECEDENTS_LISTED inputs and formula cells, and count the rest", () => {
    const row: Written[] = [
      ...Array.from({ length: PRECEDENTS_LISTED + 2 }, (_, col) => col),
      `=${Array.from({ length: PRECEDENTS_LISTED + 2 }, (_, col) => `${String.fromCharCode(65 + col)}1`).join("+")}`,
    ];
    assert.match(traceOf([sheet("S", [row])], "M1"), new RegExp(`It rests on ${PRECEDENTS_LISTED + 2} input\\(s\\): A1 = 0, .*; and 2 more\\.$`));
  });

  it("quote at most PRECEDENT_RANGE_NOTES notes inside a range", () => {
    const notes = Array.from({ length: PRECEDENT_RANGE_NOTES + 1 }, (_, row) => ({ cell: `A${row + 1}`, text: `n${row}` }));
    const sheets = [{ ...sheet("S", [[1, "=SUM(A1:A9)"]]), notes }];
    assert.match(traceOf(sheets, "B1"), /notes inside: A1 "n0"; A2 "n1"; A3 "n2"; and 1 more\.$/);
  });

  it("stop the walk past PRECEDENTS_TRACED formula cells, a range of formulas too, and say so", () => {
    const rows: Written[][] = Array.from({ length: PRECEDENTS_TRACED + 5 }, (_, index) => [index === 0 ? 1 : `=A${index}+1`]);
    const text = traceOf([sheet("S", rows)], `A${PRECEDENTS_TRACED + 5}`);
    assert.match(
      text,
      new RegExp(
        `It rests on no input cell\\. Through ${PRECEDENTS_TRACED} formula cell\\(s\\): .* The walk stopped after ${PRECEDENTS_TRACED} formula cells: inputs past them are not listed\\.$`,
      ),
    );
    const exactly: Written[][] = Array.from({ length: PRECEDENTS_TRACED + 1 }, (_, index) => [index === 0 ? 1 : `=A${index}+1`]);
    assert.doesNotMatch(traceOf([sheet("S", exactly)], `A${PRECEDENTS_TRACED + 1}`), /stopped/);
    const wide: Written[][] = Array.from({ length: PRECEDENTS_TRACED + 1 }, (_, index) =>
      index === 0 ? ["=0", `=SUM(A1:A${PRECEDENTS_TRACED + 1})`] : ["=0"],
    );
    assert.match(traceOf([sheet("S", wide)], "B1"), new RegExp(`Through ${PRECEDENTS_TRACED} formula cell\\(s\\): .* The walk stopped after`));
  });

  it("trace at most PRECEDENTS_CELLS cells and count the rest", () => {
    const lines = precedentCells(
      MODEL,
      Array.from({ length: PRECEDENTS_CELLS + 1 }, () => "Model!B2"),
    );
    assert.equal(lines.length, PRECEDENTS_CELLS + 1);
    assert.equal(lines.at(-1), `1 more cell(s) not traced: at most ${PRECEDENTS_CELLS} a reply.`);
  });
});

describe("one loop among the formulas walked", () => {
  it("is found from the start, its first cell repeated at its end, or none", () => {
    assert.deepEqual(
      loopFrom(
        new Map([
          ["a", ["b"]],
          ["b", ["c"]],
          ["c", ["b"]],
        ]),
        "a",
      ),
      ["b", "c", "b"],
    );
    assert.deepEqual(
      loopFrom(
        new Map([
          ["a", ["b", "c"]],
          ["b", ["c"]],
          ["c", []],
        ]),
        "a",
      ),
      [],
    );
    assert.deepEqual(loopFrom(new Map(), "a"), []);
    assert.deepEqual(loopFrom(new Map([["a", ["a"]]]), "a"), ["a", "a"]);
  });
});

describe("the reply", () => {
  it("lists them, or says nothing when none were asked for", () => {
    assert.deepEqual(precedentCells(MODEL, []), []);
    assert.equal(precedentCellsNote([]), "");
    assert.equal(precedentCellsNote(["a"]), "\nThe input cells the cells asked about rest on:\n- a");
  });

  it("carries them from presentSpreadsheet, the workbook unchanged, and names a malformed request", async () => {
    const sheets = structuredClone(MODEL);
    const result = await executeSpreadsheet({}, { title: "T", sheets, precedents: ["Model!B2"] });
    assert.match(result.message, /\nThe input cells the cells asked about rest on:\n- Model!B2 = 960, from =Model!B1\*12\. It rests on 2 input\(s\): /);
    assert.deepEqual(sheets, MODEL);
    const notAList: Record<string, unknown> = { precedents: "Model!B2" };
    const plain = await executeSpreadsheet({}, { title: "T", sheets: structuredClone(MODEL), ...notAList });
    assert.doesNotMatch(plain.message, /rest on:/);
    assert.match(plain.message, /precedents must be a list of cells such as \["Summary!B4"\], not the text "Model!B2"\./);
  });
});
