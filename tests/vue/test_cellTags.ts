import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { DEFAULT_SPARKLINE_OPTIONS } from "agentcalc/internal/functions/sparkline-math";
import { CELL, CELL_OPENING, tagAttributes } from "../../src/vue/cellTags.js";
import { cellAddressFromId, TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";
import { withMarkedCells } from "../../src/vue/markedCells.js";
import { withoutColumns } from "../../src/vue/sheetLayoutView.js";
import { withSparklines } from "../../src/vue/sparklineCells.js";
import { withCellSpans } from "../../src/vue/cellSpans.js";
import { withBoundedCells } from "../../src/vue/rowBound.js";
import { pick, seededRandom, type Random } from "../core/seededRandom.js";

const BROKEN = '<td data-t="s" data-v="one<br/>two" id="t-B1">one<br/>two</td>';

describe("CELL and CELL_OPENING", () => {
  it("read a cell whose value breaks lines whole, the raw <br/> in its data-v included", () => {
    assert.deepEqual(
      [...BROKEN.matchAll(CELL)].map(([whole, attributes, content]) => [whole, attributes, content]),
      [[BROKEN, ' data-t="s" data-v="one<br/>two" id="t-B1"', "one<br/>two"]],
    );
    assert.deepEqual(
      [...BROKEN.matchAll(CELL_OPENING)].map(([tag]) => tag),
      ['<td data-t="s" data-v="one<br/>two" id="t-B1">'],
    );
  });

  it("read an attribute of any name, such as the xml:space SheetJS writes on a spaced value", () => {
    const spaced = '<td data-t="s" data-v=" s " id="t-D1" xml:space="preserve"> s </td>';
    assert.equal([...spaced.matchAll(CELL)][0]?.[2], " s ");
    assert.equal([...spaced.matchAll(CELL_OPENING)].length, 1);
  });

  it("read a cell whose number format SheetJS writes with its quotes, and finds its id", () => {
    const sheet = XLSX.utils.aoa_to_sheet([[12, "one\ntwo"]]);
    const first = sheet["A1"];
    if (first !== undefined) first.z = '0 "kg"';
    const html = XLSX.utils.sheet_to_html(sheet, { id: TABLE_ID, editable: false });
    assert.ok(html.includes('data-z="0 "kg""'), html);
    const ids = [...html.matchAll(CELL_OPENING)].map(([, attributes = ""]) => tagAttributes(attributes).get("id"));
    assert.deepEqual(ids, [`${TABLE_ID}-A1`, `${TABLE_ID}-B1`]);
    assert.deepEqual(withHeadings(html).match(/scope="col" id="[^"]*"/g), [`scope="col" id="${TABLE_ID}-col-A"`, `scope="col" id="${TABLE_ID}-col-B"`]);
  });

  it("read nothing from a heading or from text that only looks like a cell", () => {
    const text = '<th scope="col" id="t-col-A">A</th><td data-v="&lt;td id=&quot;x&quot;&gt;" id="t-A1">&lt;td&gt;</td>';
    assert.deepEqual(
      [...text.matchAll(CELL_OPENING)].map(([, attributes]) => attributes),
      [' data-v="&lt;td id=&quot;x&quot;&gt;" id="t-A1"'],
    );
  });
});

describe("tagAttributes", () => {
  it("reads each attribute by name, its value whole", () => {
    const read = tagAttributes(' colspan="2" data-v="one<br/>two" id="t-A1" xml:space="preserve" hidden');
    assert.deepEqual(
      [...read],
      [
        ["colspan", "2"],
        ["data-v", "one<br/>two"],
        ["id", "t-A1"],
        ["xml:space", "preserve"],
        ["hidden", ""],
      ],
    );
  });

  it("does not take text inside a value for an attribute", () => {
    assert.deepEqual(
      [...tagAttributes(' data-v="a id=&quot;t-Z9&quot; b" id="t-A1"')],
      [
        ["data-v", "a id=&quot;t-Z9&quot; b"],
        ["id", "t-A1"],
      ],
    );
    assert.deepEqual([...tagAttributes("")], []);
  });
});

const VALUES: readonly unknown[] = ["a", "plain", "one\ntwo", "\nlead", "x\n\ny", " spaced ", "a<b", 'q"u', "c&d", "$&", 12, 0, true, "", null];
// A character no generated value holds and that has no `>`: a line break swapped for it is plain text to every pass.
const STAND_IN = "␤";
const LINE_BREAK = "<br/>";
// SheetJS writes a number format into `data-z` as it is, quotes included.
const QUOTED_FORMATS = ['0 "kg"', '"$"#,##0.00', "0.0%"];
const isNumberCell = (cell: unknown): cell is XLSX.CellObject => typeof cell === "object" && cell !== null && "t" in cell && cell.t === "n";

const randomSheet = (random: Random): XLSX.WorkSheet => {
  const width = 1 + Math.floor(random() * 5);
  const height = 1 + Math.floor(random() * 4);
  const values = Array.from({ length: height }, () => Array.from({ length: width }, () => pick(random, VALUES)));
  const sheet = XLSX.utils.aoa_to_sheet(values);
  Object.values(sheet).forEach((cell: unknown) => {
    if (isNumberCell(cell) && random() < 0.5) cell.z = pick(random, QUOTED_FORMATS);
  });
  const col = Math.floor(random() * width);
  const span = Math.floor(random() * (width - col));
  if (span > 0) sheet["!merges"] = [{ s: { r: 0, c: col }, e: { r: Math.floor(random() * height), c: col + span } }];
  return sheet;
};

const cellIdsOf = (html: string): string[] => [...html.matchAll(CELL_OPENING)].flatMap(([, attributes = ""]) => tagAttributes(attributes).get("id") ?? []);

const randomIds = (random: Random, html: string): string[] => cellIdsOf(html).filter(() => random() < 0.5);

type Pass = (html: string) => string;

const randomPasses = (random: Random, headed: string): Record<string, Pass> => {
  const ids = randomIds(random, headed);
  const hidden = new Set(Array.from({ length: 5 }, (_, col) => col).filter(() => random() < 0.4));
  const chart = { options: DEFAULT_SPARKLINE_OPTIONS, values: [1, 3, 2] };
  const charts = ids.flatMap((id) => {
    const cell = cellAddressFromId(id);
    return cell === null ? [] : [{ ...cell, chart }];
  });
  return {
    marked: (html) => withMarkedCells(html, "data-note", new Map(ids.map((id) => [id, `note $& "${id}"`]))),
    withoutColumns: (html) => withoutColumns(html, (col) => hidden.has(col)),
    sparklines: (html) => withSparklines(html, charts),
    spans: (html) => withCellSpans(html, new Map(ids.map((id) => [id, '<span class="s">']))),
    bounded: withBoundedCells,
  };
};

const withStandIn = (html: string): string => html.split(LINE_BREAK).join(STAND_IN);
const withLineBreaks = (html: string): string => html.split(STAND_IN).join(LINE_BREAK);

describe("generated: a line break reads as any other character", () => {
  it("gives every pass over the rendered table the same table as for the line break swapped for plain text", () => {
    const seed = 1792;
    const random = seededRandom(seed);
    Array.from({ length: 300 }).forEach((_, trial) => {
      const raw = XLSX.utils.sheet_to_html(randomSheet(random), { id: TABLE_ID, editable: false });
      const message = `seed ${seed} trial ${trial}: ${raw}`;
      assert.equal(withHeadings(raw), withLineBreaks(withHeadings(withStandIn(raw))), message);
      const headed = withHeadings(raw);
      assert.equal(cellIdsOf(headed).length, headed.split("<td ").length - 1, `every cell read: ${message}`);
      Object.entries(randomPasses(random, headed)).forEach(([name, pass]) =>
        assert.equal(pass(headed), withLineBreaks(pass(withStandIn(headed))), `${name}: ${message}`),
      );
    });
  });
});

// What SheetJS can write in a value: escaped text, a raw <br/> for a line break, and in `data-z` a format's own quotes.
const VALUE_PIECES = ["a", " ", "1", "-", "&quot;", "&lt;b&gt;", "<br/>", "\n", "é", ""];
const CONTENT_PIECES = [...VALUE_PIECES, "<b>x</b>", '<span class="s">y</span>'];
const NAMES = ["id", "data-t", "data-v", "data-z", "data-note", "colspan", "rowspan", "style", "data-sparkline", "xml:space"];

const text = (random: Random, pieces: readonly string[]): string => Array.from({ length: Math.floor(random() * 4) }, () => pick(random, pieces)).join("");
const attribute = (random: Random): string => {
  const name = pick(random, NAMES);
  if (random() < 0.2) return ` ${name}`;
  const value = name === "data-z" ? text(random, [...VALUE_PIECES, '"']) : text(random, VALUE_PIECES);
  return ` ${name}="${value}"`;
};
/** A generated cell as its whole, its attributes and its content: what CELL must capture. */
const cellParts = (random: Random): string[] => {
  const attributes = Array.from({ length: Math.floor(random() * 4) }, () => attribute(random)).join("");
  const content = text(random, CONTENT_PIECES);
  return [`<td${attributes}>${content}</td>`, attributes, content];
};

describe("generated: a cell is read whole", () => {
  it("captures each generated cell's whole, attributes and content, line breaks and format quotes included", () => {
    const seed = 17851;
    const random = seededRandom(seed);
    Array.from({ length: 1000 }).forEach(() => {
      const cells = Array.from({ length: 1 + Math.floor(random() * 3) }, () => cellParts(random));
      const row = cells.map(([whole]) => whole).join("");
      assert.deepEqual(
        [...row.matchAll(CELL)].map((match) => [...match]),
        cells,
        `seed ${seed}: ${row}`,
      );
      assert.deepEqual(
        [...row.matchAll(CELL_OPENING)].map(([, attributes]) => attributes),
        cells.map(([, attributes]) => attributes),
        `seed ${seed}: ${row}`,
      );
    });
  });
});
