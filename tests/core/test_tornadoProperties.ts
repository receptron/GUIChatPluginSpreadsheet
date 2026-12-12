// Tornado rows checked against arithmetic done by hand on generated linear models, where an input's swing
// is 2·d·|coefficient·value|, and against two-value data tables (`sensitivity`) on generated nonlinear
// models. Rerun with TORNADO_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { tornadoCells } from "../../src/core/tornadoCells.js";
import { sensitivityCells } from "../../src/core/sensitivityCells.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { seededRandom, type Random } from "../engine/seededRandom.js";
import { sheet, type Written } from "./writtenSheet.js";

const MODELS = 30;
const INPUTS_MOST = 6;
const CHANGES = [0.05, 0.1, 0.25, 1];
const RELATIVE_CLOSE = 1e-12;
const SPREAD = 200;

/** A row of a tornado's text: the input, its two ends with the results, and its swing. */
interface Row {
  cell: string;
  low: number;
  atLow: number;
  high: number;
  atHigh: number;
  swing: number;
}

const ROW = /^ {2}- (\S+) = \S+: (\S+) gives (\S+), (\S+) gives (\S+); swing (\S+)$/;

const rowsOf = (text: string): Row[] =>
  text.split("\n").flatMap((line) => {
    const match = ROW.exec(line);
    if (match === null) return [];
    const [, cell = "", low, atLow, high, atHigh, swing] = match;
    return [{ cell, low: Number(low), atLow: Number(atLow), high: Number(high), atHigh: Number(atHigh), swing: Number(swing) }];
  });

const closeTo = (actual: number, expected: number, scale = expected): boolean => Math.abs(actual - expected) <= RELATIVE_CLOSE * Math.max(1, Math.abs(scale));

// A swing is the difference of two results, so its rounding is the results' size, not its own; and each result is a
// sum, whose rounding is the size of the terms summed, which cancel to far less than that size when they nearly offset.
const roundingSize = (row: Row, termsSize: number): number => Math.max(Math.abs(row.atLow), Math.abs(row.atHigh), termsSize);

/** A value other than 0, with a fractional part some of the time. */
const nonZero = (random: Random): number => {
  const value = Math.round((random() - 0.5) * SPREAD * 100) / (random() < 0.5 ? 1 : 100);
  return value === 0 ? 1 : value;
};

const inputsSheet = (values: number[]): SpreadsheetSheet =>
  sheet(
    "In",
    values.map((value): Written[] => [value]),
  );

const SEED = Number(process.env["TORNADO_SEED"] ?? Date.now() % 1_000_000) || 1;

describe(`tornadoes over generated models (seed ${SEED})`, () => {
  it("give each input of a linear model the swing 2·d·|coefficient·value|, largest first", () => {
    const random = seededRandom(SEED);
    Array.from({ length: MODELS }).forEach((_, round) => {
      const count = 1 + Math.floor(random() * INPUTS_MOST);
      const values = Array.from({ length: count }, () => nonZero(random));
      const coefficients = Array.from({ length: count }, () => nonZero(random));
      const change = CHANGES[Math.floor(random() * CHANGES.length)] ?? 0.1;
      const constant = nonZero(random);
      const formula = `=${coefficients.map((c, index) => `(${c})*In!A${index + 1}`).join("+")}+${constant}`;
      const termsSize = coefficients.reduce((sum, c, index) => sum + Math.abs(c * (values[index] ?? 0)), 0) * (1 + change) + Math.abs(constant);
      const rows = rowsOf(tornadoCells([inputsSheet(values), sheet("M", [[formula]])], [{ cell: "M!A1", change }])[0] ?? "");
      const label = `seed ${SEED} round ${round}: ${formula} at ${JSON.stringify(values)}, change ${change}`;
      assert.equal(rows.length, count, label);
      rows.forEach((row, index) => {
        const position = Number(row.cell.replace("In!A", "")) - 1;
        const expected = 2 * change * Math.abs((coefficients[position] ?? 0) * (values[position] ?? 0));
        assert.ok(closeTo(row.swing, expected, roundingSize(row, termsSize)), `${label}: ${row.cell} swing ${row.swing}, by hand ${expected}`);
        assert.ok(index === 0 || (rows[index - 1]?.swing ?? 0) >= row.swing - RELATIVE_CLOSE * roundingSize(row, termsSize), `${label}: not ranked`);
      });
    });
  });

  it("answer each nonlinear row as a data table over that input's two values answers", () => {
    const random = seededRandom(SEED + 1);
    Array.from({ length: MODELS }).forEach((_, round) => {
      const values = Array.from({ length: 3 }, () => Math.abs(nonZero(random)));
      const sheets = [inputsSheet(values), sheet("M", [["=In!A1*In!A2/(In!A3+1)+In!A1^2-SQRT(In!A3)"]])];
      const rows = rowsOf(tornadoCells(sheets, [{ cell: "M!A1" }])[0] ?? "");
      rows.forEach((row) => {
        const table = sensitivityCells(sheets, [{ cells: ["M!A1"], inputs: [{ cell: row.cell, values: [row.low, row.high] }] }])[0] ?? "";
        const answers = [...table.matchAll(/: M!A1 = (\S+)$/gm)].map((match) => Number(match[1]));
        const label = `seed ${SEED + 1} round ${round}: ${row.cell} at ${JSON.stringify(values)}`;
        assert.ok(
          closeTo(row.atLow, answers[0] ?? Number.NaN) && closeTo(row.atHigh, answers[1] ?? Number.NaN),
          `${label}: ${JSON.stringify(row)} vs ${answers}`,
        );
      });
    });
  });
});
