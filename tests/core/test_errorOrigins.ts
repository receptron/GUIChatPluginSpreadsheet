// Where an error starts (#392). The generated check builds chains whose origin is known and asks for it
// back. Rerun with ORIGINS_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { errorOriginOf, errorOrigins, referencedAreas, type ErrorCell } from "../../src/core/errorOrigins.js";
import { calculationErrors, calculationErrorsNote } from "../../src/core/calculationErrors.js";
import { ERROR_SAMPLES } from "../../src/core/listedFew.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { pick, seededRandom } from "../engine/seededRandom.js";
import { readBudget } from "./readBudget.ts";

const cell = (sheet: string, row: number, col: number, formula: string, code = "#N/A"): ErrorCell => ({ sheet, row, col, code, formula });
const place = ({ sheet, row, col }: ErrorCell): string => `${sheet}!${row},${col}`;
const originsOf = (cells: ErrorCell[]): [string, number][] => errorOrigins(cells).map(({ cell: origin, dependents }) => [place(origin), dependents]);
const sheet = (rows: (string | number)[][], name = "S"): SpreadsheetSheet => ({ name, data: rows.map((row) => row.map((v) => ({ v }))) });

describe("referencedAreas", () => {
  it("reads cells, ranges either way round, other sheets and whole columns and rows", () => {
    assert.deepEqual(referencedAreas("=A1+$B$2", "S"), [
      { sheet: "S", top: 0, bottom: 0, left: 0, right: 0 },
      { sheet: "S", top: 1, bottom: 1, left: 1, right: 1 },
    ]);
    assert.deepEqual(referencedAreas("=SUM(C3:A1)", "S"), [{ sheet: "S", top: 0, bottom: 2, left: 0, right: 2 }]);
    assert.deepEqual(referencedAreas("=Data!B2+'My ''x'''!A1", "S"), [
      { sheet: "Data", top: 1, bottom: 1, left: 1, right: 1 },
      { sheet: "My 'x'", top: 0, bottom: 0, left: 0, right: 0 },
    ]);
    const [column] = referencedAreas("=SUM(B:B)", "S");
    assert.equal(column?.left, 1);
    assert.ok((column?.bottom ?? 0) > 1_000_000);
    assert.deepEqual(referencedAreas("=SUM(Data!2:2)", "S")[0]?.top, 1);
  });

  it("leaves out text, names, numbers and function names that only look like references", () => {
    assert.deepEqual(referencedAreas('=LOG10(2)+1E3+"A1"&ABCD1&log10(1)', "S"), []);
    assert.deepEqual(referencedAreas("=sum(b1:a$2)", "S"), [{ sheet: "S", top: 0, bottom: 1, left: 0, right: 1 }]);
    assert.deepEqual(referencedAreas('=IF(A1="B2:C3",1,0)', "S").length, 1);
    assert.deepEqual(referencedAreas("=A0+ATAN2(1,1)", "S"), []);
    assert.deepEqual(referencedAreas("=LET(A1.x,NA(),A1.x)", "S"), []);
  });
});

describe("errorOrigins", () => {
  it("is empty for no cells, and each cell alone is its own origin", () => {
    assert.deepEqual(errorOrigins([]), []);
    assert.deepEqual(originsOf([cell("S", 0, 0, "=1/0", "#DIV/0!"), cell("S", 1, 0, "=NA()")]), [
      ["S!0,0", 0],
      ["S!1,0", 0],
    ]);
  });

  it("follows a chain back to its start, across sheets and through ranges", () => {
    const cells = [cell("Data", 0, 0, "=VLOOKUP(9,B1:B2,1,FALSE)"), cell("S", 0, 0, "=Data!A1*2"), cell("S", 0, 1, "=SUM(A1:A9)"), cell("S", 5, 5, '=B1&"x"')];
    assert.deepEqual(originsOf(cells), [["Data!0,0", 3]]);
  });

  it("gathers several origins, the one causing most first", () => {
    const cells = [cell("S", 0, 0, "=NA()"), cell("S", 1, 0, "=NA()"), cell("S", 1, 1, "=A2"), cell("S", 2, 1, "=B2"), cell("S", 0, 1, "=A1")];
    assert.deepEqual(originsOf(cells), [
      ["S!1,0", 2],
      ["S!0,0", 1],
    ]);
  });

  it("steps into a range's cells in the engine's reading order, along each row first", () => {
    const cells = [cell("S", 0, 1, "=NA()"), cell("S", 1, 0, "=NA()"), cell("S", 5, 5, "=SUM(A1:B2)")];
    assert.deepEqual(originsOf(cells), [
      ["S!0,1", 1],
      ["S!1,0", 0],
    ]);
  });

  it("stops where the code changes", () => {
    const cells = [cell("S", 0, 0, "=1/0", "#DIV/0!"), cell("S", 0, 1, "=IF(ISERROR(A1),NA(),1)"), cell("S", 0, 2, "=B1")];
    assert.deepEqual(originsOf(cells), [
      ["S!0,1", 1],
      ["S!0,0", 0],
    ]);
  });

  it("ends in a cycle, each cell of it counted once", () => {
    const cells = [cell("S", 0, 0, "=B1"), cell("S", 0, 1, "=A1"), cell("S", 0, 2, "=B1")];
    const origins = errorOrigins(cells);
    assert.equal(origins.length, 1);
    assert.equal(origins[0]?.dependents, 2);
  });

  // Sorting and searching read each cell a few times per halving of the sheet; a pass over the sheet for every
  // cell, or a walk again from every cell, reads each cell once per cell.
  it("stays quick over a long chain and a sheet full of errors", () => {
    const length = 20_000;
    const READS_PER_CELL_PER_HALVING = 4;
    const { counted } = readBudget(READS_PER_CELL_PER_HALVING * length * Math.log2(length));
    const chain = Array.from({ length }, (_, row) => counted(cell("S", row, 0, row === 0 ? "=NA()" : `=A${row}+1`)));
    assert.deepEqual(originsOf(chain), [["S!0,0", length - 1]]);
  });

  it("does not follow a cell into itself, or a sheet that only shares a cell's place", () => {
    assert.deepEqual(originsOf([cell("S", 0, 0, "=A1"), cell("T", 0, 1, "=A1")]), [
      ["S!0,0", 0],
      ["T!0,1", 0],
    ]);
  });
});

