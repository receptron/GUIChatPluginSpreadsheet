// An edit's changes read sheet by sheet, and the side of a change to write: what the cell and layout undo steps share.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { changesBySheet, otherSide } from "../../src/vue/sheetChanges.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";

const sheetsNamed = (...names: string[]): SpreadsheetSheet[] => names.map((name) => ({ name, data: [] }));
const named = (before: SpreadsheetSheet, after: SpreadsheetSheet, sheet: number): string[] => [`${sheet}:${before.name}>${after.name}`];

describe("changesBySheet", () => {
  it("joins each sheet's changes in sheet order, telling each its index", () => {
    assert.deepEqual(changesBySheet(sheetsNamed("A", "B"), sheetsNamed("a", "b"), named), ["0:A>a", "1:B>b"]);
    assert.deepEqual(
      changesBySheet(sheetsNamed("A", "B"), sheetsNamed("a", "b"), (_before, _after, sheet) => (sheet === 0 ? [1, 2] : [3])),
      [1, 2, 3],
    );
  });

  it("is empty for no sheets, or sheets without changes", () => {
    assert.deepEqual(changesBySheet([], [], named), []);
    assert.deepEqual(
      changesBySheet(sheetsNamed("A"), sheetsNamed("A"), () => []),
      [],
    );
  });

  it("is null when the sheets differ in number, either way", () => {
    assert.equal(changesBySheet(sheetsNamed("A"), sheetsNamed("A", "B"), named), null);
    assert.equal(changesBySheet(sheetsNamed("A", "B"), sheetsNamed("A"), named), null);
  });

  it("is null when any sheet's changes are null", () => {
    assert.equal(
      changesBySheet(sheetsNamed("A", "B"), sheetsNamed("A", "B"), (_before, _after, sheet) => (sheet === 1 ? null : ["x"])),
      null,
    );
  });

  it("is null when a sheet of the edited workbook is missing from a sparse list", () => {
    const sparse: SpreadsheetSheet[] = sheetsNamed("A", "B");
    sparse.length = 2;
    delete sparse[1];
    assert.equal(changesBySheet(sheetsNamed("A", "B"), sparse, named), null);
  });
});

describe("otherSide", () => {
  it("is the side a change is written from", () => {
    assert.equal(otherSide("before"), "after");
    assert.equal(otherSide("after"), "before");
  });
});
