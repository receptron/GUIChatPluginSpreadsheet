import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEEPEST_INDENT,
  LARGEST_FONT_SIZE,
  LARGEST_ROTATION,
  MAX_FONT_NAME,
  readFontName,
  readFontSize,
  readIndent,
  readRotation,
  readUnderline,
  SMALLEST_FONT_SIZE,
  STACKED_TEXT,
} from "../../src/core/styleTextParts.js";

const NOT_VALUES: readonly unknown[] = [undefined, null, true, [], {}, Number.NaN, Number.POSITIVE_INFINITY];

describe("readFontName", () => {
  it("reads a face's name trimmed, in any script, up to Excel's length", () => {
    assert.equal(readFontName(" Times New Roman "), "Times New Roman");
    assert.equal(readFontName("MS Pゴシック"), "MS Pゴシック");
    assert.equal(readFontName("Source_Sans-3.1"), "Source_Sans-3.1");
    assert.equal(readFontName("Test_x41_"), "Test_x41_");
    assert.equal(readFontName("A_x00G1_"), "A_x00G1_");
    assert.equal(readFontName("x".repeat(MAX_FONT_NAME)), "x".repeat(MAX_FONT_NAME));
  });

  it("refuses an empty or over-long name, one with CSS or XML syntax in it, and anything but text", () => {
    ["", "   ", "x".repeat(MAX_FONT_NAME + 1), "Test_x0041_", "_x005f_", "Arial;color:red", "A'B", 'A"B', "A<B", "A&B", "A\\B", "A\nB", "A(B)"].forEach((raw) =>
      assert.equal(readFontName(raw), null, JSON.stringify(raw)),
    );
    [...NOT_VALUES, 12].forEach((raw) => assert.equal(readFontName(raw), null, String(raw)));
  });
});

describe("readFontSize", () => {
  it("reads points within Excel's range, ends included, fractions too", () => {
    [SMALLEST_FONT_SIZE, 10.5, 11, LARGEST_FONT_SIZE].forEach((size) => assert.equal(readFontSize(size), size));
  });

  it("refuses a size outside the range, and anything but a number", () => {
    [0, SMALLEST_FONT_SIZE - 0.5, LARGEST_FONT_SIZE + 0.5, -12, "12", ...NOT_VALUES].forEach((raw) => assert.equal(readFontSize(raw), null, String(raw)));
  });
});

describe("readUnderline", () => {
  it("reads single, double and none (a run taking its cell's underline off) only, as written", () => {
    assert.equal(readUnderline("single"), "single");
    assert.equal(readUnderline("double"), "double");
    assert.equal(readUnderline("none"), "none");
    ["Single", "None", "singleAccounting", "", true, ...NOT_VALUES].forEach((raw) => assert.equal(readUnderline(raw), null, String(raw)));
  });
});

describe("readIndent", () => {
  it("reads whole levels from none to Excel's deepest", () => {
    [0, 1, DEEPEST_INDENT].forEach((indent) => assert.equal(readIndent(indent), indent));
  });

  it("refuses a fraction, a negative, one past the deepest, and anything but a number", () => {
    [1.5, -1, DEEPEST_INDENT + 1, "2", ...NOT_VALUES].forEach((raw) => assert.equal(readIndent(raw), null, String(raw)));
  });
});

describe("readRotation", () => {
  it("reads whole degrees up to half a turn, and stacked text", () => {
    [0, 1, 45, 90, 91, LARGEST_ROTATION, STACKED_TEXT].forEach((rotate) => assert.equal(readRotation(rotate), rotate));
  });

  it("refuses the values between half a turn and stacked text, negatives, fractions and anything but a number", () => {
    [LARGEST_ROTATION + 1, STACKED_TEXT - 1, STACKED_TEXT + 1, -45, 45.5, "90", ...NOT_VALUES].forEach((raw) =>
      assert.equal(readRotation(raw), null, String(raw)),
    );
  });
});
