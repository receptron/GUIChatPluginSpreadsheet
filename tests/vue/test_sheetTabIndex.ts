// Which tab stays active when the tab bar moves or deletes a sheet, checked against moving the names
// themselves; and the keys tabs are rendered by.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { activeAfterDelete, activeAfterMove, tabKeys } from "../../src/vue/sheetTabIndex.ts";
import { withSheetMoved } from "../../src/core/sheetEdit.ts";

const SHEETS = ["A", "B", "C", "D", "E"].map((name) => ({ name, data: [] }));
const positions = SHEETS.map((_, index) => index);

describe("activeAfterMove", () => {
  it("keeps the active tab on its sheet for every move", () => {
    positions.forEach((active) =>
      positions.forEach((from) =>
        positions.forEach((to) => {
          const moved = withSheetMoved(SHEETS, from, to);
          assert.equal(moved[activeAfterMove(active, from, to)]?.name, SHEETS[active]?.name, `${active} ${from}→${to}`);
        }),
      ),
    );
  });
});

describe("activeAfterDelete", () => {
  it("keeps the active sheet, or takes the one now in the deleted one's place", () => {
    positions.forEach((active) =>
      positions.forEach((deleted) => {
        const remaining = SHEETS.filter((_, index) => index !== deleted);
        const next = activeAfterDelete(active, deleted, remaining.length);
        const expected = active === deleted ? (remaining[deleted] ?? remaining.at(-1))?.name : SHEETS[active]?.name;
        assert.equal(remaining[next]?.name, expected, `${active} without ${deleted}`);
      }),
    );
  });
});

describe("tabKeys", () => {
  it("keys each tab by its name, a repeated name by its occurrence", () => {
    assert.deepEqual(tabKeys(["A", "B"]), ["A", "B"]);
    const keys = tabKeys(["A", "A", "B", "A"]);
    assert.equal(new Set(keys).size, keys.length);
    assert.equal(keys[0], "A");
  });
});
