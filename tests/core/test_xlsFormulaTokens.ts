import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extraDataFits, formulaTokens, PTG_ARRAY, PTG_EXP, PTG_MEM_AREA } from "../../src/core/xlsFormulaTokens.js";
import { sheetJsInternals } from "./sheetJsInternals.js";
import { lcgRandom, pick, type Random } from "../engine/seededRandom.js";

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values);

describe("formulaTokens: a BIFF8 formula's tokens", () => {
  it("reads fixed-size tokens, strings and attributes, folding operand classes to their base kind", () => {
    // =SUM(A1, "ab") written as a reference (value class), a string, then a function call.
    const formula = bytes(0x44, 0, 0, 0, 0xc0, 0x17, 2, 0, 0x61, 0x62, 0x19, 0x10, 0, 0, 0x41, 4, 0);
    assert.deepEqual(formulaTokens(formula, 0, formula.length), { kinds: [0x24, 0x17, 0x1910, 0x21], overruns: false });
  });

  it("reads a two-byte string by its flag, and a CHOOSE attribute by its jump table", () => {
    const formula = bytes(0x17, 1, 1, 0x61, 0, 0x19, 0x04, 1, 0, 0, 0, 0, 0, 0x1e, 1, 0);
    assert.deepEqual(formulaTokens(formula, 0, formula.length).kinds, [0x17, 0x1904, 0x1e]);
  });

  it("stops at a kind SheetJS does not read, and after a token it reads to the end", () => {
    assert.deepEqual(formulaTokens(bytes(0x1e, 1, 0, 0x30, 0x1e, 1, 0), 0, 7).kinds, [0x1e]);
    assert.deepEqual(formulaTokens(bytes(0x02, 0, 0, 0, 0, 0x1e, 1, 0), 0, 8).kinds, [0x02]);
    assert.deepEqual(formulaTokens(bytes(0x18, 0x55, 0, 0), 0, 4).kinds, []);
  });

  it("goes on past a formula's end when a token crosses it, as SheetJS does, until the bytes end", () => {
    // The length says 2, but the first token takes 3: the PtgExp after it is read too.
    assert.deepEqual(formulaTokens(bytes(0x1e, 1, 0, PTG_EXP, 0, 0, 0, 0), 0, 2).kinds, [0x1e, PTG_EXP]);
  });

  it("reads nothing from empty bytes, a zero length, or a start past the bytes", () => {
    assert.deepEqual(formulaTokens(bytes(), 0, 0).kinds, []);
    assert.deepEqual(formulaTokens(bytes(0x1e, 1, 0), 0, 0).kinds, []);
    assert.deepEqual(formulaTokens(bytes(0x1e, 1, 0), 9, 4).kinds, []);
  });

  it("marks a CHOOSE whose jump table runs past the bytes", () => {
    assert.equal(formulaTokens(bytes(0x19, 0x04, 0xff, 0xff, 0, 0), 0, 6).overruns, true);
    assert.equal(formulaTokens(bytes(0x19, 0x04, 0, 0, 0, 0), 0, 6).overruns, false);
  });
});

