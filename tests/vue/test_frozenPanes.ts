import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { frozenCount, pinnedLayer, pinnedLeft, stickyOffsets, unpinCells, PINNED_COLUMN_CLASS, PINNED_ROW_CLASS } from "../../src/vue/frozenPanes.js";
import { seededRandom } from "../engine/seededRandom.js";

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

describe("pinnedLeft", () => {
  // Columns B and C frozen while A is hidden: B sticks at the corner's 40px, C after B's 100px.
  const lefts = new Map([
    [1, 40],
    [2, 140],
  ]);

  it("gives a frozen column's cell that column's offset", () => {
    assert.deepEqual([pinnedLeft(lefts, 1), pinnedLeft(lefts, 2)], [40, 140]);
  });

  it("gives a merged cell stored at a hidden column the offset of the first frozen column after it, where it is drawn", () => {
    assert.equal(pinnedLeft(lefts, 0), 40);
  });

  it("pins no cell past the frozen columns, and none when no column is frozen", () => {
    assert.deepEqual([pinnedLeft(lefts, 3), pinnedLeft(lefts, 99), pinnedLeft(new Map(), 0)], [undefined, undefined, undefined]);
  });

  it("agrees with the first drawn column at or after the cell's own, pinned when that one is frozen", () => {
    const SEED = 1182;
    const CASES = 500;
    const WIDEST = 12;
    const random = seededRandom(SEED);
    Array.from({ length: CASES }, (_, index) => {
      const drawn = Array.from({ length: WIDEST }, (__, col) => col).filter(() => random() < 0.7);
      const frozen = drawn.slice(0, Math.floor(random() * (drawn.length + 1)));
      const offsets = new Map(frozen.map((col, at): [number, number] => [col, at * 100]));
      Array.from({ length: WIDEST }, (__, col) => {
        const drawnAt = drawn.find((each) => each >= col);
        const expected = drawnAt === undefined ? undefined : offsets.get(drawnAt);
        assert.equal(pinnedLeft(offsets, col), expected, `seed ${SEED} case ${index} column ${col}`);
      });
    });
  });
});
