import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { callAtCaret } from "../../src/vue/formulaCallAtCaret.js";

const atEnd = (formula: string) => callAtCaret(formula, formula.length);

describe("callAtCaret: the call and argument the caret is in", () => {
  it("counts the arguments before the caret, with , or ;", () => {
    assert.deepEqual(atEnd("=SUM("), { name: "SUM", argumentIndex: 0 });
    assert.deepEqual(atEnd("=SUM(A1,"), { name: "SUM", argumentIndex: 1 });
    assert.deepEqual(atEnd("=SUM(A1; B1; "), { name: "SUM", argumentIndex: 2 });
    assert.deepEqual(atEnd("=sum(a1, "), { name: "SUM", argumentIndex: 1 });
  });

  it("answers the innermost call, and the outer one once it closes", () => {
    assert.deepEqual(atEnd("=IF(A1>0, SUM(B1, "), { name: "SUM", argumentIndex: 1 });
    assert.deepEqual(atEnd("=IF(A1>0, SUM(B1, B2), "), { name: "IF", argumentIndex: 2 });
    assert.deepEqual(atEnd("=IF(A1>0, SUM(B1, B2)"), { name: "IF", argumentIndex: 1 });
  });

  it("does not count separators inside quoted text or a quoted sheet name, finished or not", () => {
    assert.deepEqual(atEnd('=CONCAT("a,b;c", '), { name: "CONCAT", argumentIndex: 1 });
    assert.deepEqual(atEnd('=CONCAT("a,b;c'), { name: "CONCAT", argumentIndex: 0 });
    assert.deepEqual(atEnd('=CONCAT("say ""x,y""", '), { name: "CONCAT", argumentIndex: 1 });
    assert.deepEqual(atEnd("=SUM('a,b'!A1, "), { name: "SUM", argumentIndex: 1 });
    assert.deepEqual(atEnd("=SUM('a,b"), { name: "SUM", argumentIndex: 0 });
  });

  it("keeps an array constant's and a grouping parenthesis's separators to themselves", () => {
    assert.deepEqual(atEnd("=SUM({1,2;3,4}, "), { name: "SUM", argumentIndex: 1 });
    assert.deepEqual(atEnd("=SUM({1,2;3"), { name: "SUM", argumentIndex: 0 });
    assert.deepEqual(atEnd("=SUM((A1,B1), "), { name: "SUM", argumentIndex: 1 });
    assert.deepEqual(atEnd("=SUM((A1,B1"), { name: "SUM", argumentIndex: 0 });
    assert.deepEqual(atEnd("=INDEX({1,2}, MATCH(1, {1,2}, "), { name: "MATCH", argumentIndex: 2 });
  });

  it("reads the caret where it stands, not the end", () => {
    const formula = "=SUM(A1, B1, C1)";
    assert.deepEqual(callAtCaret(formula, formula.indexOf("A1")), { name: "SUM", argumentIndex: 0 });
    assert.deepEqual(callAtCaret(formula, formula.indexOf("C1")), { name: "SUM", argumentIndex: 2 });
    assert.equal(callAtCaret(formula, formula.length), null);
    assert.equal(callAtCaret(formula, 3), null);
  });

  it("answers null outside every call", () => {
    assert.equal(atEnd("=A1+B1"), null);
    assert.equal(atEnd("=(1, 2"), null);
    assert.equal(atEnd("=SUM (1, "), null);
    assert.equal(atEnd("="), null);
  });

  it("reads an unfinished or malformed formula as far as it goes, a stray closer ignored", () => {
    assert.equal(atEnd("=SUM(A1)),"), null);
    assert.deepEqual(atEnd("=)SUM("), { name: "SUM", argumentIndex: 0 });
    assert.deepEqual(atEnd("=SUM({1,2), "), { name: "SUM", argumentIndex: 0 });
    assert.deepEqual(atEnd("=SUM(}, "), { name: "SUM", argumentIndex: 1 });
    assert.deepEqual(atEnd("=SUM(,,,"), { name: "SUM", argumentIndex: 3 });
  });

  it("answers null for text that is not a formula, or a caret outside it", () => {
    assert.equal(atEnd("SUM(A1, "), null);
    assert.equal(atEnd(""), null);
    assert.equal(callAtCaret("=SUM(", 0), null);
    assert.equal(callAtCaret("=SUM(", -1), null);
    assert.equal(callAtCaret("=SUM(", 6), null);
    assert.equal(callAtCaret("=SUM(", 2.5), null);
    assert.equal(callAtCaret("=SUM(", Number.NaN), null);
  });
});

// Generated calls: arguments drawn from atoms whose own commas and semicolons must not count.
const ATOMS = ["1", "A1", "B2:C3", '"a,b"', '"x;y"', "{1,2;3,4}", "MAX(1, 2)", "(A1,B1)", "'s,t'!A1", "-2.5", "TRUE", '""'];
const SEPARATORS = [",", ";", ", "];

/** A deterministic pseudo-random sequence, so a failure names its seed. */
const randomFrom = (seed: number) => {
  const state = { value: seed };
  return (count: number): number => {
    state.value = (state.value * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state.value % count;
  };
};

const pick = (items: readonly string[], random: (count: number) => number): string => items[random(items.length)] ?? "";

describe("callAtCaret over generated calls", () => {
  it("answers each argument's index at its end, and the next one after a separator", () => {
    const SEED = 1245;
    const CASES = 300;
    const MAX_ARGUMENTS = 6;
    const random = randomFrom(SEED);
    Array.from({ length: CASES }, () => {
      const args = Array.from({ length: 1 + random(MAX_ARGUMENTS) }, () => pick(ATOMS, random));
      const separator = pick(SEPARATORS, random);
      const formula = `=F(${args.join(separator)}${separator}`;
      assert.deepEqual(atEnd(formula), { name: "F", argumentIndex: args.length }, `seed ${SEED}: ${formula}`);
      args.forEach((_, index) => {
        const caret = `=F(${args.slice(0, index + 1).join(separator)}`.length;
        assert.deepEqual(callAtCaret(formula, caret), { name: "F", argumentIndex: index }, `seed ${SEED}: ${formula} at ${caret}`);
      });
    });
  });
});
