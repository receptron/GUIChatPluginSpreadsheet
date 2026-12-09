// A filter view's condition matched as Excel's custom AutoFilter (#1334): cases from Formulon's Excel-saved
// auto_filter_kinds.xlsx, the edges of each cell kind, and generated cells and criteria against a plain reference.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { criterionNumber, meetsCondition, meetsTest, type ConditionOperator, type ConditionTest, type ViewCondition } from "../../src/core/filterCondition.js";
import { spreadsheetError } from "../../src/engine/spreadsheet-errors.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.ts";

const test = (operator: ConditionOperator, value: string): ConditionTest => ({ operator, value });
const one = (operator: ConditionOperator, value: string): ViewCondition => ({ first: test(operator, value), second: null });

/** The cells of `cells` that meet `condition`. */
const kept = (condition: ViewCondition, cells: readonly unknown[]): unknown[] => cells.filter((cell) => meetsCondition(condition, cell));

// Column A of auto_filter_kinds.xlsx's text sheets: row 10 is ="" and row 11 is blank.
const TEXT_COLUMN = ["a", "b", "ab", "*b", "Apple", "apple", "APPLE", "x", "", null, "5", "ba", "~", "a?b", "b*"];
const NUMBER_COLUMN = [5, 5, 4, 3, 3, 2, 1, 9, 8, 7, 10, 6, 0, -1, 5.5];

describe("meetsCondition, as Excel shows the rows of auto_filter_kinds.xlsx", () => {
  it("matches text with wildcards on = and <>, ignoring case", () => {
    assert.deepEqual(kept(one("=", "a*"), TEXT_COLUMN), ["a", "ab", "Apple", "apple", "APPLE", "a?b"]);
    assert.deepEqual(kept(one("=", "?b"), TEXT_COLUMN), ["ab", "*b"]);
    assert.deepEqual(kept(one("=", "*b*"), TEXT_COLUMN), ["b", "ab", "*b", "ba", "a?b", "b*"]);
    assert.deepEqual(kept(one("<>", "a*"), TEXT_COLUMN), ["b", "*b", "x", "", null, "5", "ba", "~", "b*"]);
    assert.deepEqual(
      kept(one("<>", "x"), TEXT_COLUMN),
      TEXT_COLUMN.filter((cell) => cell !== "x"),
    );
  });

  it("reads Excel's non-blank filter, <> a space, as leaving out blank cells and empty texts", () => {
    assert.deepEqual(
      kept(one("<>", " "), TEXT_COLUMN),
      TEXT_COLUMN.filter((cell) => cell !== "" && cell !== null),
    );
  });

  it("orders text as Excel sorts it", () => {
    assert.deepEqual(kept(one(">", "b"), TEXT_COLUMN), ["x", "ba", "b*"]);
  });

  it("compares numbers with a number, and keeps no number for a text pattern", () => {
    assert.deepEqual(kept({ first: test(">", "2"), second: { join: "and", test: test("<", "5") } }, NUMBER_COLUMN), [4, 3, 3]);
    assert.deepEqual(kept({ first: test("<", "2"), second: { join: "or", test: test(">", "8") } }, NUMBER_COLUMN), [1, 9, 10, 0, -1]);
    assert.deepEqual(kept(one("=", "*5*"), NUMBER_COLUMN), []);
    const dates = [45306, 45311, 45325, 45672, 45719, 45719.5, 46300, 46301, 46327];
    assert.deepEqual(kept({ first: test(">=", "45323"), second: { join: "and", test: test("<=", "46022") } }, dates), [45325, 45672, 45719, 45719.5]);
  });
});

describe("meetsTest at the edges of each kind of cell", () => {
  const EVERY: readonly ConditionOperator[] = ["=", "<>", "<", "<=", ">", ">="];
  const met = (cell: unknown, value: string): ConditionOperator[] => EVERY.filter((operator) => meetsTest(test(operator, value), cell));

  it("compares a number cell with a number criterion only", () => {
    assert.deepEqual(met(20, "20"), ["=", "<=", ">="]);
    assert.deepEqual(met(21, " 20 "), ["<>", ">", ">="]);
    assert.deepEqual(met(-0.5, "+1e-1"), ["<>", "<", "<="]);
    assert.deepEqual(met(20, "abc"), ["<>"]);
    assert.deepEqual(met(20, ""), ["<>"]);
  });

  it("compares a text cell with a text criterion only, a text of digits included", () => {
    assert.deepEqual(met("20", "20"), ["<>"]);
    assert.deepEqual(met("West", "west"), ["=", "<=", ">="]);
    assert.deepEqual(met("b", "a"), ["<>", ">", ">="]);
    assert.equal(meetsTest(test("=", "a~*"), "a*"), true);
    assert.equal(meetsTest(test("=", "a~*"), "ab"), false);
    assert.equal(meetsTest(test("=", "a~b"), "a~b"), true);
  });

  it("finds a blank cell or an empty text equal to an empty or all-space criterion, and in no order", () => {
    [null, undefined, ""].forEach((cell) => {
      assert.deepEqual(met(cell, ""), ["="], String(cell));
      assert.deepEqual(met(cell, "  "), ["="], String(cell));
      assert.deepEqual(met(cell, "a"), ["<>"], String(cell));
      assert.deepEqual(met(cell, "*"), ["<>"], String(cell));
      assert.deepEqual(met(cell, "0"), ["<>"], String(cell));
    });
  });

  it("lets a logical, an error, a non-finite number or any other value meet only <>", () => {
    [true, false, spreadsheetError("#N/A"), Number.NaN, Number.POSITIVE_INFINITY, {}, []].forEach((cell) => {
      ["TRUE", "1", "#N/A", "", "*"].forEach((value) => assert.deepEqual(met(cell, value), ["<>"], `${String(cell)} ${value}`));
    });
  });
});

