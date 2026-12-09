// Which sheets a tab bar edit starts from (#1278): the ones last sent, unless a save still in flight changed
// which sheets the tabs name, when a tab's place would name another sheet.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { tabEditBase } from "../../src/vue/tabEditBase.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";

const sheet = (name: string, a1: string | number = 1): SpreadsheetSheet => ({ name, data: [[{ v: a1 }]] });

describe("tabEditBase", () => {
  it("starts from the sheets last sent, keeping a cell edit still saving", () => {
    const shown = [sheet("A"), sheet("B")];
    const latest = [sheet("A", "edited"), sheet("B")];
    assert.deepEqual(tabEditBase(latest, shown), latest);
  });
  it("gives a copy, so the edit never changes the list it was given", () => {
    const latest = [sheet("A")];
    const base = tabEditBase(latest, [sheet("A")]);
    assert.notEqual(base, latest);
    base?.push(sheet("B"));
    assert.equal(latest.length, 1);
  });
  it("waits while a save in flight reordered, renamed, added or removed a sheet", () => {
    const shown = [sheet("A"), sheet("B")];
    assert.equal(tabEditBase([sheet("B"), sheet("A")], shown), null);
    assert.equal(tabEditBase([sheet("A"), sheet("C")], shown), null);
    assert.equal(tabEditBase([sheet("A"), sheet("B"), sheet("C")], shown), null);
    assert.equal(tabEditBase([sheet("A")], shown), null);
  });
  it("tells names apart by case, as a rename in case only is a change", () => {
    assert.equal(tabEditBase([sheet("data")], [sheet("Data")]), null);
  });
  it("takes an empty workbook as it is", () => {
    assert.deepEqual(tabEditBase([], []), []);
  });
});
