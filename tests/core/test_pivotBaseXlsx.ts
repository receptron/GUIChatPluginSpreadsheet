// A value field's Show Values As written as an Excel data field (showDataAs, baseField, baseItem) and read back
// (pivotBaseXlsx.ts). Rerun the generated round trip with PIVOT_BASE_XLSX_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { NEXT_BASE_ITEM, PREVIOUS_BASE_ITEM, drawnInOrder, shownAsKeys, xlsxShownAs, type XlsxPartLookup } from "../../src/core/pivotBaseXlsx.ts";
import { SHOW_VALUES_AS, type PivotBase, type PivotItem, type ShowValuesAs } from "agentcalc/internal/pivotSpec";
import { pick, seededRandom } from "./seededRandom.ts";
import { MAX_PIVOT_ITEMS } from "../../src/core/xlsxPivotParts.ts";

const HEADER = ["Region", "Year", "Sales", "Ok", "Mixed"];
// Mixed holds 2024 and "2024": the engine may take either as the base under different keys, which one index cannot say.
const ITEMS: Record<number, PivotItem[]> = { 0: ["East", "West", ""], 1: [2024, 2025], 3: [true, false], 4: [2024, "2024", 2025] };
const EXPORT = {
  placeOf: (field: string) => HEADER.findIndex((name) => name.toUpperCase() === field.toUpperCase()),
  itemsOf: (place: number) => ITEMS[place] ?? [],
};
const IMPORT: XlsxPartLookup = {
  axisFields: [0, 1, 3],
  nameOf: (field) => HEADER[field] ?? "",
  itemAt: (field, place) => ITEMS[field]?.[place],
  sharedItems: (field) => ITEMS[field] ?? [],
  drawnInOrder: (field) => field !== 3,
};

describe("xlsxShownAs", () => {
  it("writes the value itself and the shares with no base, as Excel writes baseField and baseItem 0", () => {
    assert.deepEqual(xlsxShownAs(null, null, EXPORT), { showDataAs: null, baseField: 0, baseItem: 0 });
    const shares: ShowValuesAs[] = ["percentOfGrandTotal", "percentOfColumnTotal", "percentOfRowTotal"];
    assert.deepEqual(
      shares.map((showAs) => xlsxShownAs(showAs, null, EXPORT)?.showDataAs),
      ["percentOfTotal", "percentOfCol", "percentOfRow"],
    );
  });

  it("writes a running total with its base field's index", () => {
    assert.deepEqual(xlsxShownAs("runningTotalIn", { field: "year" }, EXPORT), { showDataAs: "runningTotal", baseField: 1, baseItem: 0 });
  });

  it("writes a difference with its base item's index, matched as the pivot matches items, or Excel's previous / next", () => {
    assert.deepEqual(xlsxShownAs("differenceFrom", { field: "Region", item: "west" }, EXPORT), { showDataAs: "difference", baseField: 0, baseItem: 1 });
    assert.deepEqual(xlsxShownAs("percentDifferenceFrom", { field: "Year", item: 2025 }, EXPORT), { showDataAs: "percentDiff", baseField: 1, baseItem: 1 });
    assert.deepEqual(xlsxShownAs("differenceFrom", { field: "Ok", item: false }, EXPORT)?.baseItem, 1);
    assert.deepEqual(xlsxShownAs("differenceFrom", { field: "Mixed", item: 2025 }, EXPORT)?.baseItem, 2);
    assert.deepEqual(xlsxShownAs("differenceFrom", { field: "Year", item: "2025" }, EXPORT)?.baseItem, 1);
    assert.deepEqual(xlsxShownAs("differenceFrom", { field: "Region", item: "WEST" }, EXPORT)?.baseItem, 1);
    assert.deepEqual(xlsxShownAs("differenceFrom", { field: "Year", item: "(previous)" }, EXPORT)?.baseItem, PREVIOUS_BASE_ITEM);
    assert.deepEqual(xlsxShownAs("differenceFrom", { field: "Year", item: "(next)" }, EXPORT)?.baseItem, NEXT_BASE_ITEM);
  });

  it("gives none when the base field or item has no index: a field the header lacks, an item the source lacks, an item matched twice", () => {
    const cases: [ShowValuesAs, PivotBase][] = [
      ["runningTotalIn", { field: "Missing" }],
      ["differenceFrom", { field: "Region", item: "North" }],
      ["percentDifferenceFrom", { field: "Year", item: "(Previous)" }],
      ["differenceFrom", { field: "Sales", item: 1 }],
      ["differenceFrom", { field: "Mixed", item: 2024 }],
      ["differenceFrom", { field: "Mixed", item: "2024" }],
    ];
    assert.deepEqual(
      cases.map(([showAs, base]) => xlsxShownAs(showAs, base, EXPORT)),
      cases.map(() => null),
    );
  });
});

