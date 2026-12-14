import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BORDER_WIDTH_PX,
  borderEdgeDeclarations,
  cellBorderYPx,
  cellRoomPx,
  keptEdgeDeclarations,
  ROW_BOUND_CLASS,
  withBoundedCells,
} from "../../src/vue/rowBound.js";
import { CELL_BORDER_PX, CELL_PADDING_PX, rowFit, rowRoomPx } from "../../src/vue/rowFit.js";
import type { CellStyle } from "../../src/core/cellStyle.js";

type VerticalAlignment = NonNullable<CellStyle["valign"]>;
import { BORDER_LINES, type BorderLine, type CellBorder } from "../../src/core/cellStyle.js";
import { TALLEST_ROW_PX } from "../../src/core/sheetLayout.js";
import { seededRandom, type Random } from "../core/seededRandom.js";
import { renderedSheet } from "./renderedSheet.js";

const bounded = (content: string): string => `<div class="${ROW_BOUND_CLASS}">${content}</div>`;

describe("cellBorderYPx", () => {
  it("is the grid's bottom line for a cell without top or bottom lines of its own", () => {
    assert.equal(cellBorderYPx(), CELL_BORDER_PX);
    assert.equal(cellBorderYPx({}), CELL_BORDER_PX);
    assert.equal(cellBorderYPx({ left: "thick", right: "double" }), CELL_BORDER_PX);
  });

  it("adds a top line to the grid's bottom one, and a bottom line takes the grid's place", () => {
    assert.equal(cellBorderYPx({ top: "thin" }), 1 + CELL_BORDER_PX);
    assert.equal(cellBorderYPx({ top: "thick" }), 3 + CELL_BORDER_PX);
    assert.equal(cellBorderYPx({ bottom: "medium" }), 2);
    assert.equal(cellBorderYPx({ top: "thick", bottom: "double" }), 6);
  });

  it("reads every line at the width it is drawn", () => {
    BORDER_LINES.forEach((top) =>
      BORDER_LINES.forEach((bottom) => assert.equal(cellBorderYPx({ top, bottom }), BORDER_WIDTH_PX[top] + BORDER_WIDTH_PX[bottom])),
    );
  });

  it("counts no grid line in the last row, which draws none", () => {
    assert.equal(cellBorderYPx({}, 0), 0);
    assert.equal(cellBorderYPx({ top: "thick" }, 0), 3);
    assert.equal(cellBorderYPx({ bottom: "double" }, 0), 3);
  });
});

describe("borderEdgeDeclarations", () => {
  it("says what each of the cell's own top and bottom lines takes, and nothing for the sides or no line", () => {
    assert.deepEqual(borderEdgeDeclarations({ top: "thick", bottom: "thin" }), ["--ss-cell-border-top:3px", "--ss-cell-border-bottom:1px"]);
    assert.deepEqual(borderEdgeDeclarations({ bottom: "medium" }), ["--ss-cell-border-bottom:2px"]);
    assert.deepEqual(borderEdgeDeclarations({ left: "thick", right: "double" }), []);
    assert.deepEqual(borderEdgeDeclarations(), []);
  });
});

describe("keptEdgeDeclarations", () => {
  it("keeps the last lines of bottom-aligned text, the middle of middle-aligned and the first of top-aligned", () => {
    assert.deepEqual(keptEdgeDeclarations("bottom"), ["--ss-cell-cut:end"]);
    assert.deepEqual(keptEdgeDeclarations("middle"), ["--ss-cell-cut:center"]);
    assert.deepEqual(keptEdgeDeclarations("top"), ["--ss-cell-cut:start"]);
  });

  it("says nothing for a cell without an alignment of its own", () => {
    assert.deepEqual(keptEdgeDeclarations(undefined), []);
    assert.deepEqual(keptEdgeDeclarations(undefined, 255), []);
    assert.deepEqual(keptEdgeDeclarations(undefined, 90), []);
  });

  it("keeps vertical text's end along its lines: the same ends for text running down, the other ends for text running up", () => {
    const valigns: readonly VerticalAlignment[] = ["top", "middle", "bottom"];
    const along = (rotate: number) => valigns.map((valign) => keptEdgeDeclarations(valign, rotate));
    const down = [["--ss-cell-cut-along:start"], ["--ss-cell-cut-along:center"], ["--ss-cell-cut-along:end"]];
    assert.deepEqual(along(255), down);
    assert.deepEqual(along(180), down);
    assert.deepEqual(along(90), [["--ss-cell-cut-along:end"], ["--ss-cell-cut-along:center"], ["--ss-cell-cut-along:start"]]);
  });

  it("cuts text no writing mode draws across its lines, whatever its angle", () => {
    [0, 45, 89, 91, 135, 179, 254, 256, -1, Number.NaN].forEach((rotate) =>
      assert.deepEqual(keptEdgeDeclarations("bottom", rotate), ["--ss-cell-cut:end"], `rotate ${rotate}`),
    );
  });
});

