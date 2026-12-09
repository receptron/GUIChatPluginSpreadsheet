import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withFilterViewsShifted } from "../../src/core/filterViewShift.js";
import { withAxisChange } from "../../src/core/axisEdit.js";
import { readSheetViews, storedView } from "../../src/core/filterViews.js";
import { rowsHiddenByFilters } from "../../src/core/filterViewRows.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import type { SheetAxisChange } from "../../src/engine/referenceShift.js";
import { pick, seededRandom } from "../engine/seededRandom.ts";

const ORDERS: SpreadsheetSheet = {
  name: "Orders",
  data: [
    ["Region", "Product", "Margin"],
    ["West", "Desk", 0.3],
    ["East", "Lamp", 0.2],
  ],
  filterViews: [
    {
      name: "West",
      filters: [
        { column: "A", values: ["West"] },
        { column: "C", values: ["0.3"] },
      ],
      sort: { column: "C", direction: "descending" },
    },
    { name: "Desks", filters: [{ column: "B", values: ["Desk"] }] },
  ],
  activeFilterView: "West",
  slicers: [{ column: "A", title: "Region" }, { column: "C" }],
};

const columns: (at: number, count: number, kind: SheetAxisChange["kind"]) => SheetAxisChange = (at, count, kind) => ({
  sheet: "Orders",
  axis: "column",
  kind,
  at,
  count,
});

describe("withFilterViewsShifted", () => {
  it("moves each filter, sort and slicer with its column when columns are inserted before it", () => {
    const moved = withFilterViewsShifted(ORDERS, columns(2, 2, "insert"));
    assert.deepEqual(moved.filterViews, [
      {
        name: "West",
        filters: [
          { column: "A", values: ["West"] },
          { column: "E", values: ["0.3"] },
        ],
        sort: { column: "E", direction: "descending" },
      },
      { name: "Desks", filters: [{ column: "D", values: ["Desk"] }] },
    ]);
    assert.deepEqual(moved.slicers, [{ column: "A", title: "Region" }, { column: "E" }]);
    assert.equal(moved.activeFilterView, "West");
  });

  it("drops the filter, sort and slicer of a deleted column, and moves the columns past it back", () => {
    const moved = withFilterViewsShifted(ORDERS, columns(1, 1, "delete"));
    assert.deepEqual(moved.filterViews, [
      { name: "West", filters: [{ column: "B", values: ["0.3"] }], sort: { column: "B", direction: "descending" } },
      { name: "Desks", filters: [{ column: "A", values: ["Desk"] }] },
    ]);
    assert.deepEqual(moved.slicers, [{ column: "B" }]);
    const sortGone = withFilterViewsShifted(ORDERS, columns(3, 1, "delete"));
    assert.deepEqual(sortGone.filterViews, [
      { name: "West", filters: [{ column: "A", values: ["West"] }] },
      { name: "Desks", filters: [{ column: "B", values: ["Desk"] }] },
    ]);
    assert.deepEqual(sortGone.slicers, [{ column: "A", title: "Region" }]);
  });

  it("moves a filter's condition with its column, and drops it with the column", () => {
    const condition = { operator: ">", value: "20", and: { operator: "<", value: "50" } };
    const sheet: SpreadsheetSheet = { ...ORDERS, filterViews: [{ name: "Big", filters: [{ column: "C", condition, values: [""] }] }] };
    assert.deepEqual(withFilterViewsShifted(sheet, columns(1, 1, "insert")).filterViews, [
      { name: "Big", filters: [{ column: "D", condition, values: [""] }] },
    ]);
    assert.deepEqual(withFilterViewsShifted(sheet, columns(3, 1, "delete")).filterViews, [{ name: "Big", filters: [] }]);
    assert.deepEqual(readSheetViews(withFilterViewsShifted(sheet, columns(2, 1, "delete"))).views[0]?.filters, [
      { col: 1, shown: [""], condition: { first: { operator: ">", value: "20" }, second: { join: "and", test: { operator: "<", value: "50" } } } },
    ]);
  });

  it("leaves views alone for a row change, a change on another sheet, and a sheet without views", () => {
    assert.equal(withFilterViewsShifted(ORDERS, { ...columns(1, 1, "delete"), axis: "row" }), ORDERS);
    assert.equal(withFilterViewsShifted(ORDERS, { ...columns(1, 1, "delete"), sheet: "Other" }), ORDERS);
    const plain: SpreadsheetSheet = { name: "Orders", data: [["a"]] };
    assert.deepEqual(withFilterViewsShifted(plain, columns(1, 1, "insert")), plain);
  });

  it("keeps what it cannot read as written, for the reply to name, and drops a column pushed off the grid", () => {
    const odd: SpreadsheetSheet = {
      name: "Orders",
      data: [["a"]],
      filterViews: ["x", { name: "v", filters: [{ column: "7", values: [] }, 5, { column: "XFD", values: ["a"] }], sort: "B" }],
      slicers: "A",
    };
    const moved = withFilterViewsShifted(odd, columns(1, 1, "insert"));
    assert.deepEqual(moved.filterViews, ["x", { name: "v", filters: [{ column: "7", values: [] }, 5], sort: "B" }]);
    assert.equal(moved.slicers, "A");
    assert.deepEqual(withFilterViewsShifted({ ...odd, filterViews: { a: 1 } }, columns(1, 1, "insert")).filterViews, { a: 1 });
  });

  it("is what withAxisChange does to the sheet's views, the cells moving with them", () => {
    const changed = withAxisChange([ORDERS], columns(1, 1, "delete"));
    assert.ok(Array.isArray(changed));
    assert.deepEqual(changed[0]?.filterViews, withFilterViewsShifted(ORDERS, columns(1, 1, "delete")).filterViews);
    assert.deepEqual(changed[0]?.data[0], ["Product", "Margin"]);
  });
});