describe("shownAsKeys", () => {
  const data = (showDataAs: string, baseField = 0, baseItem = 0) => ({ showDataAs, baseField, baseItem });

  it("reads the value itself and the shares as no keys or showAs alone, whatever base they carry", () => {
    assert.deepEqual(shownAsKeys(data("normal", -1, -1), IMPORT), {});
    assert.deepEqual(shownAsKeys(data("percentOfCol", 9, 9), IMPORT), { showAs: "percentOfColumnTotal" });
  });

  it("reads a running total's base field and leaves its item out", () => {
    assert.deepEqual(shownAsKeys(data("runningTotal", 1, 7), IMPORT), { showAs: "runningTotalIn", baseField: "Year" });
  });

  it("reads a difference's base item by place among the field's items, or previous / next", () => {
    assert.deepEqual(shownAsKeys(data("difference", 0, 1), IMPORT), { showAs: "differenceFrom", baseField: "Region", baseItem: "West" });
    assert.deepEqual(shownAsKeys(data("percentDiff", 1, 0), IMPORT), { showAs: "percentDifferenceFrom", baseField: "Year", baseItem: 2024 });
    assert.deepEqual(shownAsKeys(data("difference", 3, 1), IMPORT), { showAs: "differenceFrom", baseField: "Ok", baseItem: false });
    assert.deepEqual(shownAsKeys(data("difference", 1, PREVIOUS_BASE_ITEM), IMPORT)?.["baseItem"], "(previous)");
    assert.deepEqual(shownAsKeys(data("percentDiff", 1, NEXT_BASE_ITEM), IMPORT)?.["baseItem"], "(next)");
  });

  it("gives none for an option a pivot here lacks, a base field off the axes, or a base item that is blank or missing", () => {
    const cases = [
      data("percentOfParentRow"),
      data("index"),
      data(""),
      data("runningTotal", 2),
      data("runningTotal", -1),
      data("difference", 2, 0),
      data("difference", 0, 2),
      data("difference", 0, 5),
      data("difference", 0, -1),
      data("percentDiff", 1, 1048830),
    ];
    assert.deepEqual(
      cases.map((each) => shownAsKeys(each, IMPORT)),
      cases.map(() => null),
    );
  });

  it("gives none for a running total or a previous / next item along a field shown in another order than a pivot here draws", () => {
    assert.equal(shownAsKeys(data("runningTotal", 3), IMPORT), null);
    assert.equal(shownAsKeys(data("difference", 3, PREVIOUS_BASE_ITEM), IMPORT), null);
    assert.equal(shownAsKeys(data("percentDiff", 3, NEXT_BASE_ITEM), IMPORT), null);
  });

  it("gives none for a base item another shared item matches as loosely, as the engine may take either", () => {
    assert.deepEqual(
      [0, 1, 2].map((place) => shownAsKeys(data("difference", 4, place), { ...IMPORT, axisFields: [4] })?.["baseItem"] ?? null),
      [null, null, 2025],
    );
    const capped: XlsxPartLookup = { ...IMPORT, sharedItems: () => Array.from({ length: MAX_PIVOT_ITEMS }, (_, at) => at) };
    assert.equal(shownAsKeys(data("difference", 1, 0), capped), null);
  });

  it("gives none for an item literally named (previous) or (next), which a pivot here reads as the relative item", () => {
    const literal: XlsxPartLookup = { ...IMPORT, itemAt: (_field, place) => ["(previous)", "(next)", "x"][place] };
    assert.deepEqual(
      [0, 1, 2].map((place) => shownAsKeys(data("difference", 0, place), literal)?.["baseItem"] ?? null),
      [null, null, "x"],
    );
  });
});

describe("drawnInOrder", () => {
  it("holds for a field in its listed order, every shared item listed and already running as SORT orders them", () => {
    const listed: PivotItem[] = [2, 10, "a", "B", "c", false, true];
    assert.equal(drawnInOrder("manual", listed, listed.length), true);
    assert.equal(drawnInOrder("manual", [], 0), true);
    assert.equal(drawnInOrder("manual", ["x"], 1), true);
  });

  it("fails for Excel's own sorts, an unknown sort, items out of that order, or a list missing items or cut at the cap", () => {
    assert.equal(drawnInOrder("ascending", [1, 2], 2), false);
    assert.equal(drawnInOrder("descending", [1, 2], 2), false);
    assert.equal(drawnInOrder("", [1, 2], 2), false);
    assert.equal(drawnInOrder("manual", [10, 2], 2), false);
    assert.equal(drawnInOrder("manual", ["b", "a"], 2), false);
    assert.equal(drawnInOrder("manual", [true, "a"], 2), false);
    assert.equal(drawnInOrder("manual", [1, 2], 3), false);
    assert.equal(drawnInOrder("manual", ["A", "A"], 2), false);
    assert.equal(drawnInOrder("manual", ["a", "A"], 2), false);
    assert.equal(drawnInOrder("manual", ["", "B"], 2), false);
    const capped = Array.from({ length: MAX_PIVOT_ITEMS }, (_, at) => at);
    assert.equal(drawnInOrder("manual", capped, MAX_PIVOT_ITEMS), false);
    assert.equal(drawnInOrder("manual", capped.slice(1), MAX_PIVOT_ITEMS - 1), true);
  });
});

const SEED = Number(process.env["PIVOT_BASE_XLSX_SEED"] ?? Date.now() % 100000);
const TRIALS = 300;
const RELATIVE: PivotItem[] = ["(previous)", "(next)"];

describe(`written and read back (PIVOT_BASE_XLSX_SEED=${SEED})`, () => {
  it("gives the showAs and base written, for every option and every item the source holds", () => {
    const random = seededRandom(SEED);
    Array.from({ length: TRIALS }).forEach(() => {
      const showAs = pick(random, SHOW_VALUES_AS);
      const field = pick(random, [0, 1]);
      const item = pick(random, [...(ITEMS[field] ?? []).filter((each) => each !== ""), ...RELATIVE]);
      const based = showAs === "runningTotalIn" ? { field: HEADER[field] ?? "" } : { field: HEADER[field] ?? "", item };
      const base = ["runningTotalIn", "differenceFrom", "percentDifferenceFrom"].includes(showAs) ? based : null;
      const written = xlsxShownAs(showAs, base, EXPORT);
      assert.ok(written !== null && written.showDataAs !== null);
      const read = shownAsKeys({ ...written, showDataAs: written.showDataAs }, IMPORT);
      const expected = base === null ? { showAs } : { showAs, baseField: base.field, ...("item" in base ? { baseItem: base.item } : {}) };
      assert.deepEqual(read, expected, JSON.stringify({ showAs, base }));
    });
  });
});
