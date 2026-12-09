// Why a cell has its value, as presentSpreadsheet tells the agent that asked. Rerun the generated
// check with EXPLAIN_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EXPLAIN_CELLS, EXPLAIN_PARTS, EXPLAIN_RANGE_COUNTED, EXPLAIN_READS, explainCells, explainCellsNote } from "../../src/core/explainCells.js";
import { EXPLAIN_RANGE_VALUES, tableText } from "../../src/core/explainText.js";
import { QUOTE_CHARACTER_LIMIT } from "../../src/core/cutText.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { recordingName } from "../../src/core/partValues.js";
import { loadCustomFunctions } from "../../src/engine/customFunctions.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { seededRandom } from "../engine/seededRandom.js";
import { sheet, type Written } from "./writtenSheet.js";

const explainOne = (sheets: SpreadsheetSheet[], cell: string): string => explainCells(sheets, [cell])[0] ?? "";

const WORKBOOK = [
  sheet("Summary", [
    ["Widget ", "=VLOOKUP(A1,Data!A:B,2,FALSE)", "=SUM(Data!B:B)/COUNT(Data!B:B)", "=IFERROR(VLOOKUP(A1,Data!A:B,2,FALSE),0)", "=ROW()+COUNTBLANK(Data!C:C)"],
    ["=SEQUENCE(2)", "", true, "=B1", "=A2*10"],
  ]),
  sheet("Data", [
    ["Widget", 10],
    ["Gadget", 12],
    ["Gizmo", "=1/0"],
  ]),
];