describe("withAxisChange over generated sheets with views", () => {
  const LETTERS = ["A", "B", "C", "D", "E"];

  function generated(random: () => number): SpreadsheetSheet {
    const width = LETTERS.length;
    const data = [
      LETTERS.map((letter) => `h${letter}`),
      ...Array.from({ length: 6 }, () => Array.from({ length: width }, () => pick(random, ["x", "y", "z"]))),
    ];
    const filters = LETTERS.filter(() => random() < 0.4).map((column) => ({ column, values: ["x", "y", "z"].filter(() => random() < 0.6) }));
    return { name: "Orders", data, filterViews: [{ name: "v", filters }], activeFilterView: "v" };
  }

  const hidden = (sheet: SpreadsheetSheet): number[] => {
    const texts = sheet.data.map((row) => (Array.isArray(row) ? row.map((cell) => (typeof cell === "string" ? cell : "")) : []));
    return [...rowsHiddenByFilters(texts, readSheetViews(sheet).active?.filters ?? [], [])];
  };

  it("hides the same rows after inserting columns, and after deleting columns no filter names; insert then delete gives the views back", () => {
    const random = seededRandom(1099);
    Array.from({ length: 200 }, (_, round) => round).forEach((round) => {
      const sheet = generated(random);
      const at = 1 + Math.floor(random() * 6);
      const count = 1 + Math.floor(random() * 2);
      const inserted = withAxisChange([sheet], columns(at, count, "insert"));
      assert.ok(Array.isArray(inserted) && inserted[0], `round ${round}`);
      assert.deepEqual(hidden(inserted[0]), hidden(sheet), `round ${round}: insert at ${at}`);
      const back = withAxisChange(inserted, columns(at, count, "delete"));
      assert.ok(Array.isArray(back), `round ${round}`);
      assert.deepEqual(back[0]?.filterViews, sheet.filterViews, `round ${round}: round trip`);
      const unfiltered = LETTERS.findIndex((letter) => !readSheetViews(sheet).views[0]?.filters.some((filter) => filter.col === LETTERS.indexOf(letter)));
      if (unfiltered < 0) return;
      const deleted = withAxisChange([sheet], columns(unfiltered + 1, 1, "delete"));
      assert.ok(Array.isArray(deleted) && deleted[0], `round ${round}`);
      assert.deepEqual(hidden(deleted[0]), hidden(sheet), `round ${round}: delete ${LETTERS[unfiltered]}`);
    });
  });

  it("hides, after deleting a filtered column, the rows its other filters hid (generated)", () => {
    const random = seededRandom(1286);
    Array.from({ length: 200 }, (_, round) => round).forEach((round) => {
      const sheet = generated(random);
      const filters = readSheetViews(sheet).views[0]?.filters ?? [];
      const dropped = filters[Math.floor(random() * filters.length)];
      if (dropped === undefined) return;
      const others: SpreadsheetSheet = {
        ...sheet,
        filterViews: [storedView({ name: "v", filters: filters.filter((filter) => filter !== dropped), sort: null })],
      };
      const deleted = withAxisChange([sheet], columns(dropped.col + 1, 1, "delete"));
      assert.ok(Array.isArray(deleted) && deleted[0], `round ${round}`);
      assert.deepEqual(hidden(deleted[0]), hidden(others), `round ${round}: delete filtered ${LETTERS[dropped.col]}`);
    });
  });
});
