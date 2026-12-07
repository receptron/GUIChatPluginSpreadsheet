// The cells that read a cell, directly and through others, as presentSpreadsheet tells the agent
// that asked. Rerun the generated check with DEPENDENTS_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEPENDENTS_CELLS, DEPENDENTS_LISTED, DEPENDENTS_TRACED, dependentCells, dependentCellsNote } from "../../src/core/dependentCells.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { seededRandom } from "../engine/seededRandom.js";

type Written = string | number | boolean;
const sheet = (name: string, rows: Written[][]): SpreadsheetSheet => ({ name, data: rows.map((row) => row.map((v) => ({ v }))) });
const dependentsOf = (sheets: SpreadsheetSheet[], cell: string): string => dependentCells(sheets, [cell])[0] ?? "";

const WORKBOOK = [
  sheet("Summary", [["=SUM(Data!B:B)", "=A1/2", "=B1+Data!B2", "=A1+B1"]]),
  sheet("Data", [
    ["Widget", 10],
    ["Gadget", 12],
  ]),
  sheet("Q1 Report", [['=TEXT(Summary!B1,"0.0")', '=A1&"!"']]),
];

describe("the cells that read a cell", () => {
  it("are listed level by level, each with its value, its formula and the cell it reads it through", () => {
    assert.equal(
      dependentsOf(WORKBOOK, "Data!B2"),
      'Cells that read Data!B2 (6 in all): Summary!A1 = 22, from =SUM(Data!B:B); Summary!C1 = 23, from =B1+Data!B2; Summary!B1 = 11, from =A1/2, through Summary!A1; Summary!D1 = 33, from =A1+B1, through Summary!A1; \'Q1 Report\'!A1 = "11.0", from =TEXT(Summary!B1,"0.0"), through Summary!B1; \'Q1 Report\'!B1 = "11.0!", from =A1&"!", through \'Q1 Report\'!A1.',
    );
  });

  it("name cells on the asked cell's own sheet without the sheet", () => {
    assert.equal(dependentsOf(WORKBOOK, "'Q1 Report'!A1"), 'Cells that read \'Q1 Report\'!A1 (1 in all): B1 = "11.0!", from =A1&"!".');
  });

  it("are none for a cell no formula reads, a range's neighbour included", () => {
    assert.equal(dependentsOf(WORKBOOK, "Data!A1"), "No formula cell reads Data!A1.");
    assert.equal(dependentsOf(WORKBOOK, "Summary!D1"), "No formula cell reads Summary!D1.");
    assert.equal(dependentsOf(WORKBOOK, "Data!C1"), "No formula cell reads Data!C1.");
  });

  it("include a formula reading the cell inside a range, a whole column or a whole row", () => {
    const sheets = [sheet("S", [[1, 2, "=SUM(A1:B1)", "=COUNT(A:A)", "=SUM(2:2)"], [3]])];
    assert.match(dependentsOf(sheets, "A1"), /^Cells that read S!A1 \(2 in all\): C1 = 3, from =SUM\(A1:B1\); D1 = 2, from =COUNT\(A:A\)\.$/);
    assert.match(dependentsOf(sheets, "A2"), /^Cells that read S!A2 \(2 in all\): D1 = 2, from =COUNT\(A:A\); E1 = 3, from =SUM\(2:2\)\.$/);
  });

  it("read a lowercase reference, and a sheet name in another case, as the engine does", () => {
    const sheets = [sheet("Data", [[5]]), sheet("S", [["=Data!a1*2", "=data!A1*2"]])];
    assert.equal(dependentsOf(sheets, "Data!A1"), "Cells that read Data!A1 (2 in all): S!A1 = 10, from =Data!a1*2; S!B1 = 10, from =data!A1*2.");
    assert.equal(dependentsOf(sheets, "S!B1"), "No formula cell reads S!B1.");
  });

  it("leave out a reference written inside text", () => {
    assert.equal(dependentsOf([sheet("S", [[1, '="A1"', '=LEN("A1")']])], "A1"), "No formula cell reads S!A1.");
  });

  it("end at a cycle, each cell listed once", () => {
    const sheets = [sheet("S", [[1, "=A1+C1", "=B1"]])];
    assert.match(dependentsOf(sheets, "A1"), /^Cells that read S!A1 \(2 in all\): B1 = .*, from =A1\+C1; C1 = .*, from =B1, through B1\.$/);
  });

  it("are said to be wrongly asked for, as an explanation is", () => {
    assert.equal(dependentsOf(WORKBOOK, "A1:B2"), '"A1:B2" is not one cell such as Summary!B4.');
    assert.equal(dependentsOf(WORKBOOK, "Nope!A1"), 'Nope!A1: the workbook has no sheet named "Nope".');
    ["A0", "XFE1", "A1048577"].forEach((place) =>
      assert.equal(dependentsOf(WORKBOOK, place), `"${place}" is not a cell: Excel's rows run 1 to 1048576 and its columns A to XFD.`),
    );
  });
});