describe("cellRoomPx", () => {
  it("is the row's line room for a cell drawn with the grid line alone in a row tall enough for its padding", () => {
    [33, 40, TALLEST_ROW_PX].forEach((height) => assert.equal(cellRoomPx(height, CELL_BORDER_PX), rowRoomPx(height)));
  });

  it("is all a short row leaves inside its padding, which can be more than the line room caps at", () => {
    [0, 1, 15, 21, 22, 32].forEach((height) => assert.ok(cellRoomPx(height, CELL_BORDER_PX) >= rowRoomPx(height), `${height}px`));
    assert.equal(cellRoomPx(22.5, 0), 22.5);
    assert.equal(cellRoomPx(32, CELL_BORDER_PX), 21);
  });

  it("gives up to the cell's own top and bottom lines what they take", () => {
    assert.equal(cellRoomPx(40, 6), rowRoomPx(40) - 5);
    assert.equal(cellRoomPx(18, 6), 12);
  });

  it("never leaves less than nothing, when the lines take more than the row", () => {
    assert.equal(cellRoomPx(4, 6), 0);
    assert.equal(cellRoomPx(0, 6), 0);
    assert.equal(cellRoomPx(0, 0), 0);
  });
});

const randomHeight = (random: Random): number => (random() < 0.5 ? Math.floor(random() * TALLEST_ROW_PX) : random() * TALLEST_ROW_PX);
const ROUNDING_PX = 1e-9;

const randomLine = (random: Random): BorderLine | undefined => (random() < 0.4 ? undefined : BORDER_LINES[Math.floor(random() * BORDER_LINES.length)]);

describe("generated: a bounded cell adds up to its row's height", () => {
  it("fills the height exactly with the cell's lines, padding and content whenever there is room, in any row and the last, at any height", () => {
    const seed = 1785;
    const random = seededRandom(seed);
    Array.from({ length: 2000 }).forEach(() => {
      const height = randomHeight(random);
      const border: CellBorder = { top: randomLine(random), bottom: randomLine(random) };
      const gridBottomPx = random() < 0.5 ? CELL_BORDER_PX : 0;
      const lines = cellBorderYPx(border, gridBottomPx);
      const paddingPx = rowFit(height)?.paddingPx ?? CELL_PADDING_PX;
      const room = cellRoomPx(height, lines);
      const message = `seed ${seed}: ${height}px ${JSON.stringify(border)} grid ${gridBottomPx}px`;
      assert.ok(room >= 0, message);
      const drawnPx = lines + 2 * paddingPx + room;
      if (lines <= height) assert.ok(drawnPx <= height + ROUNDING_PX, message);
      if (room > 0) assert.ok(Math.abs(height - drawnPx) < ROUNDING_PX, message);
    });
  });
});

describe("withBoundedCells", () => {
  it("puts each cell's content in a block the row bounds", () => {
    const row = '<th scope="row" id="t-row-2">2</th><td id="t-A2">a</td><td id="t-B2" style="white-space:normal">long <b>text</b></td>';
    assert.equal(
      withBoundedCells(row),
      `<th scope="row" id="t-row-2">2</th><td id="t-A2">${bounded("a")}</td><td id="t-B2" style="white-space:normal">${bounded("long <b>text</b>")}</td>`,
    );
  });

  it("bounds turned and struck text with its span, and a cell merged across columns or over one row", () => {
    const turned = '<td id="t-A2"><span class="ss-turned">v</span></td>';
    assert.equal(withBoundedCells(turned), `<td id="t-A2">${bounded('<span class="ss-turned">v</span>')}</td>`);
    const struckSpan = '<span class="ss-struck" style="text-decoration-line:line-through;text-decoration-style:solid">v</span>';
    assert.equal(withBoundedCells(`<td id="t-A2">${struckSpan}</td>`), `<td id="t-A2">${bounded(struckSpan)}</td>`);
    assert.equal(withBoundedCells('<td colspan="3" id="t-A2">x</td>'), `<td colspan="3" id="t-A2">${bounded("x")}</td>`);
    assert.equal(withBoundedCells('<td rowspan="1" id="t-A2">x</td>'), `<td rowspan="1" id="t-A2">${bounded("x")}</td>`);
  });

  it("leaves an empty cell, a SPARKLINE chart and a cell merged down over rows as they are", () => {
    const cells = ['<td id="t-A2"></td>', '<td id="t-B2" data-sparkline="line"><svg class="ss-sparkline"></svg></td>', '<td rowspan="2" id="t-C2">tall</td>'];
    cells.forEach((cell) => assert.equal(withBoundedCells(cell), cell));
  });

  it("reads a span from the cell's attributes, not from text that looks like one", () => {
    const noted = '<td id="t-A2" data-note="rowspan=&quot;2&quot;">x</td>';
    assert.equal(withBoundedCells(noted), `<td id="t-A2" data-note="rowspan=&quot;2&quot;">${bounded("x")}</td>`);
    const text = '<td id="t-A2">rowspan="2" data-sparkline</td>';
    assert.equal(withBoundedCells(text), `<td id="t-A2">${bounded('rowspan="2" data-sparkline')}</td>`);
  });

  it("bounds a cell whose value breaks lines, which SheetJS writes as a raw <br/> inside its data-v", () => {
    const html = withBoundedCells(renderedSheet([["first\nsecond", "x"]]));
    assert.match(html, /<td data-t="s" data-v="first<br\/>second" id="spreadsheet-table-A1"><div class="ss-row-bound">first<br\/>second<\/div><\/td>/);
    assert.match(html, /id="spreadsheet-table-B1"><div class="ss-row-bound">x<\/div><\/td>/);
  });

  it("is the row as it is without cells", () => {
    ["", '<th scope="row" id="t-row-2">2</th>'].forEach((row) => assert.equal(withBoundedCells(row), row));
  });
});
