// The pivot field editor's moves (#1180): a pivot entry's areas, and the entry after a field is dragged or a
// value function changed. Rerun the generated checks with PIVOT_MOVES_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pick, seededRandom, type Random } from "../core/seededRandom.ts";
import { pivotAreas, withFieldMoved, withValueFunction, type FieldMove, type FieldPlace, type PivotAreas } from "../../src/vue/pivotFieldMoves.ts";
import { readPivotTables } from "agentcalc/internal/pivotTables";
import { PIVOT_FUNCTIONS } from "agentcalc/internal/pivotSpec";

const BASE = {
  source: "Data!A1:E40",
  at: "H2",
  note: "kept",
  rows: ["Region"],
  columns: ["Month"],
  values: ["Sales", { field: "Qty", function: "average" }],
  filters: [{ field: "Product", items: ["Apple"] }],
};

const moved = (move: FieldMove, entry: Record<string, unknown> = BASE): Record<string, unknown> => {
  const result = withFieldMoved(entry, move);
  if (typeof result === "string") throw new Error(result);
  return result;
};

const refusalOf = (result: Record<string, unknown> | string): string => (typeof result === "string" ? result : "");

describe("pivotAreas", () => {
  it("reads the areas as the engine does, a bare value taking SUM", () => {
    assert.deepEqual(pivotAreas(BASE), {
      filters: ["Product"],
      columns: ["Month"],
      rows: ["Region"],
      values: [
        { field: "Sales", function: "SUM" },
        { field: "Qty", function: "AVERAGE" },
      ],
    });
  });
  it("has no areas for an entry the engine cannot read", () => {
    assert.deepEqual(pivotAreas({ source: "A1:B2", at: "D1", rows: [], values: ["x"] }), { filters: [], columns: [], rows: [], values: [] });
  });
});

describe("withFieldMoved", () => {
  it("adds a field from the list at the end of an area, keeping other keys", () => {
    const entry = moved({ field: "Salesperson", from: "list", index: -1, to: "rows" });
    assert.deepEqual(entry["rows"], ["Region", "Salesperson"]);
    assert.equal(entry["note"], "kept");
    assert.equal(entry["source"], BASE.source);
  });
  it("moves an axis field out of its old area, as Excel keeps a field in one of them", () => {
    const entry = moved({ field: "Month", from: "columns", index: 0, to: "rows" });
    assert.deepEqual([entry["rows"], entry["columns"]], [["Region", "Month"], []]);
    const fromList = moved({ field: "month", from: "list", index: -1, to: "filters" });
    assert.deepEqual(pivotAreas(fromList).columns, []);
    assert.deepEqual(pivotAreas(fromList).filters, ["Product", "month"]);
  });
  it("adds a value field again from the list, and keeps a value's function when it is reordered", () => {
    assert.deepEqual(pivotAreas(moved({ field: "Sales", from: "list", index: -1, to: "values" })).values.length, 3);
    assert.deepEqual(pivotAreas(moved({ field: "Sales", from: "values", index: 0, to: "values" })).values, [
      { field: "Qty", function: "AVERAGE" },
      { field: "Sales", function: "SUM" },
    ]);
  });
  it("keeps a filter's items while it stays in Filters and drops them when it leaves", () => {
    const stays = moved({ field: "Region", from: "rows", index: 0, to: "rows" });
    assert.deepEqual(stays["filters"], BASE.filters);
    const back = moved({ field: "Product", from: "list", index: -1, to: "filters" }, moved({ field: "Product", from: "filters", index: 0, to: "columns" }));
    assert.deepEqual(back["filters"], [{ field: "Product" }]);
  });
  it("takes a field out when it is dropped on the field list", () => {
    assert.deepEqual(moved({ field: "Month", from: "columns", index: 0, to: "list" })["columns"], []);
    assert.deepEqual(moved({ field: "Product", from: "filters", index: 0, to: "list" })["filters"], []);
  });
  it("refuses a move that leaves no row or no value field, or names a field no longer at its place", () => {
    assert.match(refusalOf(withFieldMoved(BASE, { field: "Region", from: "rows", index: 0, to: "list" })), /row field/);
    const oneValue = { ...BASE, values: ["Sales"] };
    assert.match(refusalOf(withFieldMoved(oneValue, { field: "Sales", from: "values", index: 0, to: "list" })), /value field/);
    assert.match(refusalOf(withFieldMoved(BASE, { field: "Month", from: "rows", index: 0, to: "columns" })), /no longer/);
    assert.match(refusalOf(withFieldMoved(BASE, { field: "Qty", from: "values", index: 7, to: "list" })), /no longer/);
  });
  it("does not add a columns or filters key an entry did not have when it stays empty", () => {
    const plain = { source: "A1:C9", at: "E1", rows: ["Region"], values: ["Sales"] };
    assert.deepEqual(Object.keys(moved({ field: "Month", from: "list", index: -1, to: "rows" }, plain)).toSorted(), ["at", "rows", "source", "values"]);
  });
});

