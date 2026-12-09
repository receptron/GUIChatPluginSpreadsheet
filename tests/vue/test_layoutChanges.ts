import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { layoutChanges, withLayoutChanges } from "../../src/vue/layoutChanges.ts";
import { editBetween, isLayoutEdit } from "../../src/vue/editHistory.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";
import { seededRandom, type Random } from "../engine/seededRandom.ts";

const sheet = (extra: Partial<SpreadsheetSheet> = {}): SpreadsheetSheet => ({ name: "S", data: [[1, 2]], ...extra });
const B_WIDE = [{ column: "B", width: 140 }];

describe("layoutChanges", () => {
  it("names each layout field an edit changed, with its sides", () => {
    assert.deepEqual(layoutChanges([sheet()], [sheet({ columns: B_WIDE })]), [{ sheet: 0, field: "columns", before: undefined, after: B_WIDE }]);
    assert.deepEqual(layoutChanges([sheet(), sheet({ freeze: { rows: 1 } })], [sheet({ rows: [{ row: 2, hidden: true }] }), sheet()]), [
      { sheet: 0, field: "rows", before: undefined, after: [{ row: 2, hidden: true }] },
      { sheet: 1, field: "freeze", before: { rows: 1 }, after: undefined },
    ]);
    assert.deepEqual(layoutChanges([sheet({ columns: B_WIDE })], [sheet({ columns: B_WIDE })]), []);
    assert.deepEqual(layoutChanges([sheet()], [sheet({ columns: null })]), [{ sheet: 0, field: "columns", before: undefined, after: null }]);
  });

  it("refuses an edit that changed anything else", () => {
    assert.equal(layoutChanges([sheet()], [sheet({ columns: B_WIDE, data: [[1, 3]] })]), null);
    assert.equal(layoutChanges([sheet()], [sheet({ name: "T", columns: B_WIDE })]), null);
    assert.equal(layoutChanges([sheet()], [sheet(), sheet()]), null);
    assert.equal(layoutChanges([sheet()], [sheet({ merges: ["A1:B1"] })]), null);
  });
});

describe("withLayoutChanges", () => {
  const changes = layoutChanges([sheet()], [sheet({ columns: B_WIDE })]) ?? [];

  it("writes either side back, leaving a field the sheet did not have out of the saved JSON", () => {
    const undone = withLayoutChanges([sheet({ columns: B_WIDE })], changes, "before");
    assert.equal(JSON.stringify(undone), JSON.stringify([sheet()]));
    assert.deepEqual(withLayoutChanges([sheet()], changes, "after"), [sheet({ columns: B_WIDE })]);
  });

  it("refuses when the field no longer holds the other side, or the sheet is protected now", () => {
    assert.equal(withLayoutChanges([sheet({ columns: [{ column: "B", width: 90 }] })], changes, "before"), null);
    assert.equal(withLayoutChanges([sheet({ columns: B_WIDE, protection: { allow: [] } })], changes, "before"), null);
    assert.equal(withLayoutChanges([], changes, "before"), null);
  });

  it("round-trips any layout-only edit (generated)", () => {
    const SEED = 11960;
    const random = seededRandom(SEED);
    const values: unknown[] = [undefined, null, B_WIDE, [{ column: "A:C", hidden: true }], [{ row: 3, height: 40 }], { rows: 1, columns: 2 }, "junk"];
    const pick = (draw: Random): unknown => values[Math.floor(draw() * values.length)];
    const layoutOf = (draw: Random): Partial<SpreadsheetSheet> => ({ columns: pick(draw), rows: pick(draw), freeze: pick(draw) });
    Array.from({ length: 500 }, (_, caseIndex) => {
      const count = 1 + Math.floor(random() * 3);
      const before = Array.from({ length: count }, (__, index) => sheet({ name: `S${index}`, ...layoutOf(random) }));
      const after = before.map((each) => ({ ...each, ...layoutOf(random) }));
      const label = `seed ${SEED} case ${caseIndex}`;
      const found = layoutChanges(before, after);
      assert.ok(found !== null, label);
      assert.equal(JSON.stringify(withLayoutChanges(after, found, "before")), JSON.stringify(before), label);
      assert.equal(JSON.stringify(withLayoutChanges(before, found, "after")), JSON.stringify(after), label);
    });
  });
});

describe("editBetween", () => {
  it("records cells as before, and a layout-only edit as a layout edit", () => {
    const cells = editBetween([sheet()], [sheet({ data: [[1, 3]] })]);
    assert.ok(cells !== null && !isLayoutEdit(cells) && cells.length === 1);
    const layout = editBetween([sheet()], [sheet({ columns: B_WIDE })]);
    assert.ok(layout !== null && isLayoutEdit(layout) && layout.layout.length === 1);
    assert.equal(editBetween([sheet()], [sheet({ data: [[9]], columns: B_WIDE })]), null);
  });
});
