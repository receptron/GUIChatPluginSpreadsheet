// The defined names an opened file lists as not kept lose the names of the slicer caches the import read (#1377):
// hand-picked cases both ways, and generated name lists checked against removing one entry per cache.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { namesWithoutReadCaches, withoutReadCacheNames } from "../../src/core/slicerCacheNames.js";
import type { SlicerImportReport } from "../../src/core/xlsxSlicerImport.js";
import { pick, seededRandom } from "../engine/seededRandom.js";

describe("namesWithoutReadCaches", () => {
  it("drops the name of each cache read, ignoring case, and keeps the others in order", () => {
    assert.deepEqual(namesWithoutReadCaches(["Rate", "Slicer_Product", "Tax"], ["Slicer_Product"]), ["Rate", "Tax"]);
    assert.deepEqual(namesWithoutReadCaches(["スライサー_Product"], ["スライサー_Product"]), []);
    assert.deepEqual(namesWithoutReadCaches(["slicer_region", "Slicer_Product"], ["SLICER_REGION"]), ["Slicer_Product"]);
  });

  it("keeps a Slicer_ name whose cache was not read", () => {
    assert.deepEqual(namesWithoutReadCaches(["Slicer_Product", "Slicer_Region"], ["Slicer_Region"]), ["Slicer_Product"]);
    assert.deepEqual(namesWithoutReadCaches(["Slicer_Product"], []), ["Slicer_Product"]);
    assert.deepEqual(namesWithoutReadCaches(["Slicer_Product"], ["Slicer_Product1", "Slicer_Produc", ""]), ["Slicer_Product"]);
  });

  it("drops the entry spelled as the cache before one spelled otherwise, which is a sheet's own name", () => {
    assert.deepEqual(namesWithoutReadCaches(["slicer_product", "Slicer_Product"], ["Slicer_Product"]), ["slicer_product"]);
    assert.deepEqual(namesWithoutReadCaches(["Slicer_Product", "SLICER_PRODUCT"], ["slicer_product"]), ["SLICER_PRODUCT"]);
  });

  it("drops one entry per cache, however many slicers read it, so a sheet-scoped namesake stays", () => {
    assert.deepEqual(namesWithoutReadCaches(["Slicer_A", "Slicer_A"], ["Slicer_A", "slicer_a"]), ["Slicer_A"]);
    assert.deepEqual(namesWithoutReadCaches(["Slicer_A", "Slicer_B", "Slicer_A"], ["Slicer_A", "Slicer_B"]), ["Slicer_A"]);
  });

  it("answers nothing for no names, and leaves its inputs as they were", () => {
    assert.deepEqual(namesWithoutReadCaches([], ["Slicer_A"]), []);
    assert.deepEqual(namesWithoutReadCaches([], []), []);
    const names = ["Slicer_A", "B"];
    const caches = ["Slicer_A"];
    namesWithoutReadCaches(names, caches);
    assert.deepEqual([names, caches], [["Slicer_A", "B"], ["Slicer_A"]]);
  });
});

describe("withoutReadCacheNames", () => {
  it("drops the names of the caches whose slicers were read, and nothing else of the report", () => {
    const [p, q, rate] = ["Slicer_P", "Slicer_Q", "Rate"].map((name) => ({ name, reason: "r" }));
    const report = { definedNames: [p, q, rate], date1904: true };
    const slicers: SlicerImportReport = { read: [{ slicer: "P", sheet: "S", column: "A", cache: "Slicer_P" }], notRead: [{ slicer: "Q", problem: "source" }] };
    assert.deepEqual(withoutReadCacheNames(report, slicers), { definedNames: [q, rate], date1904: true });
    assert.deepEqual(withoutReadCacheNames(report, { read: [], notRead: [] }), report);
  });
});

/** `names` without, for each distinct cache (its first spelling), the first entry spelled as it, else the first
 *  matching it ignoring case. */
function removedOnce(names: readonly string[], caches: readonly string[]): string[] {
  const firstSpellings = new Map<string, string>();
  caches.forEach((cache) => firstSpellings.set(cache.toUpperCase(), firstSpellings.get(cache.toUpperCase()) ?? cache));
  const ranked = (cache: string): number[] =>
    names
      .map((name, place) => ({ place, rank: name === cache ? 0 : name.toUpperCase() === cache.toUpperCase() ? 1 : 2 }))
      .filter(({ rank }) => rank < 2)
      .toSorted((one, other) => one.rank - other.rank || one.place - other.place)
      .map(({ place }) => place);
  const places = new Set([...firstSpellings.values()].flatMap((cache) => ranked(cache).slice(0, 1)));
  return names.filter((_, place) => !places.has(place));
}

describe("namesWithoutReadCaches over generated names", () => {
  const SEED = 1377;
  const CASES = 500;
  const MAX_NAMES = 8;
  const POOL = ["Slicer_A", "slicer_a", "SLICER_B", "Slicer_B", "Rate", "スライサー_P", "Slicer_A1", "x"];
  const random = seededRandom(SEED);
  const listOf = (): string[] => Array.from({ length: Math.floor(random() * MAX_NAMES) }, () => pick(random, POOL));

  it(`removes exactly one entry per distinct cache that a name matches (seed ${SEED})`, () => {
    Array.from({ length: CASES }).forEach((_, round) => {
      const [names, caches] = [listOf(), listOf()];
      const kept = namesWithoutReadCaches(names, caches);
      assert.deepEqual(kept, removedOnce(names, caches), `case ${round}: ${JSON.stringify({ names, caches })}`);
      const upper = new Set(names.map((name) => name.toUpperCase()));
      const matched = new Set(caches.map((cache) => cache.toUpperCase()).filter((cache) => upper.has(cache)));
      assert.equal(kept.length, names.length - matched.size, `case ${round}`);
    });
  });
});
