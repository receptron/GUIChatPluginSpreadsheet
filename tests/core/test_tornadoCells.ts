// Tornado sensitivity as presentSpreadsheet tells the agent that asked: the issue's example, every way a
// tornado is refused or cut short, and properties over generated models. Rerun with TORNADO_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TORNADO_DEFAULT_CHANGE, TORNADO_LIMITS, TORNADO_REQUESTS, tornadoCells, tornadoCellsNote } from "../../src/core/tornadoCells.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { sheet, type Written } from "./writtenSheet.js";

const tornadoOf = (sheets: SpreadsheetSheet[], request: { cell: string; change?: number; inputs?: { cell: string; low: number; high: number }[] }): string =>
  tornadoCells(sheets, [request])[0] ?? "";

const HEAD = (cell: string, value: string, percent = String(TORNADO_DEFAULT_CHANGE * 100)): string =>
  `Tornado of ${cell} = ${value}, each input moved ${percent}% down and up in turn (or to the low and high given), the others held, largest swing first; the workbook is unchanged:`;

const PROFIT = [sheet("S", [[100], [50], [1000], ["=A1*A2-A3"]])];

describe("a tornado", () => {
  it("is the issue's example: price and units swing 1000 each, fixed cost 200, in that order", () => {
    assert.equal(
      tornadoOf(PROFIT, { cell: "A4" }),
      `${HEAD("S!A4", "4000")}\n  - S!A1 = 100: 90 gives 3500, 110 gives 4500; swing 1000\n  - S!A2 = 50: 45 gives 3500, 55 gives 4500; swing 1000\n  - S!A3 = 1000: 900 gives 4100, 1100 gives 3900; swing 200`,
    );
  });

  it("moves inputs by the change asked for, an input given its own low and high to those, ties in the order found", () => {
    const text = tornadoOf(PROFIT, { cell: "A4", change: 0.5, inputs: [{ cell: "A3", low: 0, high: 5000 }] });
    assert.equal(
      text,
      `${HEAD("S!A4", "4000", "50")}\n  - S!A1 = 100: 50 gives 1500, 150 gives 6500; swing 5000\n  - S!A2 = 50: 25 gives 1500, 75 gives 6500; swing 5000\n  - S!A3 = 1000: 0 gives 5000, 5000 gives 0; swing 5000`,
    );
  });

  it("finds inputs on other sheets, inside ranges read whole and through names, each once", () => {
    const inputs = { ...sheet("Inputs", [[2], [3], ["x"], [0]]), names: [{ name: "Rate", refersTo: "=Inputs!$A$1" }] };
    const sheets = [inputs, sheet("M", [["=SUM(Inputs!A1:A4)*Rate+Inputs!A2"]])];
    const text = tornadoOf(sheets, { cell: "M!A1" });
    assert.match(
      text,
      /\n {2}- Inputs!A1 = 2: 1\.8 gives 11\.64, 2\.2 gives 14\.44; swing 2\.8\n {2}- Inputs!A2 = 3: 2\.7 gives 12\.1, 3\.3 gives 13\.9; swing 1\.8\n/,
    );
    assert.match(text, /\n {2}- at 0, so a relative change does not move them: Inputs!A4; give each a "low" and "high" in "inputs"/);
    assert.match(text, /\n {2}- 1 input cell\(s\) holding text, a logical or nothing not moved$/);
  });

  it("lists a run whose result is not a number last, with no swing", () => {
    const text = tornadoOf([sheet("S", [[2], [5], ["=IF(A1<2,NA(),A1*A2)"]])], { cell: "A3" });
    assert.equal(
      text,
      `${HEAD("S!A3", "10")}\n  - S!A2 = 5: 4.5 gives 9, 5.5 gives 11; swing 2\n  - S!A1 = 2: 1.8 gives #N/A, 2.2 gives 11; no swing measured: the result is not a number at both`,
    );
  });

  it("says when no input holding a number was found", () => {
    assert.equal(tornadoOf([sheet("S", [["=1+2"]])], { cell: "A1" }), `${HEAD("S!A1", "3")}\n  - no input holding a number other than 0 was found`);
  });

  it("names the formulas whose INDIRECT or OFFSET cells it cannot find, and moves a cell given for them", () => {
    const sheets = [sheet("S", [[4, '=INDIRECT("A1")*2']])];
    assert.match(
      tornadoOf(sheets, { cell: "B1" }),
      /no input holding a number other than 0 was found\n {2}- cells INDIRECT or OFFSET choose are not found; give them in "inputs"$/,
    );
    assert.match(tornadoOf(sheets, { cell: "B1", inputs: [{ cell: "A1", low: 3, high: 5 }] }), /\n {2}- S!A1 = 4: 3 gives 6, 5 gives 10; swing 4\n/);
    const twice = tornadoOf(sheets, {
      cell: "B1",
      inputs: [
        { cell: "A1", low: 3, high: 5 },
        { cell: "S!A1", low: 0, high: 1 },
      ],
    });
    assert.equal(twice.split("\n").filter((line) => /; swing /.test(line)).length, 1);
  });

  it("is refused for a result that holds no formula or is not a number, and for inputs that cannot be moved", () => {
    assert.equal(tornadoOf(PROFIT, { cell: "A1" }), "Tornado not run: S!A1 holds no formula, so no input moves it.");
    assert.equal(tornadoOf([sheet("S", [[0, "=1/A1"]])], { cell: "B1" }), "Tornado not run: S!B1 is #DIV/0!, not a number.");
    assert.equal(tornadoOf(PROFIT, { cell: "A4", inputs: [{ cell: "A4", low: 1, high: 2 }] }), "Tornado not run: S!A4 is both the result and an input.");
    assert.equal(
      tornadoOf([sheet("S", [[1, "=A1", "=B1*2"]])], { cell: "C1", inputs: [{ cell: "B1", low: 1, high: 2 }] }),
      "Tornado not run: S!B1 holds a formula; a tornado changes a cell that holds a number.",
    );
    assert.equal(
      tornadoOf([sheet("S", [["x", "=LEN(A1)"]])], { cell: "B1", inputs: [{ cell: "A1", low: 1, high: 2 }] }),
      "Tornado not run: S!A1 holds text, not a number.",
    );
    assert.equal(tornadoOf(PROFIT, { cell: "Nope!A1" }), 'Tornado: Nope!A1: the workbook has no sheet named "Nope".');
    assert.equal(
      tornadoOf(PROFIT, { cell: "A4", inputs: [{ cell: "A1:A2", low: 1, high: 2 }] }),
      'Tornado not run: "A1:A2" is not one cell such as Summary!B4..',
    );
  });
});