describe("a formula cell", () => {
  it("is its value, its formula, what it reads and what its parts come to", () => {
    assert.equal(
      explainOne(WORKBOOK, "Summary!D1"),
      'Summary!D1 = 0, from =IFERROR(VLOOKUP(A1,Data!A:B,2,FALSE),0). It reads A1 = "Widget "; Data!A1:B3 (6 cells: 2 number, 3 text, 1 error, the first error #DIV/0! at Data!B3): "Widget", 10, "Gadget", 12, "Gizmo", …. Its parts: VLOOKUP(A1,Data!A:B,2,FALSE) = #N/A.',
    );
  });

  it("shows text in quotes, so a stray space is seen", () => {
    assert.match(explainOne(WORKBOOK, "Summary!B1"), /^Summary!B1 = #N\/A, from =VLOOKUP\(A1,Data!A:B,2,FALSE\)\. It reads A1 = "Widget "; /);
  });

  it("evaluates each part where the cell is: ROW() and a whole column read as they do there", () => {
    assert.match(explainOne(WORKBOOK, "Summary!E1"), /Its parts: ROW\(\) = 1; COUNTBLANK\(Data!C:C\) = 1048576\.$/);
    assert.match(explainOne(WORKBOOK, "Summary!C1"), /Its parts: SUM\(Data!B:B\) = #DIV\/0!; COUNT\(Data!B:B\) = 2\.$/);
  });

  it("names a cell it reads that holds a formula, with that formula", () => {
    assert.equal(explainOne(WORKBOOK, "D2"), "Summary!D2 = #N/A, from =B1. It reads B1 = #N/A, from =VLOOKUP(A1,Data!A:B,2,FALSE).");
  });

  it("reads a cell a table spilled into as its value, and a written blank as blank", () => {
    assert.equal(explainOne(WORKBOOK, "E2"), "Summary!E2 = 10, from =A2*10. It reads A2 = 1, from =SEQUENCE(2).");
    assert.equal(explainOne(WORKBOOK, "A3"), "Summary!A3 = 2, part of a table a formula above or to the left spilled.");
    assert.equal(explainOne(WORKBOOK, "B2"), "Summary!B2 is blank.");
  });

  it("shows a part that answers a table as its size and first values", () => {
    const sheets = [sheet("S", [[1, 2, 3, "=SUM(SEQUENCE(3,4))+ROWS(A1:C1)"]])];
    assert.match(explainOne(sheets, "D1"), /Its parts: SUM\(SEQUENCE\(3,4\)\) = 78; ROWS\(A1:C1\) = 1\.$/);
    const table = [sheet("S", [[1, 2, 3, "=IFERROR(SEQUENCE(2,3)*A1,0)"]])];
    assert.match(explainOne(table, "D1"), /Its parts: SEQUENCE\(2,3\)\*A1 = a 2×3 table: 1, 2, 3, 4, 5, …\.$/);
  });

  it("shows a large table's size and first values, and a table of exactly as many values without `…`", () => {
    assert.equal(tableText(Array.from({ length: 10_000 }, (_, row) => [row * 2 + 1, row * 2 + 2])), "a 10000×2 table: 1, 2, 3, 4, 5, …");
    const exactly = Array.from({ length: EXPLAIN_RANGE_VALUES }, (_, index) => index);
    assert.equal(tableText([exactly]), `a 1×${EXPLAIN_RANGE_VALUES} table: ${exactly.join(", ")}`);
    assert.equal(tableText([[1], [2, 3]]), "a 2×2 table: 1, 2, 3");
  });

  it("names the sheet of a cell on another sheet, quoted where its name needs it", () => {
    const sheets = [sheet("S", [["='Q1 Data'!A1+Other!B2"]]), sheet("Q1 Data", [[5]]), sheet("Other", [[0], [0, 7]])];
    assert.equal(explainOne(sheets, "A1"), "S!A1 = 12, from ='Q1 Data'!A1+Other!B2. It reads 'Q1 Data'!A1 = 5; Other!B2 = 7.");
  });

  it("says when a sheet the formula names is not there", () => {
    assert.match(explainOne([sheet("S", [["=Nope!A1"]])], "A1"), /It reads Nope!A1: the workbook has no sheet named "Nope"\.$/);
  });

  it("reads a range as written, its blank and spilled cells included; a whole column as far as the calculation reaches", () => {
    assert.equal(explainOne([sheet("S", [[1, "=SUM(A1:A3)"]])], "B1"), "S!B1 = 1, from =SUM(A1:A3). It reads A1:A3 (3 cells: 1 number, 2 blank): 1.");
    const spilled = [sheet("S", [["=SEQUENCE(3)", "=SUM(A1:A3)", "=SUM(A:A)"]])];
    assert.match(explainOne(spilled, "B1"), /It reads A1:A3 \(3 cells: 3 number\): 1, 2, 3\.$/);
    assert.match(explainOne(spilled, "C1"), /It reads A1:A3 \(3 cells: 3 number\): 1, 2, 3\.$/);
  });

  it("names a reference once, however often the formula reads it", () => {
    assert.equal(explainOne([sheet("S", [[2, "=A1*A1+A1"]])], "B1"), "S!B1 = 6, from =A1*A1+A1. It reads A1 = 2.");
  });
});

describe("a cell that is not a formula", () => {
  it("is its value, or blank", () => {
    assert.equal(explainOne(WORKBOOK, "Data!A1"), 'Data!A1 = "Widget", a value, not a formula.');
    assert.equal(explainOne(WORKBOOK, "Summary!C2"), "Summary!C2 = TRUE, a value, not a formula.");
    assert.equal(explainOne(WORKBOOK, "Data!Z99"), "Data!Z99 is blank.");
  });
});

describe("a cell written empty", () => {
  it("is blank whether its value is left out, null or empty text; a space is text, as ISBLANK reads it", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: null }, { v: "" }, {}, { v: " " }, { v: "=A1&B1&C1" }]] }];
    assert.equal(explainOne(sheets, "A1"), "S!A1 is blank.");
    assert.equal(explainOne(sheets, "B1"), "S!B1 is blank.");
    assert.equal(explainOne(sheets, "C1"), "S!C1 is blank.");
    assert.equal(explainOne(sheets, "D1"), 'S!D1 = " ", a value, not a formula.');
    assert.equal(explainOne(sheets, "E1"), 'S!E1 = "", from =A1&B1&C1. It reads A1 is blank; B1 is blank; C1 is blank.');
  });
});