const baseSeed = Number(process.env["ORIGINS_SEED"] ?? Date.now() % 1_000_000);

describe(`generated chains (seed ${baseSeed})`, () => {
  it("each cell's origin is the head of its chain", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: 100 }).forEach(() => {
      const chains = Array.from({ length: 1 + Math.floor(random() * 4) }, () => 1 + Math.floor(random() * 6));
      // Chain k lives in column k: its head is an error of its own, each cell below reads the one above.
      const cells = chains.flatMap((length, col) =>
        Array.from({ length }, (_, row) => cell("S", row, col, row === 0 ? "=NA()" : `=${String.fromCharCode(65 + col)}${row}+1`)),
      );
      const expected = chains.map((length, col): [string, number] => [`S!0,${col}`, length - 1]).toSorted((a, b) => b[1] - a[1]);
      assert.deepEqual(originsOf(cells), expected, `seed ${baseSeed}: chains ${JSON.stringify(chains)}`);
    });
  });
});

describe("the reply", () => {
  it("names where the errors start when some cells take theirs from another", () => {
    const result = calculationErrors([
      sheet([
        ["=VLOOKUP(9,C1:C2,1,FALSE)", "=A1*2"],
        ["=1/0", "=B1+1"],
      ]),
    ]);
    assert.equal(result.count, 4);
    assert.equal(result.originCount, 2);
    assert.equal(
      calculationErrorsNote(result),
      " 4 formula cell(s) calculate to an error; fix any that are not meant to be errors before telling the user the spreadsheet is ready. The errors start in 2 cell(s): S!A1 = #N/A (=VLOOKUP(9,C1:C2,1,FALSE)), which 2 other formula cell(s) take their error from; S!A2 = #DIV/0! (=1/0).",
    );
  });

  it("names at most a few origins and counts the rest", () => {
    const rows = Array.from({ length: ERROR_SAMPLES + 2 }, (_, index) => ["=NA()", `=A${index + 1}`]);
    const note = calculationErrorsNote(calculationErrors([sheet(rows)]));
    assert.match(note, new RegExp(`The errors start in ${ERROR_SAMPLES + 2} cell\\(s\\): .*, and 2 more\\.$`));
  });

  it("keeps the first few cells when each error starts on its own", () => {
    const result = calculationErrors([sheet([["=NA()", "=1/0"]])]);
    assert.equal(
      calculationErrorsNote(result),
      " 2 formula cell(s) calculate to an error; fix any that are not meant to be errors before telling the user the spreadsheet is ready: S!A1 = #N/A (=NA()); S!B1 = #DIV/0! (=1/0).",
    );
  });
});

describe("errorOriginOf", () => {
  const SHEETS = ["S", "T"];
  const COLUMNS = ["A", "B", "C", "D"];
  const ROWS = 4;
  const ROUNDS = 500;
  const seed = Number(process.env["ORIGINS_SEED"] ?? Date.now() % 1_000_000);

  const randomCells = (random: () => number): ErrorCell[] => {
    const reference = (): string => `${random() < 0.3 ? `${pick(random, SHEETS)}!` : ""}${pick(random, COLUMNS)}${1 + Math.floor(random() * ROWS)}`;
    const cells = Array.from({ length: 1 + Math.floor(random() * 10) }, () =>
      cell(
        pick(random, SHEETS),
        Math.floor(random() * ROWS),
        Math.floor(random() * COLUMNS.length),
        `=${reference()}+${reference()}`,
        pick(random, ["#N/A", "#DIV/0!"]),
      ),
    );
    return cells.filter((each, index) => cells.findIndex((other) => place(other) === place(each)) === index);
  };

  it(`maps every cell to an origin that is its own, and errorOrigins counts exactly that map (seed ${seed})`, () => {
    const random = seededRandom(seed);
    Array.from({ length: ROUNDS }).forEach(() => {
      const cells = randomCells(random);
      const originOf = errorOriginOf(cells, SHEETS);
      assert.equal(originOf.size, cells.length);
      cells.forEach((each) => {
        const origin = originOf.get(each);
        assert.ok(origin && cells.includes(origin));
        assert.equal(originOf.get(origin), origin);
        assert.equal(origin.code, each.code);
      });
      const counted = errorOrigins(cells, SHEETS).map(({ cell: origin, dependents }) => [place(origin), dependents]);
      const expected = [...new Set(originOf.values())].map((origin) => [place(origin), cells.filter((each) => originOf.get(each) === origin).length - 1]);
      assert.deepEqual(new Set(counted.map((entry) => JSON.stringify(entry))), new Set(expected.map((entry) => JSON.stringify(entry))));
    });
  });

  it("is empty for no cells", () => {
    assert.equal(errorOriginOf([]).size, 0);
  });
});
