import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { frozenCount, pinnedLayer, stickyOffsets, unpinCells, PINNED_COLUMN_CLASS, PINNED_ROW_CLASS } from "../../src/vue/frozenPanes.js";

describe("frozenCount", () => {
  it("counts the drawn indexes that are frozen, the hidden ones left out", () => {
    assert.equal(frozenCount([0, 1, 2, 3], 2), 2);
    assert.equal(frozenCount([0, 2, 3], 2), 1);
    assert.equal(frozenCount([0, 1], 5), 2);
    assert.equal(frozenCount([3, 0, 1], 2), 2);
    assert.equal(frozenCount([], 2), 0);
    assert.equal(frozenCount([0, 1], 0), 0);
  });

  it("keeps as many places in view when a sort draws the rows in another order", () => {
    assert.equal(frozenCount([0, 4, 2, 3, 1], 2), 2);
    assert.equal(frozenCount([0, 4, 2, 3], 2), 1);
  });
});

describe("stickyOffsets", () => {
  it("sticks each after the start and the sizes before it", () => {
    assert.deepEqual(stickyOffsets([30, 20, 25.5], 24), [24, 54, 74]);
    assert.deepEqual(stickyOffsets([], 24), []);
  });
});

describe("pinnedLayer", () => {
  it("draws a cell pinned both ways over one pinned to the top, over one pinned to the left", () => {
    assert.deepEqual([pinnedLayer(true, true), pinnedLayer(true, false), pinnedLayer(false, true), pinnedLayer(false, false)], [3, 2, 1, 0]);
  });
});

const fakeCell = (properties: Record<string, string>, classes: string[]) => {
  const style = new Map(Object.entries(properties));
  const classSet = new Set(classes);
  return {
    style: {
      removeProperty: (property: string): string => {
        style.delete(property);
        return "";
      },
    },
    classList: { remove: (...tokens: string[]): void => tokens.forEach((token) => classSet.delete(token)) },
    left: (): { style: string[]; classes: string[] } => ({ style: [...style.keys()], classes: [...classSet] }),
  };
};

describe("unpinCells", () => {
  it("takes away the sticky offsets, the layer and the pin classes, and leaves the cell's own style and classes", () => {
    const cell = fakeCell({ position: "sticky", top: "24px", left: "36px", "z-index": "3", "background-color": "#fff" }, [
      PINNED_ROW_CLASS,
      PINNED_COLUMN_CLASS,
      "ss-num",
    ]);
    unpinCells([cell]);
    assert.deepEqual(cell.left(), { style: ["background-color"], classes: ["ss-num"] });
  });

  it("lets go of nothing when no cell is pinned", () => {
    assert.doesNotThrow(() => unpinCells([]));
  });
});
