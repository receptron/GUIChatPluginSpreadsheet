// Goal seek over a workbook, as presentSpreadsheet answers the agent that asked.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GOAL_SEEK_LIMITS, GOAL_SEEK_REQUESTS, goalSeekCells, goalSeekCellsNote } from "../../src/core/goalSeekCells.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { loadCustomFunctions } from "../../src/engine/customFunctions.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

type Written = string | number | boolean;
const sheet = (name: string, rows: Written[][]): SpreadsheetSheet => ({ name, data: rows.map((row) => row.map((v) => ({ v }))) });
const seekOne = (sheets: SpreadsheetSheet[], cell: string, value: number, changing: string): string =>
  goalSeekCells(sheets, [{ cell, value, changing }])[0] ?? "";
const foundX = (text: string): number => Number(/ when \S+ = (\S+) \(/.exec(text)?.[1]);

const WORKBOOK = [
  sheet("Inputs", [
    ["Rate", 0.05],
    ["Units", 120],
    ["Price", 25],
    ["Name", "abc"],
    ["Double", "=B2*2"],
  ]),
  sheet("Model", [["=Inputs!B2*Inputs!B3", "=A1*(1-Inputs!B1)", "=PMT(Inputs!B1/12,360,-100000)", "=IF(Inputs!B2>100,1,0)", "=Inputs!B2^2"]]),
];

describe("a goal seek", () => {
  it("finds the value, says what the goal cell is then, and leaves the workbook unchanged", () => {
    const sheets = structuredClone(WORKBOOK);
    const text = seekOne(sheets, "Model!B1", 3000, "Inputs!B3");
    assert.match(
      text,
      /^Goal seek: Model!B1 = 3000 when Inputs!B3 = 26\.31578947368\d+ \(Model!B1 is then 3000; \d+ calculations\)\. The workbook is unchanged\.$/,
    );
    assert.deepEqual(sheets, WORKBOOK);
  });

  it("finds a rate through PMT, through a formula on another sheet", () => {
    const x = foundX(seekOne(WORKBOOK, "Model!C1", 1500, "Inputs!B1"));
    assert.ok(Math.abs(x - 0.17913175) < 1e-6, String(x));
  });

  it("reads the changing cell's current value as its start, and a blank one as 0", () => {
    const sheets = [sheet("S", [["", "=A1*2+1"]])];
    assert.equal(foundX(seekOne(sheets, "B1", 11, "A1")), 5);
    assert.equal(foundX(seekOne([sheet("S", [["=Z1+1"]])], "A1", 6, "Z1")), 5);
  });

  it("sees the workbook's own functions", async () => {
    const sheets: SpreadsheetSheet[] = [{ ...sheet("S", [[2, "=TRIPLE(A1)"]]), functions: [{ name: "TRIPLE", params: ["x"], body: "return x * 3;" }] }];
    const functions = await loadCustomFunctions(sheets);
    try {
      const x = foundX(goalSeekCells(sheets, [{ cell: "B1", value: 12, changing: "A1" }], functions)[0] ?? "");
      assert.ok(Math.abs(x - 4) < 1e-9, String(x));
    } finally {
      functions.dispose();
    }
  });
});

describe("a goal seek that finds nothing says why, with the closest value tried", () => {
  it("a formula that jumps across the value", () => {
    assert.match(
      seekOne(WORKBOOK, "Model!D1", 0.5, "Inputs!B2"),
      /^Goal seek: no value of Inputs!B2 found that makes Model!D1 = 0\.5, after \d+ calculations; the formula jumps across 0\.5 without reaching it\. Closest: /,
    );
  });

  it("a value out of reach, at the calculation limit", () => {
    assert.match(
      seekOne(WORKBOOK, "Model!E1", -4, "Inputs!B2"),
      new RegExp(
        `after ${GOAL_SEEK_LIMITS.evaluations} calculations; the search stopped at its limit of ${GOAL_SEEK_LIMITS.evaluations} calculations\\. Closest: Inputs!B2 = \\S+ gives Model!E1 = \\S+\\.$`,
      ),
    );
  });

  it("a goal cell that does not read the changing cell", () => {
    assert.match(
      seekOne(WORKBOOK, "Model!A1", 10, "Inputs!Z9"),
      /; the goal cell kept one value at every value tried, out to \S+ either side of 0, so it may not depend on the changing cell\. Closest: Inputs!Z9 = 0 gives Model!A1 = 3000\.$/,
    );
  });

  it("a goal cell that is never a number", () => {
    assert.match(seekOne([sheet("S", [[1, '=A1&"x"']])], "B1", 3, "A1"), /; the goal cell was not a number at any value tried\.$/);
  });
});

const outside = (place: string): string => `Goal seek: "${place}" is not a cell: Excel's rows run 1 to 1048576 and its columns A to XFD.`;

describe("a changing cell holding a number written as text (#1184)", () => {
  it("is changed from the number formulas read there", () => {
    assert.equal(foundX(seekOne([sheet("S", [["1,200", "=A1*2"]])], "B1", 3000, "A1")), 1500);
    assert.match(seekOne([sheet("S", [["1,200", "=5"]])], "B1", 3, "A1"), /either side of 1200,/);
  });

  it("is refused when it is a code or in the Text format, which formulas read as text", () => {
    assert.equal(seekOne([sheet("S", [["007", "=A1*2"]])], "B1", 3, "A1"), "Goal seek not run: S!A1 holds text, not a number.");
    const textFormat: SpreadsheetSheet = { name: "S", data: [[{ v: "15", f: "@" }, { v: "=A1*2" }]] };
    assert.equal(seekOne([textFormat], "B1", 3, "A1"), "Goal seek not run: S!A1 holds text, not a number.");
  });
});

describe("a goal seek that cannot run", () => {
  it("says so for a changing cell that is not a number, and a goal cell that is not a formula", () => {
    assert.equal(seekOne(WORKBOOK, "Model!A1", 10, "Inputs!B4"), "Goal seek not run: Inputs!B4 holds text, not a number.");
    assert.equal(seekOne(WORKBOOK, "Model!A1", 10, "Inputs!B5"), "Goal seek not run: Inputs!B5 holds a formula; goal seek changes a cell that holds a number.");
    assert.equal(seekOne(WORKBOOK, "Inputs!B2", 10, "Inputs!B3"), "Goal seek not run: Inputs!B2 holds no formula, so no value of another cell changes it.");
    assert.equal(seekOne(WORKBOOK, "Model!A1", 10, "Model!A1"), "Goal seek not run: the goal cell and the changing cell are both Model!A1.");
    assert.equal(seekOne([sheet("S", [[true, "=A1*1"]])], "B1", 2, "A1"), "Goal seek not run: S!A1 holds a value that is not a number, not a number.");
  });

  it("says so for a goal or changing cell outside the sheet", () => {
    assert.equal(seekOne([sheet("S", [[1, "=A1*2"]])], "B1", 2, "A4294967296"), outside("A4294967296"));
    assert.equal(seekOne([sheet("S", [[1, "=A1*2"]])], "B1", 2, "XFE1"), outside("XFE1"));
    assert.equal(seekOne([sheet("S", [[1, "=A1*2"]])], "B1", 2, "A0"), outside("A0"));
    assert.equal(seekOne([sheet("S", [[1, "=A1*2"]])], "A1048577", 2, "A1"), outside("A1048577"));
  });

  it("says so for a cell that is not there", () => {
    assert.equal(seekOne(WORKBOOK, "Nope!A1", 1, "Inputs!B1"), 'Goal seek: Nope!A1: the workbook has no sheet named "Nope".');
    assert.equal(seekOne(WORKBOOK, "Model!A1", 1, "B1:B2"), 'Goal seek: "B1:B2" is not one cell such as Summary!B4.');
  });
});

describe("the requests", () => {
  it("are run at most GOAL_SEEK_REQUESTS a reply", () => {
    const lines = goalSeekCells(
      WORKBOOK,
      Array.from({ length: GOAL_SEEK_REQUESTS + 2 }, () => ({ cell: "Model!A1", value: 6000, changing: "Inputs!B3" })),
    );
    assert.equal(lines.length, GOAL_SEEK_REQUESTS + 1);
    assert.equal(lines.at(-1), `2 more goal seek(s) not run: at most ${GOAL_SEEK_REQUESTS} a reply.`);
  });

  it("stop at the time limit, by the clock given", () => {
    const clock = { now: 0 };
    const tick = (): number => {
      clock.now += GOAL_SEEK_LIMITS.timeMs / 4;
      return clock.now;
    };
    assert.match(
      goalSeekCells(WORKBOOK, [{ cell: "Model!E1", value: -4, changing: "Inputs!B2" }], undefined, tick)[0] ?? "",
      /the search stopped at its time limit of \d+ ms\./,
    );
  });
});

describe("the reply", () => {
  it("lists them, or says nothing when none were asked for", () => {
    assert.deepEqual(goalSeekCells(WORKBOOK, []), []);
    assert.equal(goalSeekCellsNote([]), "");
    assert.equal(goalSeekCellsNote(["a"]), "\nGoal seeks asked for:\n- a");
  });

  it("carries them from presentSpreadsheet, and the workbook it shows is unchanged", async () => {
    const sheets = structuredClone(WORKBOOK);
    const result = await executeSpreadsheet({}, { title: "T", sheets, goalSeek: [{ cell: "Model!B1", value: 3000, changing: "Inputs!B3" }] });
    assert.match(result.message, /\nGoal seeks asked for:\n- Goal seek: Model!B1 = 3000 when Inputs!B3 = 26\.3/);
    assert.deepEqual(sheets, WORKBOOK);
    assert.deepEqual(result.data?.sheets, WORKBOOK);
    const plain = await executeSpreadsheet({}, { title: "T", sheets: structuredClone(WORKBOOK) });
    assert.doesNotMatch(plain.message, /Goal seek/);
  });
});
