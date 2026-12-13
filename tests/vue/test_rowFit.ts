import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CELL_LINE_PX, CELL_PADDING_PX, rowAttributes, rowFit, rowRoomPx } from "../../src/vue/rowFit.js";
import { TALLEST_ROW_PX } from "../../src/core/sheetLayout.js";
import { seededRandom } from "../core/seededRandom.js";

const BORDER_PX = 1;
const NATURAL_PX = CELL_LINE_PX + 2 * CELL_PADDING_PX + BORDER_PX;

describe("rowFit", () => {
  it("leaves a row as drawn when its height holds the cells' padding and line", () => {
    assert.equal(rowFit(NATURAL_PX), null);
    assert.equal(rowFit(40), null);
    assert.equal(rowFit(TALLEST_ROW_PX), null);
  });

  it("gives up the padding first, then the line, for a shorter row", () => {
    assert.deepEqual(rowFit(NATURAL_PX - 1), { paddingPx: 5, linePx: 20 });
    assert.deepEqual(rowFit(25), { paddingPx: 2, linePx: 20 });
    assert.deepEqual(rowFit(21), { paddingPx: 0, linePx: 20 });
    assert.deepEqual(rowFit(15), { paddingPx: 0, linePx: 14 });
    assert.deepEqual(rowFit(1), { paddingPx: 0, linePx: 0 });
  });

  it("never draws a line or padding below nothing, for a height at or under the border", () => {
    assert.deepEqual(rowFit(0.5), { paddingPx: 0, linePx: 0 });
    assert.deepEqual(rowFit(0), { paddingPx: 0, linePx: 0 });
  });
});

describe("rowAttributes", () => {
  it("writes the height and the line room for a row the cells fit", () => {
    assert.equal(rowAttributes(40), 'class="ss-set-row" style="height:40px;--ss-row-room:27px;--ss-row-inner:28px"');
  });

  it("marks a short row and hands its fit to the cells", () => {
    assert.equal(
      rowAttributes(15),
      'class="ss-set-row ss-short-row" style="height:15px;--ss-row-pad:0px;--ss-row-line:14px;--ss-row-room:14px;--ss-row-inner:15px"',
    );
  });
});

describe("rowRoomPx", () => {
  it("leaves a row its height less the padding and border, and a short row the line it fits", () => {
    const natural = CELL_LINE_PX + 2 * CELL_PADDING_PX + 1;
    assert.equal(rowRoomPx(natural), CELL_LINE_PX);
    assert.equal(rowRoomPx(natural + 100), CELL_LINE_PX + 100);
    assert.equal(rowRoomPx(natural - 1), rowFit(natural - 1)?.linePx);
    assert.equal(rowRoomPx(0), 0);
  });

  it("never leaves less room than a short row's line, nor below nothing, over every height", () => {
    Array.from({ length: 600 }, (_, height) => height).forEach((height) => {
      const room = rowRoomPx(height);
      assert.ok(room >= 0, String(height));
      assert.ok(room <= Math.max(0, height - 1), String(height));
    });
  });
});

describe("generated: a short row's cells add up to its height", () => {
  it("fits padding, line and border into each height under the natural one, and nothing over it", () => {
    const seed = 1196;
    const random = seededRandom(seed);
    Array.from({ length: 500 }).forEach(() => {
      const px = 1 + Math.floor(random() * TALLEST_ROW_PX);
      const fit = rowFit(px);
      if (px >= NATURAL_PX) return assert.equal(fit, null, `seed ${seed}: ${px}px`);
      assert.ok(fit !== null, `seed ${seed}: ${px}px`);
      assert.ok(fit.paddingPx >= 0 && fit.paddingPx < CELL_PADDING_PX && fit.linePx >= 0 && fit.linePx <= CELL_LINE_PX, `seed ${seed}: ${px}px`);
      assert.equal(2 * fit.paddingPx + fit.linePx + BORDER_PX <= px, true, `seed ${seed}: ${px}px`);
      assert.equal(px - (2 * fit.paddingPx + fit.linePx + BORDER_PX) <= 1, true, `seed ${seed}: ${px}px leaves no more than a pixel`);
    });
  });
});
