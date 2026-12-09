import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readSheetViews, storedView, viewColumn, type FilterView, type ViewSortDirection } from "../../src/core/filterViews.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.ts";

describe("viewColumn", () => {
  it("reads column letters in either case, and nothing else", () => {
    assert.equal(viewColumn("A"), 0);
    assert.equal(viewColumn(" b "), 1);
    assert.equal(viewColumn("AA"), 26);
    assert.equal(viewColumn("XFD"), 16_383);
    [undefined, null, 1, "", "XFE", "ZZZZ", "B2", "1", {}].forEach((written) => assert.equal(viewColumn(written), null, String(written)));
  });
});

describe("readSheetViews", () => {
  it("reads views, the one the sheet opens with, and slicers", () => {
    const read = readSheetViews({
      filterViews: [
        { name: " West ", filters: [{ column: "b", values: ["West", "2024", "TRUE", ""] }], sort: { column: "D", direction: "descending" } },
        { name: "All" },
      ],
      activeFilterView: "west",
      slicers: [{ column: "B", title: "Region" }, { column: "C" }],
    });
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.views[0], { name: "West", filters: [{ col: 1, shown: ["West", "2024", "TRUE", ""] }], sort: { col: 3, direction: "descending" } });
    assert.deepEqual(read.views[1], { name: "All", filters: [], sort: null });
    assert.equal(read.active, read.views[0]);
    assert.deepEqual(read.slicers, [
      { col: 1, title: "Region" },
      { col: 2, title: null },
    ]);
  });

  it("reads a sheet without views as none, and a sort without a direction as ascending", () => {
    assert.deepEqual(readSheetViews({}), { views: [], active: null, slicers: [], problems: [] });
    assert.deepEqual(readSheetViews({ filterViews: [{ name: "x", sort: { column: "A" } }] }).views[0]?.sort, { col: 0, direction: "ascending" });
  });

  it("leaves out and names each part it cannot read, keeping the rest", () => {
    const read = readSheetViews({
      filterViews: [
        "x",
        { name: "" },
        {
          name: "a",
          filters: [
            { column: "7", values: [] },
            { column: "B", values: "West" },
            { column: "C", values: [null] },
            { column: "E", values: ["x", 1, true] },
            { column: "D", values: ["k"] },
          ],
        },
        { name: "A" },
        { name: "b", filters: "B", sort: { column: "C", direction: "up" } },
      ],
      activeFilterView: "missing",
      slicers: [{ column: "?" }, 3, { column: "B" }, { column: "b" }, { column: "C", title: 123 }, { column: "D", title: null }],
    });
    assert.deepEqual(
      read.views.map((view) => view.name),
      ["a", "b"],
    );
    assert.deepEqual(read.views[0]?.filters, [{ col: 3, shown: ["k"] }]);
    assert.equal(read.views[1]?.sort, null);
    assert.equal(read.active, null);
    assert.deepEqual(read.slicers, [
      { col: 1, title: null },
      { col: 3, title: null },
    ]);
    assert.deepEqual(read.problems, [
      'filterViews entry 1: "x" is not { name, filters, sort }',
      'filterViews entry 2: name "" is not a name',
      'filterViews entry 3: "a": column "7" is not a column such as B',
      'filterViews entry 3: "a": values "West" of column B are not a list of texts',
      'filterViews entry 3: "a": values [null] of column C are not a list of texts',
      'filterViews entry 3: "a": values ["x",1,true] of column E are not a list of texts',
      'filterViews entry 4: "A" names a view given before',
      'filterViews entry 5: "b": filters "B" is not a list',
      'filterViews entry 5: "b": sort direction "up" is not "ascending" or "descending"',
      'activeFilterView "missing" names no view of the sheet',
      'slicers entry 1: column "?" is not a column such as B',
      "slicers entry 2: 3 is not { column, title }",
      "slicers entry 4: column B has a slicer already",
      "slicers entry 5: title 123 of column C is not a text",
    ]);
  });

  it("reads lists that are not lists as nothing, naming them", () => {
    assert.deepEqual(readSheetViews({ filterViews: {}, slicers: "B" }).problems, ["filterViews {} is not a list", 'slicers "B" is not a list']);
  });

  it("keeps the last filter written for a column, and each kept text once", () => {
    const read = readSheetViews({
      filterViews: [
        {
          name: "v",
          filters: [
            { column: "A", values: ["x", "x"] },
            { column: "a", values: ["y"] },
          ],
        },
      ],
    });
    assert.deepEqual(read.views[0]?.filters, [{ col: 0, shown: ["y"] }]);
  });
});

const DIRECTIONS: readonly ViewSortDirection[] = ["ascending", "descending"];
const TEXTS = ["", "West", "East", "1,000", "TRUE", "#N/A", 'a"b', "日本"];

function generatedView(random: Random, index: number): FilterView {
  const columns = [...new Set(Array.from({ length: Math.floor(random() * 4) }, () => Math.floor(random() * 30)))];
  const filters = columns.map((col) => ({ col, shown: [...new Set(Array.from({ length: Math.floor(random() * 4) }, () => pick(random, TEXTS)))] }));
  const sort = random() < 0.5 ? null : { col: Math.floor(random() * 30), direction: pick(random, DIRECTIONS) };
  return { name: `View ${index}`, filters, sort };
}

describe("storedView", () => {
  it("round-trips through the workbook's JSON for generated views", () => {
    const seed = 1108;
    const random = seededRandom(seed);
    Array.from({ length: 300 }, (_, index) => generatedView(random, index)).forEach((view) => {
      const read = readSheetViews({ filterViews: JSON.parse(JSON.stringify([storedView(view)])) });
      assert.deepEqual(read.problems, [], `seed ${seed}`);
      assert.deepEqual(read.views[0], view, `seed ${seed}`);
    });
  });
});

describe("readSheetViews on a sheet with merged cells", () => {
  const fields = { filterViews: [{ name: "West", filters: [{ column: "A", values: ["West"] }] }], activeFilterView: "West" };

  it("opens with no view when a block spans rows, which filtering would cut, and names why", () => {
    ["A2:A3", ["B1:C1", "D4:D5"]].forEach((merges) => {
      const read = readSheetViews({ ...fields, merges: [merges].flat() });
      assert.equal(read.active, null, String(merges));
      assert.equal(read.views.length, 1);
      assert.deepEqual(read.problems, [
        'activeFilterView "West": the sheet has cells merged across rows, so its rows cannot be filtered or sorted and it opens with no view',
      ]);
    });
  });

  it("keeps the view when every block lies in one row, or the merges cannot be read", () => {
    [["B1:C1"], [], undefined, "A1:A2", [1, "nonsense"]].forEach((merges) => {
      const read = readSheetViews({ ...fields, merges });
      assert.equal(read.active?.name, "West", JSON.stringify(merges));
    });
  });

  it("names nothing more when no view is active", () => {
    assert.deepEqual(readSheetViews({ filterViews: fields.filterViews, merges: ["A1:A2"] }).problems, []);
  });
});