describe("withValueFunction", () => {
  it("sets one value field's function", () => {
    const entry = withValueFunction(BASE, 1, "MEDIAN");
    assert.ok(typeof entry !== "string");
    assert.deepEqual(pivotAreas(entry).values, [
      { field: "Sales", function: "SUM" },
      { field: "Qty", function: "MEDIAN" },
    ]);
  });
});

// ---- generated: any sequence of drags keeps the entry a pivot the engine reads ----

const SEED = Number(process.env["PIVOT_MOVES_SEED"] ?? Date.now() % 100000);
const RUNS = 40;
const STEPS = 25;
const FIELDS = ["Region", "Product", "Month", "Salesperson", "Sales", "Qty"];
const PLACES: readonly FieldPlace[] = ["list", "filters", "columns", "rows", "values"];
const STALE_INDEX_CHANCE = 0.1;
const FUNCTION_CHANCE = 0.2;

/** A drag from a field's real place (or, sometimes, a place it is not at). */
function moveDrawn(random: Random, areas: PivotAreas): FieldMove {
  const from = pick(random, PLACES);
  const to = pick(random, PLACES);
  const placed = from === "list" ? [] : from === "values" ? areas.values.map((value) => value.field) : areas[from];
  if (placed.length === 0 || random() < STALE_INDEX_CHANCE) return { field: pick(random, FIELDS), from, index: placed.length, to };
  const index = Math.floor(random() * placed.length);
  return { field: placed[index] ?? "", from, index, to };
}

const axisFields = (areas: PivotAreas): string[] => [...areas.filters, ...areas.columns, ...areas.rows].map((name) => name.toLowerCase());

/** What must hold after one step: refused exactly when it would empty rows or values, else readable with the other keys kept. */
function checkStep(before: Record<string, unknown>, after: Record<string, unknown> | string, label: string): void {
  if (typeof after === "string") return;
  const reading = readPivotTables([after]);
  assert.deepEqual(reading.problems, [], label);
  const areas = pivotAreas(after);
  assert.equal(new Set(axisFields(areas)).size, axisFields(areas).length, `${label}: a field in two axis areas`);
  assert.deepEqual([after["source"], after["at"], after["note"]], [before["source"], before["at"], before["note"]], label);
}

/** The count of each value field and function: a move between areas never changes the functions of values that stay. */
const valueCounts = (areas: PivotAreas): string[] => areas.values.map((value) => `${value.field}:${value.function}`).toSorted();

function stepDrawn(random: Random, entry: Record<string, unknown>, label: string): Record<string, unknown> {
  const areas = pivotAreas(entry);
  if (random() < FUNCTION_CHANCE) {
    const changed = withValueFunction(entry, Math.floor(random() * areas.values.length), pick(random, PIVOT_FUNCTIONS));
    checkStep(entry, changed, label);
    return typeof changed === "string" ? entry : changed;
  }
  const move = moveDrawn(random, areas);
  const after = withFieldMoved(entry, move);
  const stepLabel = `${label} ${JSON.stringify(move)}`;
  checkStep(entry, after, stepLabel);
  if (typeof after !== "string" && move.from === "values" && move.to === "values")
    assert.deepEqual(valueCounts(pivotAreas(after)), valueCounts(areas), stepLabel);
  return typeof after === "string" ? entry : after;
}