describe("extraDataFits: a formula's extra data read without looping past it", () => {
  it("accepts reference lists and array constants within the bytes", () => {
    const extra = bytes(0, 0, 0x01, 0, 0, 0, 0, 0, 0, 0xf0, 0x3f, 1, 0, 0, 0, 0, 0, 0, 0, 0);
    assert.equal(extraDataFits(extra, 0, [PTG_ARRAY, PTG_MEM_AREA]), true);
  });

  it("refuses a reference list whose references run past the bytes, or whose count does (SheetJS reads NaN and never stops)", () => {
    assert.equal(extraDataFits(bytes(0xff, 0xff), 0, [PTG_MEM_AREA]), false);
    assert.equal(extraDataFits(bytes(), 0, [PTG_MEM_AREA]), false);
    assert.equal(extraDataFits(bytes(0x01), 0, [PTG_MEM_AREA]), false);
    assert.equal(extraDataFits(bytes(0, 0), 0, [PTG_MEM_AREA]), true);
  });

  it("refuses a reference list after a string whose length is past the bytes, which loses SheetJS's place", () => {
    // One value: a string whose length word is cut short.
    assert.equal(extraDataFits(bytes(0, 0, 0, 0x02, 0x05), 0, [PTG_ARRAY, PTG_MEM_AREA]), false);
    assert.equal(extraDataFits(bytes(0, 0, 0, 0x02, 0x05), 0, [PTG_ARRAY]), true);
  });

  it("accepts what follows an array constant SheetJS cannot read, since it stops there", () => {
    assert.equal(extraDataFits(bytes(0, 0, 0, 0x77), 0, [PTG_ARRAY, PTG_MEM_AREA]), true);
  });
});

const SEED = 20261209;
const CASES = 3000;

const KNOWN = [
  0x01, 0x02, 0x03, 0x10, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x1b, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x29, 0x2c, 0x39, 0x3b,
  0x3d,
];
const OTHERS = [0x00, 0x30, 0x3e, 0x44, 0x58, 0x5b, 0x50, 0x66, 0x7d, 0x80, 0xff];
const SUBS = [0x00, 0x01, 0x02, 0x04, 0x08, 0x0b, 0x10, 0x19, 0x1d, 0x40, 0x80, 0x33, 0xff];

/** A random formula: known and unknown kinds followed by random payloads, sometimes of the wrong size. */
function generatedFormula(random: Random): { formula: Uint8Array; length: number } {
  const out: number[] = [];
  const count = Math.floor(random() * 6);
  Array.from({ length: count }).forEach(() => {
    const kind = random() < 0.85 ? pick(random, KNOWN) : pick(random, OTHERS);
    out.push(kind);
    if (kind === 0x18 || kind === 0x19) out.push(pick(random, SUBS));
    Array.from({ length: Math.floor(random() * 12) }).forEach(() => out.push(random() < 0.5 ? 0 : Math.floor(random() * 256)));
  });
  const length = Math.max(0, out.length + Math.floor(random() * 7) - 3);
  Array.from({ length: Math.floor(random() * 10) }).forEach(() => out.push(Math.floor(random() * 256)));
  return { formula: Uint8Array.from(out), length };
}

describe(`formulaTokens against SheetJS's own reader over generated formulas (seed ${SEED})`, () => {
  it("finds the tokens SheetJS finds, in order, and the CHOOSE tables it reads past the bytes", async () => {
    const sheetJs = await sheetJsInternals();
    const random = lcgRandom(SEED);
    Array.from({ length: CASES }).forEach(() => {
      const { formula, length } = generatedFormula(random);
      const ours = formulaTokens(formula, 0, length);
      const theirs = sheetJs.tokens(formula, 0, length);
      const label = `${Buffer.from(formula).toString("hex")} / ${length}: ${theirs.names.join(",")}`;
      assert.equal(ours.kinds.length, theirs.names.length, label);
      theirs.names.forEach((name, index) => assert.ok(sheetJs.kindsOfName.get(name)?.includes(ours.kinds[index] ?? -1), label));
      assert.equal(ours.overruns, theirs.chooseOverrun, label);
    });
  });

  it("refuses exactly the extra data SheetJS would read a reference list past", async () => {
    const sheetJs = await sheetJsInternals();
    const random = lcgRandom(SEED + 1);
    const outcomes = Array.from({ length: CASES }, () => {
      const { formula, length } = generatedFormula(random);
      const fits = extraDataFits(formula, length, formulaTokens(formula, 0, length).kinds);
      assert.equal(fits, !sheetJs.extraLoops(formula, 0, length), `${Buffer.from(formula).toString("hex")} / ${length}`);
      return fits;
    });
    assert.ok(new Set(outcomes).size === 2);
  });
});
