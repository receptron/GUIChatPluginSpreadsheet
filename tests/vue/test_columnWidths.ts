import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_COLUMN_WIDTH_PX,
  MAX_COLUMN_WIDTH_PX,
  MIN_COLUMN_WIDTH_PX,
  clampWidth,
  headingColumns,
  storedWidthsChanged,
  widthOf,
  widthsAtDragStart,
  widthsFromStored,
  withColumnWidths,
  withNaturalWidth,
  withResizeHandles,
  withWidth,
  type SheetWidths,
} from "../../src/vue/columnWidths.js";
import { withFilterButtons, NO_FILTER } from "../../src/vue/filterView.js";
import { withSortMark } from "../../src/vue/sortView.js";
import { renderedSheet as render } from "./renderedSheet.js";

const table = render([
  ["h", "k", "m"],
  ["a", 1, 2],
]);
const measured = {
  corner: 36.4,
  columns: new Map([
    [0, 80.2],
    [1, 120.6],
    [2, 64],
  ]),
};
const started = (): SheetWidths => widthsAtDragStart(null, measured);

describe("clampWidth", () => {
  it("keeps a width under a given widest", () => {
    assert.equal(clampWidth(5000, 3000), 3000);
    assert.equal(clampWidth(5000, Number.POSITIVE_INFINITY), 5000);
    assert.equal(clampWidth(1, Number.POSITIVE_INFINITY), MIN_COLUMN_WIDTH_PX);
  });

  it("rounds and keeps a width between the narrowest and widest allowed", () => {
    assert.equal(clampWidth(100.4), 100);
    assert.equal(clampWidth(100.5), 101);
    assert.equal(clampWidth(MIN_COLUMN_WIDTH_PX - 10), MIN_COLUMN_WIDTH_PX);
    assert.equal(clampWidth(-500), MIN_COLUMN_WIDTH_PX);
    assert.equal(clampWidth(MAX_COLUMN_WIDTH_PX + 1), MAX_COLUMN_WIDTH_PX);
  });

  it("answers the default for a width that is not a number", () => {
    [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY].forEach((px) => assert.equal(clampWidth(px), DEFAULT_COLUMN_WIDTH_PX));
  });
});

describe("widthsAtDragStart", () => {
  it("takes the measured widths, rounded, as both the widths and the natural widths", () => {
    const sheet = started();
    assert.deepEqual(
      [...sheet.widths],
      [
        [0, 80],
        [1, 121],
        [2, 64],
      ],
    );
    assert.deepEqual([...sheet.natural], [...sheet.widths]);
    assert.equal(sheet.corner, 36);
  });

  it("keeps a column measured wider than a drag may make it, and reads a non-number as the default", () => {
    const sheet = widthsAtDragStart(null, {
      corner: Number.NaN,
      columns: new Map([
        [0, 2000.4],
        [1, Number.NaN],
        [2, 5],
      ]),
    });
    assert.deepEqual(
      [...sheet.widths],
      [
        [0, 2000],
        [1, DEFAULT_COLUMN_WIDTH_PX],
        [2, MIN_COLUMN_WIDTH_PX],
      ],
    );
    assert.equal(sheet.corner, DEFAULT_COLUMN_WIDTH_PX);
  });

  it("keeps widths already set, ignoring a new measurement", () => {
    const sheet = withWidth(started(), 1, 300);
    assert.equal(widthsAtDragStart(sheet, { corner: 1, columns: new Map([[1, 5]]) }), sheet);
  });
});

describe("widthsFromStored", () => {
  it("gives the stored columns their widths and the others their measured ones, measured widths staying natural", () => {
    const sheet = widthsFromStored(
      measured,
      new Map([
        [1, 200],
        [7, 90],
      ]),
    );
    assert.deepEqual(
      [...sheet.widths],
      [
        [0, 80],
        [1, 200],
        [2, 64],
        [7, 90],
      ],
    );
    assert.deepEqual([...sheet.natural], [...started().natural]);
    assert.equal(sheet.corner, 36);
  });
});

describe("withWidth and widthOf", () => {
  it("sets one column's width, clamped, leaving the others and the given widths alone", () => {
    const sheet = started();
    const wider = withWidth(sheet, 1, 250.7);
    assert.equal(widthOf(wider, 1), 251);
    assert.equal(widthOf(wider, 0), 80);
    assert.equal(widthOf(sheet, 1), 121);
    assert.equal(widthOf(withWidth(sheet, 0, 1), 0), MIN_COLUMN_WIDTH_PX);
  });

  it("lets a column measured wider than the widest stay as wide, but no wider", () => {
    const sheet = widthsAtDragStart(null, { corner: 30, columns: new Map([[0, 2000]]) });
    assert.equal(widthOf(withWidth(sheet, 0, 2005), 0), 2000);
    assert.equal(widthOf(withWidth(sheet, 0, 1990), 0), 1990);
    assert.equal(widthOf(withWidth(sheet, 1, 2000), 1), MAX_COLUMN_WIDTH_PX);
  });

  it("answers the default for a column measured after the widths were taken", () => {
    assert.equal(widthOf(started(), 7), DEFAULT_COLUMN_WIDTH_PX);
    assert.equal(widthOf(withWidth(started(), 7, 90), 7), 90);
  });
});