describe("a cell asked about wrongly", () => {
  it("is said to be so", () => {
    assert.equal(explainOne(WORKBOOK, "A1:B2"), '"A1:B2" is not one cell such as Summary!B4.');
    assert.equal(explainOne(WORKBOOK, "hello"), '"hello" is not one cell such as Summary!B4.');
    assert.equal(explainOne(WORKBOOK, ""), '"" is not one cell such as Summary!B4.');
    assert.equal(explainOne(WORKBOOK, "Nope!A1"), 'Nope!A1: the workbook has no sheet named "Nope".');
  });

  it("is not a cell outside Excel's rows and columns, and the last cell still is", () => {
    ["A0", "XFE1", "A1048577", "Summary!A0", "$A$0"].forEach((place) =>
      assert.equal(explainOne(WORKBOOK, place), `"${place}" is not a cell: Excel's rows run 1 to 1048576 and its columns A to XFD.`),
    );
    assert.equal(explainOne(WORKBOOK, "XFD1048576"), "Summary!XFD1048576 is blank.");
  });

  it("is quoted only in part", () => {
    const long = "x".repeat(QUOTE_CHARACTER_LIMIT * 2);
    assert.equal(
      explainOne(WORKBOOK, long),
      `"${"x".repeat(QUOTE_CHARACTER_LIMIT)}… [${QUOTE_CHARACTER_LIMIT} more characters]" is not one cell such as Summary!B4.`,
    );
  });
});

describe("the limits", () => {
  it("explain at most EXPLAIN_CELLS cells and count the rest", () => {
    const cells = Array.from({ length: EXPLAIN_CELLS + 2 }, (_, index) => `Data!A${index + 1}`);
    const explained = explainCells(WORKBOOK, cells);
    assert.equal(explained.length, EXPLAIN_CELLS + 1);
    assert.equal(explained.at(-1), `2 more cell(s) not explained: at most ${EXPLAIN_CELLS} a reply.`);
  });

  it("name at most EXPLAIN_READS references and EXPLAIN_PARTS parts", () => {
    const many = EXPLAIN_READS + EXPLAIN_PARTS;
    const row = [
      ...Array.from({ length: many }, (_, index) => index),
      `=${Array.from({ length: many }, (_, index) => `ABS(${String.fromCharCode(65 + index)}1)`).join("+")}`,
    ];
    const text = explainOne([sheet("S", [row])], `${String.fromCharCode(65 + many)}1`);
    assert.match(text, new RegExp(`; and ${many - EXPLAIN_READS} more\\.`));
    assert.equal(text.split("Its parts: ")[1]?.split("; ").length, EXPLAIN_PARTS);
  });

  it("count at most EXPLAIN_RANGE_COUNTED cells of a range", () => {
    const rows: Written[][] = Array.from({ length: EXPLAIN_RANGE_COUNTED + 5 }, (_, index) => [index === EXPLAIN_RANGE_COUNTED + 1 ? "=1/0" : index + 1]);
    rows[0]?.push("=SUM(A:A)");
    const text = explainOne([sheet("S", rows)], "B1");
    assert.match(
      text,
      new RegExp(
        `It reads A1:A${rows.length} \\(${rows.length} cells; only the first ${EXPLAIN_RANGE_COUNTED} looked at, the rest unchecked: ${EXPLAIN_RANGE_COUNTED} number\\): 1, 2, 3, 4, 5, …\\.`,
      ),
    );
  });

  it("show at most EXPLAIN_RANGE_VALUES of a range and cut long text", () => {
    const rows = Array.from({ length: EXPLAIN_RANGE_VALUES + 3 }, (_, index) => [index === 0 ? "y".repeat(QUOTE_CHARACTER_LIMIT + 5) : index]);
    const text = explainOne([sheet("S", [...rows, ["=COUNTA(A:A)"]])], `A${rows.length + 1}`);
    assert.match(text, new RegExp(`: "${"y".repeat(QUOTE_CHARACTER_LIMIT)}… \\[5 more characters\\]", 1, 2, 3, 4, …\\.$`));
  });
});

