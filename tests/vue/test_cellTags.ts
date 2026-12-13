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

const randomSheet = (random: Random): XLSX.WorkSheet => {
  const width = 1 + Math.floor(random() * 5);
  const height = 1 + Math.floor(random() * 4);
  const values = Array.from({ length: height }, () => Array.from({ length: width }, () => pick(random, VALUES)));
  const sheet = XLSX.utils.aoa_to_sheet(values);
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
      Object.entries(randomPasses(random, headed)).forEach(([name, pass]) =>
        assert.equal(pass(headed), withLineBreaks(pass(withStandIn(headed))), `${name}: ${message}`),
      );
    });
  });
});
