import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { cellTurns, rotationDeclarations, turnedDegrees, withTurnedText } from "../../src/vue/turnedCells.js";
import { TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";
import { LARGEST_ROTATION, STACKED_TEXT } from "../../src/core/styleTextParts.js";
import { isRecord } from "../../src/engine/guards.js";

const QUARTER_TURN = 90;

describe("turnedDegrees", () => {
  it("turns counter-clockwise up to a quarter turn, and clockwise past it, as ECMA-376 counts", () => {
    assert.equal(turnedDegrees(1), -1);
    assert.equal(turnedDegrees(45), -45);
    assert.equal(turnedDegrees(QUARTER_TURN - 1), -(QUARTER_TURN - 1));
    assert.equal(turnedDegrees(QUARTER_TURN + 1), 1);
    assert.equal(turnedDegrees(135), 45);
    assert.equal(turnedDegrees(LARGEST_ROTATION - 1), QUARTER_TURN - 1);
  });

  it("leaves none, stacked text and quarter turns to the cell's writing mode", () => {
    [undefined, 0, QUARTER_TURN, LARGEST_ROTATION, STACKED_TEXT].forEach((rotate) => assert.equal(turnedDegrees(rotate), null, String(rotate)));
  });

  it("gives a writing mode to exactly the rotations it does not turn", () => {
    Array.from({ length: STACKED_TEXT + 1 }, (_, rotate) => rotate)
      .filter((rotate) => rotate <= LARGEST_ROTATION || rotate === STACKED_TEXT)
      .forEach((rotate) => {
        const drawn = rotationDeclarations(rotate).length > 0 || turnedDegrees(rotate) !== null || rotate === 0;
        const both = rotationDeclarations(rotate).length > 0 && turnedDegrees(rotate) !== null;
        assert.ok(drawn && !both, String(rotate));
      });
  });
});

/** A cell's value: its `v` when it is a stored object. */
const valueOf = (cell: unknown): unknown => (isRecord(cell) ? cell["v"] : cell);

const table = (stored: unknown[][]): string =>
  withHeadings(XLSX.utils.sheet_to_html(XLSX.utils.aoa_to_sheet(stored.map((row) => row.map(valueOf))), { id: TABLE_ID, editable: false }));

describe("withTurnedText", () => {
  it("wraps each turned cell's text in a turned inline block, and leaves the rest alone", () => {
    const stored = [
      ["Plain", { v: "Turned", s: { rotate: 45 } }],
      [
        { v: "Stacked", s: { rotate: 255 } },
        { v: "Back", s: { rotate: 135 } },
      ],
    ];
    const turns = cellTurns(stored);
    assert.deepEqual(
      [...turns],
      [
        [`${TABLE_ID}-B1`, -45],
        [`${TABLE_ID}-B2`, 45],
      ],
    );
    const html = withTurnedText(table(stored), turns);
    assert.match(
      html,
      /<td[^>]*id="spreadsheet-table-B1"[^>]*><span class="ss-turned" style="display:inline-block;transform:rotate\(-45deg\)">Turned<\/span><\/td>/,
    );
    assert.match(
      html,
      /<td[^>]*id="spreadsheet-table-B2"[^>]*><span class="ss-turned" style="display:inline-block;transform:rotate\(45deg\)">Back<\/span><\/td>/,
    );
    assert.match(html, /<td[^>]*id="spreadsheet-table-A2"[^>]*>Stacked<\/td>/);
    assert.equal((html.match(/ss-turned/g) ?? []).length, 2);
  });

  it("changes nothing without turned cells, for an empty cell, or for a style that cannot be read", () => {
    const stored = [
      [
        { v: null, s: { rotate: 45 } },
        { v: "x", s: { rotate: 200 } },
        { v: "y", s: "rotate" },
      ],
    ];
    const html = table(stored);
    assert.equal(withTurnedText(html, cellTurns(stored)), html);
    assert.equal(withTurnedText(html, new Map()), html);
    assert.deepEqual([...cellTurns([])], []);
  });
});