describe("the reply", () => {
  it("lists the explanations, or says nothing when none were asked for", () => {
    assert.equal(explainCellsNote([]), "");
    assert.equal(explainCells(WORKBOOK, []).length, 0);
    assert.equal(explainCellsNote(["a", "b"]), "\nThe cells asked about:\n- a\n- b");
  });

  it("carries them from presentSpreadsheet, and the workbook is unchanged", async () => {
    const sheets = structuredClone(WORKBOOK);
    const result = await executeSpreadsheet({}, { title: "T", sheets, explain: ["Summary!E1"] });
    assert.match(result.message, /\nThe cells asked about:\n- Summary!E1 = 1048577, from =ROW\(\)\+COUNTBLANK\(Data!C:C\)\./);
    assert.deepEqual(sheets, WORKBOOK);
    const plain = await executeSpreadsheet({}, { title: "T", sheets: structuredClone(WORKBOOK) });
    assert.doesNotMatch(plain.message, /cells asked about/);
  });

  it("records the parts under a name none of the workbook's functions has", async () => {
    assert.equal(recordingName(new Map()), "Z.EXPLAIN.PARTS");
    assert.equal(
      recordingName(
        new Map([
          ["Z.EXPLAIN.PARTS", 0],
          ["Z.EXPLAIN.PARTS.1", 0],
        ]),
      ),
      "Z.EXPLAIN.PARTS.2",
    );
    const sheets: SpreadsheetSheet[] = [
      { ...sheet("S", [[5, "=Z.EXPLAIN.PARTS(A1)+1"]]), functions: [{ name: "z.explain.parts", params: ["x"], body: "return x * 2;" }] },
    ];
    const functions = await loadCustomFunctions(sheets);
    try {
      assert.match(explainCells(sheets, ["B1"], functions)[0] ?? "", /^S!B1 = 11, .* Its parts: Z\.EXPLAIN\.PARTS\(A1\) = 10\.$/);
    } finally {
      functions.dispose();
    }
  });

  it("evaluates parts with the workbook's own functions in sight", async () => {
    const sheets: SpreadsheetSheet[] = [{ ...sheet("S", [[3, "=TWICE(A1)+TWICE(1)"]]), functions: [{ name: "TWICE", params: ["x"], body: "return x * 2;" }] }];
    const functions = await loadCustomFunctions(sheets);
    try {
      assert.match(explainCells(sheets, ["B1"], functions)[0] ?? "", /^S!B1 = 8, .* Its parts: TWICE\(A1\) = 6; TWICE\(1\) = 2\.$/);
    } finally {
      functions.dispose();
    }
  });
});

const baseSeed = Number(process.env["EXPLAIN_SEED"] ?? Date.now() % 1_000_000);
const CALLS = [
  "SUM(A1:A4)",
  "AVERAGE(A1:A4)",
  "MAX(A1:A4)",
  "COUNT(A1:A4)",
  "COUNTBLANK(A1:A4)",
  "INDEX(A1:A4,2)",
  "VLOOKUP(A1,A1:A4,1,FALSE)",
  "ROW()",
  "LEN(A2)",
  "1/A3",
];
const VALUES: Written[] = [0, 1, -2.5, 7, "x", "", true, "=1/0", "=NA()"];

describe(`a part's value is what that part alone gives in the cell's place (seed ${baseSeed})`, () => {
  it("for generated columns", () => {
    const random = seededRandom(baseSeed);
    const pickCall = (): string => CALLS[Math.floor(random() * CALLS.length)] ?? "ROW()";
    const pickValue = (): Written => VALUES[Math.floor(random() * VALUES.length)] ?? 0;
    Array.from({ length: 60 }).forEach(() => {
      const column = Array.from({ length: 4 }, pickValue);
      const [first, second] = [pickCall(), pickCall()];
      const rows: Written[][] = column.map((value, index) => (index === 0 ? [value, `=${first}`, `=${second}`, `=CHOOSE(1,${first},${second})`] : [value]));
      const sheets = [sheet("S", rows)];
      const alone = ["B1", "C1"].map((cell) => /^S!\w+ = (.*?), from /.exec(explainOne(sheets, cell))?.[1] ?? "");
      const parts = /Its parts: (.*)\.$/.exec(explainOne(sheets, "D1"))?.[1];
      assert.equal(
        parts,
        `${first} = ${alone[0] ?? ""}; ${second} = ${alone[1] ?? ""}`,
        `seed ${baseSeed}: ${first}, ${second} over ${JSON.stringify(column)}`,
      );
    });
  });
});
