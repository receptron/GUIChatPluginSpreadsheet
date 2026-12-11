// How a reply writes a calculated range's rows. Rerun the generated check with VALUES_TEXT_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { originArea, rangeValuesLine, shownSize, trimmedRows, VALUES_CELLS } from "../../src/core/rangeValuesText.js";
import { QUOTE_CHARACTER_LIMIT } from "../../src/core/cutText.js";
import type { RangeCell } from "../../src/core/rangeValues.js";
import { forTrials, pick, type Random } from "../engine/seededRandom.js";

const AT_A1 = { prefix: "", top: 0, left: 0 };
const AT_DASH_B2 = { prefix: "Dash!", top: 1, left: 1 };

describe("trimmedRows", () => {
  it("drops trailing blank rows and columns, keeping blanks inside", () => {
    assert.deepEqual(
      trimmedRows([
        [1, null, null],
        [null, "a", null],
        [null, null, null],
      ]),
      [
        [1, null],
        [null, "a"],
      ],
    );
  });

  it("keeps leading blank rows and columns, so the origin still names the first cell", () => {
    assert.deepEqual(
      trimmedRows([
        [null, null],
        [null, 5],
      ]),
      [
        [null, null],
        [null, 5],
      ],
    );
  });

  it("is empty for no rows, and for rows all blank", () => {
    assert.deepEqual(trimmedRows([]), []);
    assert.deepEqual(trimmedRows([[null], [null]]), []);
  });

  it("keeps 0, an empty-looking error and FALSE, which are values", () => {
    assert.deepEqual(trimmedRows([[0, "FALSE", "#N/A", null]]), [[0, "FALSE", "#N/A"]]);
  });
});

describe("originArea", () => {
  it("names one cell alone, and an area by its corners", () => {
    assert.equal(originArea(AT_DASH_B2, 1, 1), "Dash!B2");
    assert.equal(originArea(AT_DASH_B2, 3, 2), "Dash!B2:C4");
    assert.equal(originArea({ prefix: "'Q1 Data'!", top: 0, left: 25 }, 2, 2), "'Q1 Data'!Z1:AA2");
  });
});

describe("shownSize", () => {
  it("shows a range within the budget whole", () => {
    assert.deepEqual(shownSize(10, 20), { rows: 10, cols: 20 });
  });

  it("shows whole rows up to the budget, and at least one", () => {
    assert.deepEqual(shownSize(1000, 3), { rows: Math.floor(VALUES_CELLS / 3), cols: 3 });
    assert.deepEqual(shownSize(5, VALUES_CELLS * 2), { rows: 1, cols: VALUES_CELLS });
  });
});

describe("rangeValuesLine", () => {
  it("gives the trimmed area and its rows as JSON", () => {
    assert.equal(
      rangeValuesLine("Dash!B2:D9", AT_DASH_B2, [
        ["E", 40, null],
        ["N", null, null],
        [null, null, null],
      ]),
      'Dash!B2:C3 = [["E",40],["N",null]]',
    );
  });

  it("says a blank range is blank, as it was written", () => {
    assert.equal(rangeValuesLine("Dash!B2:D9", AT_DASH_B2, [[null, null]]), "Dash!B2:D9 is blank.");
    assert.equal(rangeValuesLine("A1", AT_A1, []), "A1 is blank.");
  });

  it("escapes quotes and backslashes as JSON does, and cuts a long text", () => {
    assert.equal(rangeValuesLine("A1:B1", AT_A1, [['say "hi"\\', "x"]]), 'A1:B1 = [["say \\"hi\\"\\\\","x"]]');
    const long = "y".repeat(QUOTE_CHARACTER_LIMIT + 7);
    assert.equal(rangeValuesLine("A1", AT_A1, [[long]]), `A1 = [["${"y".repeat(QUOTE_CHARACTER_LIMIT)}… [7 more characters]"]]`);
  });

  it("gives a range past the budget's size and its first rows", () => {
    const rows = Array.from({ length: 300 }, (_, row): RangeCell[] => [row, row * 2]);
    const line = rangeValuesLine("Data!A1:B300", AT_A1, rows);
    const shownRows = VALUES_CELLS / 2;
    assert.ok(
      line.startsWith(`A1:B300 holds 300 rows of 2 columns, more than the ${VALUES_CELLS} cells a range shows; A1:B${shownRows} = [[0,0],[1,2],`),
      line,
    );
    assert.ok(line.endsWith(`[${shownRows - 1},${(shownRows - 1) * 2}]]`), line);
  });
});

const VALUES: RangeCell[] = [null, null, 0, -1.5, 42, "a", "", "x y", 'q"', "#N/A", "TRUE"];

const generatedRows = (random: Random): RangeCell[][] => {
  const [height, width] = [Math.floor(random() * 6), 1 + Math.floor(random() * 5)];
  return Array.from({ length: height }, () => Array.from({ length: width }, () => pick(random, VALUES)));
};

describe("generated rows", () => {
  const seed = Number(process.env["VALUES_TEXT_SEED"] ?? Date.now() % 1_000_000);
  it(`parse back to the rows trimmed, and every cell dropped is blank (seed ${seed})`, () => {
    forTrials(seed, 500, (random) => {
      const rows = generatedRows(random);
      const line = rangeValuesLine("A1:E5", AT_A1, rows);
      const trimmed = trimmedRows(rows);
      if (trimmed.length === 0) return assert.equal(line, "A1:E5 is blank.");
      assert.deepEqual(JSON.parse(line.slice(line.indexOf(" = ") + 3)), trimmed, `seed ${seed}`);
      rows.forEach((row, r) =>
        row.forEach((cell, c) => assert.ok(cell === trimmed[r]?.[c] || (cell === null && trimmed[r]?.[c] === undefined), `seed ${seed}`)),
      );
    });
  });
});