describe("criterionNumber", () => {
  it("reads a decimal number, signed, with an exponent, spaces around it, and nothing else", () => {
    assert.equal(criterionNumber("20"), 20);
    assert.equal(criterionNumber(" -2.5 "), -2.5);
    assert.equal(criterionNumber(".5"), 0.5);
    assert.equal(criterionNumber("5."), 5);
    assert.equal(criterionNumber("1E3"), 1000);
    assert.equal(criterionNumber("+1e-2"), 0.01);
    ["", " ", "abc", "1,000", "0x10", "Infinity", "1e999", "1 2", "--1", "1e", "e1", ".", "5*"].forEach((value) =>
      assert.equal(criterionNumber(value), null, value),
    );
  });
});

// A plain reading of the rule: lower-case texts compared by code point, which agrees with Excel's order over letters and
// digits, so an ordering is generated with those alone (Excel sorts `*`, `?` and `~` before digits).
const NUMBERS = /^\s*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i;

const patternRegex = (pattern: string): RegExp => {
  const source = Array.from(pattern.matchAll(/~[*?]|./g), ([token]) => {
    if (token === "*") return ".*";
    if (token === "?") return ".";
    return (token.length === 2 ? token.slice(1) : token).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }).join("");
  return new RegExp(`^${source}$`, "is");
};

const order = (operator: ConditionOperator, sign: number): boolean =>
  ({ "=": sign === 0, "<>": sign === 0, "<": sign < 0, "<=": sign <= 0, ">": sign > 0, ">=": sign >= 0 })[operator];

function referenceDirect({ operator, value }: ConditionTest, cell: unknown): boolean {
  if (NUMBERS.test(value)) return typeof cell === "number" && Number.isFinite(cell) && order(operator, Math.sign(cell - Number(value)));
  if (cell === null || cell === undefined || cell === "") return (operator === "=" || operator === "<>") && value.trim() === "";
  if (typeof cell !== "string") return false;
  if (operator === "=" || operator === "<>") return patternRegex(value).test(cell);
  const [left, right] = [cell.toLowerCase(), value.toLowerCase()];
  return order(operator, left === right ? 0 : left < right ? -1 : 1);
}

const reference = (condition: ViewCondition, cell: unknown): boolean => {
  const meets = (each: ConditionTest) => (each.operator === "<>" ? !referenceDirect(each, cell) : referenceDirect(each, cell));
  const first = meets(condition.first);
  if (condition.second === null) return first;
  return condition.second.join === "and" ? first && meets(condition.second.test) : first || meets(condition.second.test);
};

const OPERATORS: readonly ConditionOperator[] = ["=", "<>", "<", "<=", ">", ">="];
const CHARACTERS = ["a", "b", "A", "B", "1", "2"];
const PATTERN_CHARACTERS = [...CHARACTERS, "*", "?", "~"];
const CELLS: readonly unknown[] = [null, "", true, false, spreadsheetError("#DIV/0!"), Number.NaN, 0, 1, 2, 2.5, -1, 12, 21];
const NUMBER_CRITERIA = ["0", "1", "2", "2.5", "-1", " 12 ", "+21", "2e0"];

const textOf = (random: Random, characters: readonly string[]): string =>
  Array.from({ length: Math.floor(random() * 4) }, () => pick(random, characters)).join("");

const randomCell = (random: Random): unknown => (random() < 0.5 ? pick(random, CELLS) : textOf(random, CHARACTERS));

function randomTest(random: Random): ConditionTest {
  const operator = pick(random, OPERATORS);
  const characters = operator === "=" || operator === "<>" ? PATTERN_CHARACTERS : CHARACTERS;
  const roll = random();
  const value = roll < 0.3 ? pick(random, NUMBER_CRITERIA) : roll < 0.4 ? pick(random, ["", " ", "  "]) : textOf(random, characters);
  return test(operator, value);
}

const randomCondition = (random: Random): ViewCondition => ({
  first: randomTest(random),
  second: random() < 0.5 ? null : { join: pick(random, ["and", "or"] as const), test: randomTest(random) },
});

describe("meetsCondition over generated cells and criteria", () => {
  const SEED = 1334;
  const CASES = 20_000;

  it(`agrees with a plain reading of the rule (seed ${SEED})`, () => {
    const random = seededRandom(SEED);
    Array.from({ length: CASES }).forEach((_, index) => {
      const condition = randomCondition(random);
      const cell = randomCell(random);
      assert.equal(meetsCondition(condition, cell), reference(condition, cell), `case ${index}: ${JSON.stringify({ condition, cell: String(cell) })}`);
    });
  });

  it(`turns = round with <>, for every cell (seed ${SEED + 1})`, () => {
    const random = seededRandom(SEED + 1);
    Array.from({ length: CASES }).forEach((_, index) => {
      const { value } = randomTest(random);
      const cell = randomCell(random);
      assert.notEqual(meetsTest(test("=", value), cell), meetsTest(test("<>", value), cell), `case ${index}: ${value} ${String(cell)}`);
    });
  });
});
