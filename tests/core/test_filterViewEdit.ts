import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withViewDeleted, withViewSaved } from "../../src/core/filterViewEdit.js";
import { readSheetViews, type FilterView } from "../../src/core/filterViews.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const west: FilterView = { name: "West", filters: [{ col: 1, shown: ["West"] }], sort: { col: 2, direction: "descending" } };
const sheet = (fields: Partial<SpreadsheetSheet> = {}): SpreadsheetSheet => ({ name: "S", data: [[{ v: "h" }]], ...fields });

describe("withViewSaved", () => {
  it("adds a view to a sheet without views, leaving the other sheets and the input alone", () => {
    const sheets = [sheet(), sheet({ name: "T" })];
    const saved = withViewSaved(sheets, 0, west);
    assert.deepEqual(saved[0]?.filterViews, [{ name: "West", filters: [{ column: "B", values: ["West"] }], sort: { column: "C", direction: "descending" } }]);
    assert.equal(saved[1], sheets[1]);
    assert.equal(sheets[0]?.filterViews, undefined);
  });

  it("replaces a view of the same name in any case, keeping entries it cannot read and the active view", () => {
    const sheets = [sheet({ filterViews: ["junk", { name: "west", filters: [] }, { name: "Other" }], activeFilterView: "west" })];
    const saved = withViewSaved(sheets, 0, west);
    const written = saved[0]?.filterViews;
    assert.ok(Array.isArray(written));
    assert.equal(written[0], "junk");
    assert.deepEqual(written[2], { name: "Other" });
    const read = readSheetViews(saved[0] ?? {});
    assert.deepEqual(read.active, west);
  });

  it("changes nothing for a sheet that is not there", () => {
    const sheets = [sheet()];
    assert.deepEqual(withViewSaved(sheets, 3, west), sheets);
  });
});

describe("withViewDeleted", () => {
  it("removes the view, and the active view when it was that one", () => {
    const sheets = withViewSaved([sheet({ activeFilterView: "WEST" })], 0, west);
    const deleted = withViewDeleted(sheets, 0, "west");
    assert.deepEqual(deleted[0]?.filterViews, []);
    assert.equal("activeFilterView" in (deleted[0] ?? {}), false);
  });

  it("keeps the active view when another one is deleted", () => {
    const sheets = withViewSaved(withViewSaved([sheet({ activeFilterView: "West" })], 0, west), 0, { ...west, name: "East" });
    const deleted = withViewDeleted(sheets, 0, "East");
    assert.equal(deleted[0]?.activeFilterView, "West");
    assert.deepEqual(
      readSheetViews(deleted[0] ?? {}).views.map((view) => view.name),
      ["West"],
    );
    assert.deepEqual(withViewDeleted(sheets, 5, "West"), sheets);
  });
});
