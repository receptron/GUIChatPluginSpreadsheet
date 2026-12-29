// matchesEach against an exhaustive search, over generated items, and on lists too long for recursion. Pure.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sameValue } from "../../src/core/dataDescription/acceptEdit.js";
import { isRecord } from "../../src/core/dataDescription/checks.js";
import { MAX_MATCH_STEPS, matchesEach, STRING_CHARS_PER_STEP, TooManyToMatchError, type Entries } from "../../src/core/dataDescription/itemMatching.js";
import { forTrials, pick, type Random } from "./seededRandom.js";

const SEEDS = [1, 2, 3];
const TRIALS_PER_SEED = 3000;
const MAX_ITEMS = 5;
const KEYS = ["a", "b", "c"];
const TOO_LONG_TO_INDEX = 1100;
// Each key of a wide object takes several characters of index text, so a fraction of the limit in keys is past it.
const WIDE_DIVISOR = 4;
const SPLIT_ENTRIES = 4;
const longText = (tail: string): string => `${"y".repeat(TOO_LONG_TO_INDEX)}${tail}`;
const wideObject = (tail: number): Record<string, number> =>
  Object.fromEntries(Array.from({ length: TOO_LONG_TO_INDEX / WIDE_DIVISOR }, (_, at) => [`w${at}`, at === 0 ? tail : 0]));
// Long texts and wide objects are too large to index, so they take the path that compares values directly.
const VALUES: unknown[] = [1, 2, -0, 0, { n: 1, m: 2 }, { m: 2, n: 1 }, [1], { "0": 1 }, "1", longText("a"), longText("b"), wideObject(1), wideObject(2)];
const LONG_LIST = 5000;
const DEEP_NESTING = 20000;
const CRAFTED = 2000;
const SUBSET_KEYS = 16;
// One to index the candidate, then one for the need, one for each side of its single comparison.
const BOUNDARY_STEPS = 4;
const HEAVY_VALUE = 1000;
const WIDE_KEYS = 10000;
const TAGGED_ITEMS = 1000;
const LONG_STRING = 65536;
const STRING_ITEMS = 10;

const holdsAll = (candidate: unknown, entries: Entries): boolean =>
  isRecord(candidate) && entries.every(([key, value]) => Object.hasOwn(candidate, key) && sameValue(candidate[key], value));

/** Every injective choice of candidates, tried in turn. */
function exhaustive(needs: Entries[], candidates: unknown[], taken: ReadonlySet<number> = new Set()): boolean {
  const [need, ...rest] = needs;
  if (need === undefined) return true;
  return candidates.some((candidate, at) => !taken.has(at) && holdsAll(candidate, need) && exhaustive(rest, candidates, new Set([...taken, at])));
}

const itemOf = (random: Random): Record<string, unknown> => Object.fromEntries(KEYS.filter(() => random() < 0.5).map((key) => [key, pick(random, VALUES)]));

const listOf = (random: Random): Record<string, unknown>[] => Array.from({ length: Math.floor(random() * (MAX_ITEMS + 1)) }, () => itemOf(random));

