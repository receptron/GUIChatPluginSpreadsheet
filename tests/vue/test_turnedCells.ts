import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { cellTurns, rotationDeclarations, turnedDegrees, withTurnedText } from "../../src/vue/turnedCells.js";
import { TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";
import { cellStrikes, strikesInside, withStruckText } from "../../src/vue/struckCells.js";
import { byCellId } from "../../src/vue/cellSpans.js";
import { pick, seededRandom } from "../core/seededRandom.js";
import { LARGEST_ROTATION, STACKED_TEXT } from "../../src/core/styleTextParts.js";
import { isRecord } from "agentcalc/internal/guards";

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
  it("turns a cell whose value breaks lines, which SheetJS writes as a raw <br/> inside its data-v", () => {
    const stored = [[{ v: "one\ntwo", s: { rotate: 45 } }]];
    const html = withHeadings(XLSX.utils.sheet_to_html(XLSX.utils.aoa_to_sheet([["one\ntwo"]]), { id: TABLE_ID, editable: false }));
    assert.match(withTurnedText(html, cellTurns(stored)), /id="spreadsheet-table-A1"><span class="ss-turned"[^>]*>one<br\/>two<\/span><\/td>/);
  });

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
      /<td[^>]*id="spreadsheet-table-B1"[^>]*><span class="ss-turned" style="display:inline-block;text-decoration:inherit;pointer-events:none;transform:rotate\(-45deg\)">Turned<\/span><\/td>/,
    );
    assert.match(
      html,
      /<td[^>]*id="spreadsheet-table-B2"[^>]*><span class="ss-turned" style="display:inline-block;text-decoration:inherit;pointer-events:none;transform:rotate\(45deg\)">Back<\/span><\/td>/,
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

describe("withStruckText", () => {
  it("strikes inside only a cell with a double underline and strike-through", () => {
    assert.equal(strikesInside({ underline: "double", strike: true }), true);
    assert.equal(strikesInside({ underline: "single", strike: true }), false);
    assert.equal(strikesInside({ underline: "double" }), false);
    assert.equal(strikesInside({ underline: "double", strike: false }), false);
    assert.equal(strikesInside({ strike: true }), false);
  });

  it("puts the strike-through on a span inside the cell, inside the turned block of a turned cell", () => {
    const stored = [
      [
        { v: "Both", s: { underline: "double", strike: true } },
        { v: "Turned", s: { underline: "double", strike: true, rotate: 45 } },
        { v: "Single", s: { underline: "single", strike: true } },
      ],
    ];
    const html = withTurnedText(withStruckText(table(stored), cellStrikes(stored)), cellTurns(stored));
    assert.match(
      html,
      /id="spreadsheet-table-A1"[^>]*><span class="ss-struck" style="text-decoration-line:line-through;text-decoration-style:solid">Both<\/span><\/td>/,
    );
    assert.match(html, /id="spreadsheet-table-B1"[^>]*><span class="ss-turned"[^>]*><span class="ss-struck"[^>]*>Turned<\/span><\/span><\/td>/);
    assert.match(html, /id="spreadsheet-table-C1"[^>]*>Single<\/td>/);
  });

  it("changes nothing for an empty cell, a style that cannot be read, or no struck cells", () => {
    const stored = [[{ v: null, s: { underline: "double", strike: true } }, { v: "y", s: "strike" }, "plain"]];
    const html = table(stored);
    assert.equal(withStruckText(html, cellStrikes(stored)), html);
    assert.equal(withStruckText(html, new Map()), html);
  });
});

describe("a SPARKLINE cell", () => {
  it("keeps its chart unturned and unstruck, whatever its style", () => {
    const stored = [[{ v: "", s: { rotate: 45, underline: "double", strike: true } }]];
    const html = table([["chart"]]).replace(
      /(<td[^>]*id="spreadsheet-table-A1")([^>]*)>chart<\/td>/,
      '$1$2 data-sparkline="line"><svg class="ss-sparkline"></svg></td>',
    );
    assert.ok(html.includes("data-sparkline"));
    assert.equal(withTurnedText(withStruckText(html, cellStrikes(stored)), cellTurns(stored)), html);
    assert.notEqual(withTurnedText(table([["chart"]]), cellTurns(stored)), table([["chart"]]));
  });

  it("is never a cell of generated text built from the attributes' pieces, which keeps its own id", () => {
    const seed = 1785;
    const random = seededRandom(seed);
    const pieces = [" ", "data-sparkline", "=", '"', "line", "'", "&", "<", ">", "id", "data-v", "x", "spreadsheet-table-A1"];
    Array.from({ length: 400 }).forEach(() => {
      const text = Array.from({ length: 1 + Math.floor(random() * 8) }, () => pick(random, pieces)).join("");
      if (text.trim() === "") return;
      const stored = [[{ v: text, s: { rotate: 45, underline: "double", strike: true } }]];
      const html = withTurnedText(withStruckText(table(stored), cellStrikes(stored)), cellTurns(stored));
      assert.match(html, /<span class="ss-turned"[^>]*><span class="ss-struck"/, `seed ${seed}: ${JSON.stringify(text)}`);
    });
  });

  it("is not a cell whose text only says data-sparkline", () => {
    const texts = [
      "sample data-sparkline=1",
      'x data-sparkline="line"',
      "sample data-sparkline=",
      'a" data-sparkline="b',
      " data-sparkline",
      "sample id=",
      'x id="spreadsheet-table-B9"',
    ];
    texts.forEach((text) => {
      const stored = [[{ v: text, s: { rotate: 45, underline: "double", strike: true } }]];
      const html = withTurnedText(withStruckText(table(stored), cellStrikes(stored)), cellTurns(stored));
      assert.match(html, /<span class="ss-turned"[^>]*><span class="ss-struck"/, text);
    });
  });
});

describe("byCellId", () => {
  it("keys what it picks by the rendered cell's id, skipping plain values and the cells it gives null", () => {
    const stored = [
      ["a", { v: 1 }],
      [{ v: 2 }, null],
    ];
    const picked = byCellId(stored, (cell) => (cell["v"] === 2 ? "two" : null));
    assert.deepEqual([...picked], [[`${TABLE_ID}-A2`, "two"]]);
    assert.deepEqual([...byCellId([], () => "x")], []);
  });
});