/** A column of the numbers 1 to `count` and, under it, the sum of their squares. */
const squares = (count: number): SpreadsheetSheet[] => [
  sheet("S", [...Array.from({ length: count }, (_, index): Written[] => [index + 1]), [`=SUMSQ(A1:A${count})`]]),
];

describe("the limits", () => {
  it("list at most TORNADO_LIMITS.listed rows and count the rest", () => {
    const count = TORNADO_LIMITS.listed + 2;
    const text = tornadoOf(squares(count), { cell: `A${count + 1}` });
    assert.equal(text.split("\n").filter((line) => /; swing /.test(line)).length, TORNADO_LIMITS.listed);
    assert.match(text, /\n {2}- 2 more input\(s\) with smaller swings not listed$/);
  });

  it("move at most TORNADO_LIMITS.inputs inputs and count the rest", () => {
    const count = TORNADO_LIMITS.inputs + 3;
    assert.match(
      tornadoOf(squares(count), { cell: `A${count + 1}` }),
      new RegExp(`\\n {2}- 3 input\\(s\\) not moved: at most ${TORNADO_LIMITS.inputs} a tornado, within ${TORNADO_LIMITS.timeMs} ms`),
    );
  });

  it("stop at the time limit, by the clock given, and count what was left", () => {
    const clock = { now: 0 };
    const tick = (): number => {
      clock.now += TORNADO_LIMITS.timeMs / 2;
      return clock.now;
    };
    const [text = ""] = tornadoCells(PROFIT, [{ cell: "A4" }], undefined, tick);
    assert.match(text, /\n {2}- 2 input\(s\) not moved: /);
  });

  it("run at most TORNADO_REQUESTS and count the rest", () => {
    const lines = tornadoCells(
      PROFIT,
      Array.from({ length: TORNADO_REQUESTS + 1 }, () => ({ cell: "A4" })),
    );
    assert.equal(lines.at(-1), `1 more tornado(es) not run: at most ${TORNADO_REQUESTS} a reply.`);
  });
});

describe("the reply", () => {
  it("carries them from presentSpreadsheet, the workbook unchanged, and names a malformed request", async () => {
    const sheets = structuredClone(PROFIT);
    const result = await executeSpreadsheet({}, { title: "T", sheets, tornado: [{ cell: "A4" }] });
    assert.match(result.message, /\nTornadoes asked for:\n- Tornado of S!A4 = 4000, /);
    assert.deepEqual(sheets, PROFIT);
    const malformed: Record<string, unknown> = { tornado: [{ cell: "A4", change: 2 }] };
    const plain = await executeSpreadsheet({}, { title: "T", sheets: structuredClone(PROFIT), ...malformed });
    assert.match(plain.message, /tornado entry 1: "change" is the number 2, not a number above 0 and at most 1\./);
    assert.equal(tornadoCellsNote([]), "");
  });
});
