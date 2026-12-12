// The pivot field editor's moves (#1180): a pivot entry's areas, and the entry after a field is dragged or a
// value function changed. Rerun the generated checks with PIVOT_MOVES_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pick, seededRandom, type Random } from "../engine/seededRandom.ts";
import { pivotAreas, withFieldMoved, withValueFunction, type FieldMove, type FieldPlace, type PivotAreas } from "../../src/vue/pivotFieldMoves.ts";
import { readPivotTables } from "../../src/engine/pivotTables.ts";
import { PIVOT_FUNCTIONS } from "../../src/engine/pivotSpec.ts";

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

describe(`generated pivot field drags (PIVOT_MOVES_SEED=${SEED})`, () => {
  it("leave every accepted entry a pivot the engine reads, each field in one axis area, other keys kept", () => {
    const random = seededRandom(SEED);
    Array.from({ length: RUNS }).forEach((_run, run) => {
      Array.from({ length: STEPS }).reduce<Record<string, unknown>>((entry, _step, step) => stepDrawn(random, entry, `run ${run} step ${step}`), BASE);
    });
  });
  it("refuse a drag only when the field is not at its place, or it takes out the last row or value field", () => {
    const random = seededRandom(SEED);
    Array.from({ length: RUNS * STEPS }).reduce<Record<string, unknown>>((entry, _step, step) => {
      const areas = pivotAreas(entry);
      const move = moveDrawn(random, areas);
      const after = withFieldMoved(entry, move);
      const label = `step ${step} ${JSON.stringify(move)} on ${JSON.stringify(areas)}: ${JSON.stringify(after)}`;
      const placed = move.from === "list" ? [move.field] : move.from === "values" ? areas.values.map((value) => value.field) : areas[move.from];
      const stale = placed[move.from === "list" ? 0 : move.index]?.toLowerCase() !== move.field.toLowerCase();
      const leavesRows = move.to === "filters" || move.to === "columns" || (move.from === "rows" && (move.to === "list" || move.to === "values"));
      const lastRowLeaves = leavesRows && areas.rows.length === 1 && areas.rows[0]?.toLowerCase() === move.field.toLowerCase();
      const lastValueLeaves = areas.values.length === 1 && move.from === "values" && move.to !== "values";
      assert.equal(typeof after === "string", stale || lastRowLeaves || lastValueLeaves, label);
      return typeof after === "string" ? entry : after;
    }, BASE);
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