// Values shown against a base field (Running Total In on Month, Difference From on Region), which must stay on an axis.
const BASED = {
  ...BASE,
  values: [
    { field: "Sales", showAs: "runningTotalIn", baseField: "Month" },
    { field: "Qty", function: "average", showAs: "differenceFrom", baseField: "region", baseItem: "(previous)" },
  ],
};

const AXIS_PLACES: readonly FieldPlace[] = ["rows", "columns"];
const sameName = (a: string | undefined, b: string): boolean => a?.toLowerCase() === b.toLowerCase();

/** Whether `move` leaves its field off both rows and columns while a value that stays is shown against it. */
function takesOffBase(areas: PivotAreas, move: FieldMove): boolean {
  const onAxes = [...areas.rows, ...areas.columns].some((name) => sameName(name, move.field));
  const onAxesAfter = AXIS_PLACES.includes(move.to) || (move.to !== "filters" && onAxes && !AXIS_PLACES.includes(move.from));
  const valueLeaves = move.from === "values" && move.to !== "values";
  const staying = areas.values.filter((_, index) => !(valueLeaves && index === move.index));
  return !onAxesAfter && staying.some((value) => sameName(value.baseField, move.field));
}

/** Whether `withFieldMoved` must refuse `move`: a stale place, the last row or value field, or a base field taken off the axes. */
function refusalExpected(areas: PivotAreas, move: FieldMove): boolean {
  const placed = move.from === "list" ? [move.field] : move.from === "values" ? areas.values.map((value) => value.field) : areas[move.from];
  const stale = !sameName(placed[move.from === "list" ? 0 : move.index], move.field);
  const leavesRows = move.to === "filters" || move.to === "columns" || (move.from === "rows" && (move.to === "list" || move.to === "values"));
  const lastRowLeaves = leavesRows && areas.rows.length === 1 && sameName(areas.rows[0], move.field);
  const lastValueLeaves = areas.values.length === 1 && move.from === "values" && move.to !== "values";
  return stale || lastRowLeaves || lastValueLeaves || takesOffBase(areas, move);
}

describe(`generated pivot field drags (PIVOT_MOVES_SEED=${SEED})`, () => {
  [BASE, BASED].forEach((start, which) => {
    it(`leave every accepted entry a pivot the engine reads, each field in one axis area, other keys kept (start ${which})`, () => {
      const random = seededRandom(SEED);
      Array.from({ length: RUNS }).forEach((_run, run) => {
        Array.from({ length: STEPS }).reduce<Record<string, unknown>>((entry, _step, step) => stepDrawn(random, entry, `run ${run} step ${step}`), start);
      });
    });
    it(`refuse a drag only when the field is not at its place, it takes out the last row or value field, or a base field (start ${which})`, () => {
      const random = seededRandom(SEED);
      Array.from({ length: RUNS * STEPS }).reduce<Record<string, unknown>>((entry, _step, step) => {
        const areas = pivotAreas(entry);
        const move = moveDrawn(random, areas);
        const after = withFieldMoved(entry, move);
        const label = `step ${step} ${JSON.stringify(move)} on ${JSON.stringify(areas)}: ${JSON.stringify(after)}`;
        assert.equal(typeof after === "string", refusalExpected(areas, move), label);
        return typeof after === "string" ? entry : after;
      }, start);
    });
  });
});

