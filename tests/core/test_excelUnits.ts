import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { columnWidthPx, excelColumnWidth, excelRowPoints, rowHeightPx } from "../../src/core/excelUnits.js";
import { TALLEST_ROW_PX, WIDEST_COLUMN_PX } from "../../src/core/sheetLayout.js";

const DIGIT_WIDTH_PX = 7;
const WIDTH_STEPS = 256;
const PX_PER_POINT = 4 / 3;
// Excel's widest column, in characters, and tallest row, in points.
const WIDEST_CHARACTERS = 255;
const TALLEST_POINTS = 409;
const POINT_STEPS = 100;

const pixels = (largest: number): number[] => Array.from({ length: largest }, (_, index) => index + 1);

describe("column widths: pixels and Excel's characters", () => {
  it("reads a stored width as the pixels Excel shows for it (Calibri 11)", () => {
    // Excel's Column Width box shows 8.43 (64 pixels), 10 (75 pixels) and 20 (145 pixels); the file stores each with
    // the 5 pixels of padding added, in 1/256 of a character.
    assert.equal(columnWidthPx(9.140625), 64);
    assert.equal(columnWidthPx(10.7109375), 75);
    assert.equal(columnWidthPx(20.7109375), 145);
    assert.equal(columnWidthPx(0), 0);
    assert.equal(columnWidthPx(WIDEST_CHARACTERS), WIDEST_CHARACTERS * DIGIT_WIDTH_PX);
  });

  it("reads back every width in pixels it writes", () => {
    pixels(WIDEST_COLUMN_PX).forEach((px) => assert.equal(columnWidthPx(excelColumnWidth(px)), px, `${px} px`));
  });

  it("writes back every stored width within one pixel's width of it", () => {
    Array.from({ length: WIDEST_CHARACTERS * WIDTH_STEPS + 1 }, (_, step) => step / WIDTH_STEPS).forEach((width) => {
      const back = excelColumnWidth(columnWidthPx(width));
      assert.ok(Math.abs(back - width) <= 1 / DIGIT_WIDTH_PX, `${width} characters came back as ${back}`);
    });
  });
});

describe("row heights: pixels and points", () => {
  it("reads points as whole pixels at 96 pixels an inch", () => {
    assert.equal(rowHeightPx(15), 20);
    assert.equal(rowHeightPx(12.75), 17);
    assert.equal(rowHeightPx(14.4), 19);
    assert.equal(rowHeightPx(TALLEST_POINTS), TALLEST_ROW_PX);
    assert.equal(rowHeightPx(0), 0);
  });

  it("reads back every height in pixels it writes", () => {
    pixels(TALLEST_ROW_PX).forEach((px) => assert.equal(rowHeightPx(excelRowPoints(px)), px, `${px} px`));
  });

  it("writes back every stored height within half a pixel of it", () => {
    Array.from({ length: TALLEST_POINTS * POINT_STEPS + 1 }, (_, step) => step / POINT_STEPS).forEach((points) => {
      const back = excelRowPoints(rowHeightPx(points));
      assert.ok(Math.abs(back - points) <= 1 / PX_PER_POINT / 2 + Number.EPSILON * POINT_STEPS, `${points} points came back as ${back}`);
    });
  });
});