describe("withNaturalWidth", () => {
  it("gives one column its natural width back and keeps the others' widths", () => {
    const sheet = withWidth(withWidth(started(), 0, 200), 1, 50);
    const back = withNaturalWidth(sheet, 0);
    assert.ok(back);
    assert.equal(widthOf(back, 0), 80);
    assert.equal(widthOf(back, 1), 50);
  });

  it("answers null once every column is at its natural width", () => {
    assert.equal(withNaturalWidth(withWidth(started(), 2, 300), 2), null);
    assert.equal(withNaturalWidth(started(), 0), null);
  });

  it("drops a column that has no natural width, such as one added after the drag began", () => {
    const sheet = withWidth(withWidth(started(), 9, 150), 1, 40);
    const back = withNaturalWidth(sheet, 9);
    assert.ok(back);
    assert.equal(back.widths.has(9), false);
    assert.equal(withNaturalWidth(withWidth(started(), 9, 150), 9), null);
  });
});

describe("headingColumns", () => {
  it("lists the columns whose letters the table shows", () => {
    assert.deepEqual(headingColumns(table), [0, 1, 2]);
    assert.deepEqual(headingColumns("<table></table>"), []);
  });
});

describe("withColumnWidths", () => {
  it("gives each column its width in a column group and lays the table out fixed at their sum", () => {
    const html = withColumnWidths(table, withWidth(started(), 1, 200));
    assert.ok(html.startsWith('<table id="spreadsheet-table" class="ss-fixed" style="width:380px"><colgroup>'));
    const cols = [...html.matchAll(/<col style="width:(\d+)px">/g)].map((match) => Number(match[1]));
    assert.deepEqual(cols, [36, 80, 200, 64]);
    assert.ok(html.endsWith(table.slice('<table id="spreadsheet-table">'.length)));
  });

  it("gives a column it has no width for the default", () => {
    const wide = render([["a", "b", "c", "d"]]);
    const cols = [...withColumnWidths(wide, started()).matchAll(/<col style="width:(\d+)px">/g)].map((match) => Number(match[1]));
    assert.deepEqual(cols, [36, 80, 121, 64, DEFAULT_COLUMN_WIDTH_PX]);
  });

  it("leaves markup without column letters alone", () => {
    assert.equal(withColumnWidths("<table></table>", started()), "<table></table>");
    assert.equal(withColumnWidths("", started()), "");
  });
});

describe("withResizeHandles", () => {
  it("puts a handle at the end of every column letter, after any filter button or sort mark", () => {
    const decorated = withFilterButtons(withSortMark(table, { col: 1, direction: "descending" }), NO_FILTER, (letters) => letters);
    const html = withResizeHandles(decorated);
    const handles = [...html.matchAll(/<span class="ss-col-resize" data-resize-col="(\d+)" aria-hidden="true"><\/span><\/th>/g)].map((match) => match[1]);
    assert.deepEqual(handles, ["0", "1", "2"]);
    assert.match(html, /aria-sort="descending">B<button[^>]*>.*?<\/button><span class="ss-col-resize" data-resize-col="1"/);
    assert.equal(html.match(/ss-col-resize/g)?.length, 3);
  });

  it("leaves the row numbers and the corner alone, and markup without letters", () => {
    const html = withResizeHandles(table);
    assert.ok(html.includes('<th class="ss-corner"></th>'));
    assert.ok(html.includes('id="spreadsheet-table-row-1">1</th>'));
    assert.equal(withResizeHandles("<table></table>"), "<table></table>");
  });
});

describe("storedWidthsChanged", () => {
  const B_WIDE = JSON.stringify([[1, 140]]);
  const NONE = JSON.stringify([]);
  it("takes widths afresh when the sheet shown comes to store others", () => {
    assert.equal(storedWidthsChanged(B_WIDE, NONE, false), true);
    assert.equal(storedWidthsChanged(undefined, B_WIDE, false), true);
  });
  it("takes them afresh on a switch to a sheet that stores other widths than when last shown, as an undo does", () => {
    assert.equal(storedWidthsChanged(B_WIDE, NONE, true), true);
  });
  it("keeps them on a switch to a sheet storing what it did, or never shown before", () => {
    assert.equal(storedWidthsChanged(B_WIDE, B_WIDE, true), false);
    assert.equal(storedWidthsChanged(undefined, NONE, true), false);
  });
});