describe("matchesEach", () => {
  it("agrees with an exhaustive search, in any order of either list", () => {
    SEEDS.forEach((seed) =>
      forTrials(seed, TRIALS_PER_SEED, (random) => {
        const needs = listOf(random).map((item) => Object.entries(item));
        const candidates = listOf(random);
        const expected = exhaustive(needs, candidates);
        assert.equal(matchesEach(needs, candidates, holdsAll), expected, `seed ${seed}: ${JSON.stringify([needs, candidates])}`);
        assert.equal(matchesEach([...needs].reverse(), [...candidates].reverse(), holdsAll), expected, `seed ${seed}, reversed`);
      }),
    );
  });

  it("keeps -0 apart from 0 whatever the order, and never reads into a deeply nested value", () => {
    const signed: Entries[] = [[["a", 0]], [["a", -0]]];
    [signed, [...signed].reverse()].forEach((needs) => assert.equal(matchesEach(needs, [{ a: 0 }, { a: 0 }], holdsAll), false));
    assert.equal(matchesEach(signed, [{ a: -0 }, { a: 0 }], holdsAll), true);
    const deep = Array.from({ length: DEEP_NESTING }).reduce<unknown>((inner) => [inner], 1);
    assert.equal(matchesEach([[["a", deep]], [["b", 1]]], [{ b: 1 }, { a: [2] }], holdsAll), false);
  });

  it("finds a matching along a path as long as the lists, without recursion", () => {
    const keyOf = (at: number): string => `k${at}`;
    const needs: Entries[] = Array.from({ length: LONG_LIST }, (_, at) => [[keyOf(at), 1]]);
    const candidates = Array.from({ length: LONG_LIST }, (_, at) => ({
      [keyOf((at + LONG_LIST - 1) % LONG_LIST)]: 1,
      ...(at === LONG_LIST - 1 ? {} : { [keyOf(at)]: 1 }),
    }));
    assert.equal(matchesEach(needs, candidates, holdsAll), true);
    assert.equal(matchesEach(needs, candidates.slice(1), holdsAll), false);
  });

  it("stops past its step budget on lists crafted to make exact matching slow or large, and not before", () => {
    const repeat = (count: number, item: Record<string, unknown>): Record<string, unknown>[] => Array.from({ length: count }, () => ({ ...item }));
    const entriesOf = (items: Record<string, unknown>[]): Entries[] => items.map((item) => Object.entries(item));
    const slow = {
      needs: entriesOf([...repeat(CRAFTED, { a: 1 }), ...repeat(CRAFTED, { b: 1 })]),
      candidates: [...repeat(CRAFTED, { a: 1, b: 1 }), ...repeat(CRAFTED, { a: 1 })],
    };
    const subsets = Array.from({ length: 2 ** SUBSET_KEYS - 1 }, (_, mask) =>
      Object.fromEntries(
        Array.from({ length: SUBSET_KEYS }, (_, bit) => bit)
          .filter((bit) => ((mask + 1) >> bit) & 1)
          .map((bit) => [`k${bit}`, 1]),
      ),
    );
    const large = {
      needs: entriesOf(subsets),
      candidates: repeat(subsets.length, Object.fromEntries(Array.from({ length: SUBSET_KEYS }, (_, bit) => [`k${bit}`, 1]))),
    };
    [slow, large].forEach(({ needs, candidates }) => assert.throws(() => matchesEach(needs, candidates, holdsAll), TooManyToMatchError));
    assert.equal(matchesEach(slow.needs.slice(0, 2), slow.candidates.slice(0, 2), holdsAll, MAX_MATCH_STEPS), true);
    assert.throws(() => matchesEach([[["a", 1]]], [{ a: 1 }], holdsAll, 1), TooManyToMatchError);
  });

  it("counts the size of what each comparison walks, picks the fewest candidates to compare, and stops only past the budget", () => {
    assert.equal(matchesEach([[["a", 1]]], [{ a: 1 }], holdsAll, BOUNDARY_STEPS), true);
    assert.throws(() => matchesEach([[["a", 1]]], [{ a: 1 }], holdsAll, BOUNDARY_STEPS - 1), TooManyToMatchError);
    const heavy: Entries = [["a", Array.from({ length: HEAVY_VALUE }, () => 0)]];
    assert.throws(() => matchesEach([heavy], [{ a: Array.from({ length: HEAVY_VALUE }, () => 0) }], holdsAll, HEAVY_VALUE), TooManyToMatchError);
    const shared = Array.from({ length: HEAVY_VALUE }, () => 0);
    const tagged = Array.from({ length: TAGGED_ITEMS }, (_, at) => ({ future: shared, tag: at }));
    assert.equal(
      matchesEach(
        tagged.map((item) => Object.entries(item)),
        [...tagged].reverse(),
        holdsAll,
      ),
      true,
    );
  });

  it("charges what each comparison walks on the candidate's side too", () => {
    const wide = Object.fromEntries(Array.from({ length: WIDE_KEYS }, (_, at) => [`w${at}`, 1]));
    const needs: Entries[] = Array.from({ length: CRAFTED }, (_, at) => [
      ["anchor", 1],
      ["wide", {}],
      [`k${at}`, 1],
    ]);
    const candidates = [
      { anchor: 1, wide },
      { wide: {}, ...Object.fromEntries(Array.from({ length: CRAFTED }, (_, at) => [`k${at}`, 1])) },
    ];
    assert.throws(() => matchesEach(needs, candidates, holdsAll), TooManyToMatchError);
  });

  it("charges a string comparison by the string's length", () => {
    const text = "x".repeat(LONG_STRING);
    const needs: Entries[] = Array.from({ length: STRING_ITEMS }, (_, at) => [
      ["s", text],
      [`k${at}`, 1],
    ]);
    const candidates = Array.from({ length: STRING_ITEMS }, (_, at) => ({ s: `${text}`, [`k${at}`]: 1 }));
    assert.equal(matchesEach(needs, candidates, holdsAll), true);
    assert.throws(() => matchesEach(needs, candidates, holdsAll, STRING_ITEMS * (LONG_STRING / STRING_CHARS_PER_STEP)), TooManyToMatchError);
  });

  it("matches needs whose entries each fit the index but together do not, in either order", () => {
    const part = "z".repeat(TOO_LONG_TO_INDEX / SPLIT_ENTRIES);
    const entriesOf = (tail: string): Entries =>
      Array.from({ length: SPLIT_ENTRIES }, (_, at) => [`p${at}`, at === SPLIT_ENTRIES - 1 ? `${part}${tail}` : part]);
    const needs = [entriesOf("a"), entriesOf("b"), entriesOf("a")];
    const holder = (tail: string): Record<string, unknown> => Object.fromEntries(entriesOf(tail));
    [needs, [...needs].reverse()].forEach((ordered) => {
      assert.equal(matchesEach(ordered, [holder("a"), holder("b"), holder("a")], holdsAll), true);
      assert.equal(matchesEach(ordered, [holder("a"), holder("b"), holder("b")], holdsAll), false);
    });
  });
});