describe("the limits", () => {
  it("list at most DEPENDENTS_LISTED and count the rest", () => {
    const row: Written[] = [1, ...Array.from({ length: DEPENDENTS_LISTED + 3 }, () => "=A1+1")];
    const text = dependentsOf([sheet("S", [row])], "A1");
    assert.match(text, new RegExp(`^Cells that read S!A1 \\(${DEPENDENTS_LISTED + 3} in all\\): `));
    assert.match(text, /; and 3 more\.$/);
  });

  it("stop the walk at DEPENDENTS_TRACED, and say so", () => {
    const rows: Written[][] = Array.from({ length: DEPENDENTS_TRACED + 5 }, (_, index) => [index === 0 ? 1 : `=A${index}+1`]);
    const text = dependentsOf([sheet("S", rows)], "A1");
    assert.match(
      text,
      new RegExp(
        `^Cells that read S!A1 \\(more than ${DEPENDENTS_TRACED}; the walk stopped there\\): A2 = 2, from =A1\\+1; A3 = 3, from =A2\\+1, through A2; `,
      ),
    );
  });

  it("stop a level that thousands of formulas share, without collecting all of them", () => {
    const readers = DEPENDENTS_TRACED * 200;
    const rows: Written[][] = Array.from({ length: readers + 1 }, (_, index) => [index === 0 ? 1 : "=A$1"]);
    const text = dependentsOf([sheet("S", rows)], "A1");
    assert.match(text, new RegExp(`^Cells that read S!A1 \\(more than ${DEPENDENTS_TRACED}; the walk stopped there\\): A2 = 1, from =A\\$1; A3 = 1, `));
  });

  it("keep the earliest readers of a cell when its level is cut, whether they read it alone or in a range", () => {
    const row: Written[] = [1, "=SUM(A1:A2)", ...Array.from({ length: DEPENDENTS_TRACED + 1 }, () => "=A1")];
    assert.match(dependentsOf([sheet("S", [row])], "A1"), /\(more than \d+; the walk stopped there\): B1 = 1, from =SUM\(A1:A2\); C1 = 1, from =A1; D1 = 1, /);
  });

  it("count a walk that ends at exactly DEPENDENTS_TRACED as all of them", () => {
    const rows: Written[][] = Array.from({ length: DEPENDENTS_TRACED + 1 }, (_, index) => [index === 0 ? 1 : `=A${index}+1`]);
    assert.match(dependentsOf([sheet("S", rows)], "A1"), new RegExp(`^Cells that read S!A1 \\(${DEPENDENTS_TRACED} in all\\): `));
    const wide: Written[][] = [[1, ...Array.from({ length: DEPENDENTS_TRACED }, () => "=A1")]];
    assert.match(dependentsOf([sheet("S", wide)], "A1"), new RegExp(`^Cells that read S!A1 \\(${DEPENDENTS_TRACED} in all\\): `));
  });

  it("look at most DEPENDENTS_CELLS cells and count the rest", () => {
    const lines = dependentCells(
      WORKBOOK,
      Array.from({ length: DEPENDENTS_CELLS + 1 }, () => "Data!A1"),
    );
    assert.equal(lines.at(-1), `1 more cell(s) not looked at: at most ${DEPENDENTS_CELLS} a reply.`);
  });
});

describe("the reply", () => {
  it("lists them, or says nothing when none were asked for", () => {
    assert.deepEqual(dependentCells(WORKBOOK, []), []);
    assert.equal(dependentCellsNote([]), "");
    assert.equal(dependentCellsNote(["a"]), "\nThe cells that read the cells asked about:\n- a");
  });

  it("carries them from presentSpreadsheet beside explanations, and the workbook is unchanged", async () => {
    const sheets = structuredClone(WORKBOOK);
    const result = await executeSpreadsheet({}, { title: "T", sheets, explain: ["Summary!B1"], dependents: ["Data!B1"] });
    assert.match(result.message, /\nThe cells asked about:\n- Summary!B1 = 11, from =A1\/2\. /);
    assert.match(result.message, /\nThe cells that read the cells asked about:\n- Cells that read Data!B1 \(6 in all\): Summary!A1 = 22, /);
    assert.deepEqual(sheets, WORKBOOK);
    const plain = await executeSpreadsheet({}, { title: "T", sheets: structuredClone(WORKBOOK), dependents: "Data!B1" });
    assert.doesNotMatch(plain.message, /cells that read/);
  });
});

const baseSeed = Number(process.env.DEPENDENTS_SEED ?? Date.now() % 1_000_000);

describe(`every formula that reaches the cell through others is listed, and nothing else (seed ${baseSeed})`, () => {
  it("for generated chains of formulas over a column of numbers", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: 40 }).forEach(() => {
      const size = 2 + Math.floor(random() * 5);
      const formulas = Array.from({ length: size }, (_, index) => {
        const reads = Array.from({ length: 1 + Math.floor(random() * 2) }, () => `B${1 + Math.floor(random() * size)}`).filter(
          (ref) => ref !== `B${index + 1}`,
        );
        return reads.length === 0 ? "=A1" : `=A${1 + Math.floor(random() * size)}+${reads.join("+")}`;
      });
      const rows: Written[][] = formulas.map((formula, index) => [index + 1, formula]);
      const asked = 1 + Math.floor(random() * size);
      const listed = new Set([...dependentsOf([sheet("S", rows)], `A${asked}`).matchAll(/(B\d+) = /g)].map((match) => match[1]));
      const expected = new Set<string>();
      const reach = (target: string): void =>
        formulas.forEach((formula, index) => {
          const name = `B${index + 1}`;
          if (!expected.has(name) && new RegExp(`\\b${target}\\b`).test(formula)) {
            expected.add(name);
            reach(name);
          }
        });
      reach(`A${asked}`);
      assert.deepEqual([...listed].toSorted(), [...expected].toSorted(), `seed ${baseSeed}: A${asked} in ${JSON.stringify(formulas)}`);
    });
  });
});