describe("a value field shown against a base field", () => {
  it("reads its base, and keeps it through moves between rows and columns and a function change", () => {
    assert.deepEqual(pivotAreas(BASED).values, [
      { field: "Sales", function: "SUM", showAs: "runningTotalIn", baseField: "Month" },
      { field: "Qty", function: "AVERAGE", showAs: "differenceFrom", baseField: "Region", baseItem: "(previous)" },
    ]);
    const swapped = moved({ field: "Month", from: "columns", index: 0, to: "rows" }, BASED);
    assert.deepEqual(swapped["values"], pivotAreas(BASED).values);
    const changed = withValueFunction(swapped, 1, "MAX");
    if (typeof changed === "string") throw new Error(changed);
    const [pivot] = readPivotTables([changed]).pivots;
    assert.deepEqual(pivot?.bases, [{ field: "Month" }, { field: "Region", item: "(previous)" }]);
    assert.deepEqual(pivot?.functions, ["SUM", "MAX"]);
  });

  it("keeps a base item that is a number or a logical", () => {
    const entry = { ...BASED, values: [{ field: "Sales", showAs: "percentDifferenceFrom", baseField: "Month", baseItem: 3 }] };
    assert.deepEqual(pivotAreas(entry).values, [{ field: "Sales", function: "SUM", showAs: "percentDifferenceFrom", baseField: "Month", baseItem: 3 }]);
    const flagged = { ...entry, values: [{ ...entry.values[0], baseItem: false }] };
    assert.equal(pivotAreas(flagged).values[0]?.baseItem, false);
  });

  it("refuses taking its base field to Filters or the field list, and allows it once that value is gone", () => {
    const toFilters = withFieldMoved(BASED, { field: "Month", from: "columns", index: 0, to: "filters" });
    assert.equal(refusalOf(toFilters), 'a value is shown against "Month", which must stay a row or column field');
    const twoRows = { ...BASED, rows: ["Region", "Salesperson"] };
    assert.match(refusalOf(withFieldMoved(twoRows, { field: "Region", from: "rows", index: 0, to: "list" })), /"Region"/);
    assert.match(refusalOf(withFieldMoved(twoRows, { field: "Region", from: "rows", index: 0, to: "values" })), /"Region"/);
    const spelledLower = moved({ field: "month", from: "list", index: -1, to: "rows" }, BASED);
    assert.deepEqual([spelledLower["rows"], spelledLower["columns"]], [["Region", "month"], []]);
    const salesOut = moved({ field: "Sales", from: "values", index: 0, to: "list" }, BASED);
    assert.deepEqual(moved({ field: "Month", from: "columns", index: 0, to: "list" }, salesOut)["columns"], []);
  });
});

describe("a field's date group and a value field's Show Values As", () => {
  const SHOWN = {
    ...BASE,
    rows: [{ field: "Date", group: "quarter" }, "Region"],
    columns: ["Month"],
    values: [
      { field: "Sales", showAs: "percentOfRowTotal" },
      { field: "Qty", function: "average" },
    ],
  };

  it("keep their entries wherever the field moves between rows and columns, and when another field moves", () => {
    const toColumns = moved({ field: "Date", from: "rows", index: 0, to: "columns" }, SHOWN);
    assert.deepEqual(toColumns["columns"], ["Month", { field: "Date", group: "quarter" }]);
    assert.deepEqual(toColumns["rows"], ["Region"]);
    const regionOut = moved({ field: "Region", from: "rows", index: 1, to: "list" }, SHOWN);
    assert.deepEqual(regionOut["rows"], [{ field: "Date", group: "quarter" }]);
    assert.deepEqual(regionOut["values"], [
      { field: "Sales", function: "SUM", showAs: "percentOfRowTotal" },
      { field: "Qty", function: "AVERAGE" },
    ]);
  });

  it("keep a value field's showAs when its function changes, and the pivot reads as written", () => {
    const changed = withValueFunction(SHOWN, 0, "MAX");
    if (typeof changed === "string") throw new Error(changed);
    assert.deepEqual(changed["values"], [
      { field: "Sales", function: "MAX", showAs: "percentOfRowTotal" },
      { field: "Qty", function: "AVERAGE" },
    ]);
    const [pivot] = readPivotTables([changed]).pivots;
    assert.deepEqual(
      [pivot?.rowGroups, pivot?.showAs],
      [
        ["quarter", null],
        ["percentOfRowTotal", null],
      ],
    );
  });

  it("is not added to a field that had none: a value dragged in from the list shows its value", () => {
    const added = moved({ field: "Sales", from: "list", index: 0, to: "values" }, SHOWN);
    assert.deepEqual((Array.isArray(added["values"]) ? added["values"] : []).at(-1), { field: "Sales", function: "SUM" });
  });
});
