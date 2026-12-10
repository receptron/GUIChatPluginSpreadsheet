// The one table of an HTML fragment, as Excel and Google Sheets put a copied range on the clipboard.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { attributesOf, decodedEntities, holdsUncertainReference, htmlTable, shownText, styleText } from "../../src/vue/htmlTable.ts";
import { seededRandom } from "../engine/seededRandom.ts";
import { fragmentPair } from "./htmlFragmentPairs.ts";
import { workBudget } from "../core/workBudget.ts";
import { EXCEL_FRAGMENT, SHEETS_FRAGMENT } from "./clipboardFragments.ts";

// Reading a fragment: the tokenizer's reads (at most five per character) and one search for style end tags.
const READS_PER_CHARACTER = 6;

type SpanPair = [colspan: number, rowspan: number];

const GENERATED_TABLES = 500;
const MAX_GENERATED_ROWS = 6;
const MAX_GENERATED_CELLS = 5;
const MAX_GENERATED_SPAN = 4;
const LCG_MULTIPLIER = 1103515245;
const LCG_INCREMENT = 12345;
const LCG_MODULUS = 2 ** 31;

const seededDraws = (seed: number) => {
  const state = { value: seed };
  return (below: number): number => {
    state.value = (state.value * LCG_MULTIPLIER + LCG_INCREMENT) % LCG_MODULUS;
    return state.value % below;
  };
};

const generatedSpans = (draw: (below: number) => number): SpanPair[][] =>
  Array.from({ length: 1 + draw(MAX_GENERATED_ROWS) }, () =>
    Array.from({ length: draw(MAX_GENERATED_CELLS) }, (): SpanPair => [1 + draw(MAX_GENERATED_SPAN), 1 + draw(MAX_GENERATED_SPAN)]),
  );

const spannedHtml = (spans: SpanPair[][]): string =>
  `<table>${spans.map((row) => `<tr>${row.map(([colspan, rowspan]) => `<td colspan=${colspan} rowspan=${rowspan}>x</td>`).join("")}</tr>`).join("")}</table>`;

/** Each cell's [row, col] by the HTML standard's rule, one slot at a time: the first column from the row's last end
 *  that no earlier row's span holds. */
const slotBySlotPlaces = (spans: SpanPair[][]): [number, number][] => {
  const held = new Set<string>();
  const holdBelow = (row: number, col: number, [colspan, rowspan]: SpanPair) =>
    Array.from({ length: Math.min(rowspan, spans.length - row) - 1 }, (_, down) => row + 1 + down).forEach((below) =>
      Array.from({ length: colspan }, (_, across) => held.add(`${below},${col + across}`)),
    );
  return spans.flatMap((row, r) => {
    const end = { col: 0 };
    return row.map((pair): [number, number] => {
      const candidates = Array.from({ length: held.size + 1 }, (_, offset) => end.col + offset);
      const col = candidates.find((c) => !held.has(`${r},${c}`)) ?? end.col;
      holdBelow(r, col, pair);
      end.col = col + pair[0];
      return [r, col];
    });
  });
};

const grid = (html: string): (string | null)[][] | null => {
  const table = htmlTable(html);
  if (!table) return null;
  const rows = Array.from({ length: table.height }, (): (string | null)[] => Array.from({ length: table.width }, () => null));
  table.cells.forEach(({ row, col, cell }) => {
    const cells = rows[row];
    if (cells) cells[col] = cell.text;
  });
  return rows;
};

describe("htmlTable", () => {
  it("reads Excel's and Sheets' clipboard tables, shown text as HTML shows it", () => {
    assert.deepEqual(grid(EXCEL_FRAGMENT), [
      ["1/15/2025", "$1,234.57", "12.50%", "007"],
      ["TRUE", "3", "Merged & wide", null],
      ["line one\nline two", "=not a formula", "", "spaced out"],
    ]);
    assert.deepEqual(grid(SHEETS_FRAGMENT), [
      ["1,234.57", "007"],
      ["TRUE", "4"],
    ]);
  });

  it("places a merged cell on its top-left place, the cells after it moved past it", () => {
    const html = "<table><tr><td rowspan=2>a</td><td colspan=2>b</td></tr><tr><td>c</td><td>d</td></tr><tr><td>e</td></tr></table>";
    assert.deepEqual(grid(html), [
      ["a", "b", null],
      [null, "c", "d"],
      ["e", null, null],
    ]);
  });

  it("ends a span at the last row and limits it as HTML does", () => {
    const tall = htmlTable("<table><tr><td rowspan=99>a</td><td>b</td></tr><tr><td>c</td></tr></table>");
    assert.deepEqual(
      tall?.cells.map(({ row, col }) => [row, col]),
      [
        [0, 0],
        [0, 1],
        [1, 1],
      ],
    );
    assert.equal(htmlTable("<table><tr><td colspan=99999>x</td></tr></table>")?.width, 1000);
    assert.equal(htmlTable("<table><tr><td colspan=0>x</td><td colspan=abc>y</td></tr></table>")?.width, 2);
    assert.equal(htmlTable("<table><tr><td colspan=+2>x</td><td colspan=' 2foo'>y</td></tr></table>")?.width, 4);
    const toEnd = htmlTable("<table><tr><td rowspan=0>a</td><td>b</td></tr><tr><td>c</td></tr><tr><td>d</td></tr></table>");
    assert.deepEqual(
      toEnd?.cells.map(({ row, col }) => [row, col]),
      [
        [0, 0],
        [0, 1],
        [1, 1],
        [2, 1],
      ],
    );
  });

  it("reads unclosed cells and rows, and header cells, as a browser does", () => {
    assert.deepEqual(grid("<table><tr><th>h1<th>h2<tr><td>1<td>2</table>"), [
      ["h1", "h2"],
      ["1", "2"],
    ]);
    assert.deepEqual(grid("<TABLE><TD>no row</TD></TABLE>"), [["no row"]]);
  });

  it("is null for a fragment that is not one table alone", () => {
    [
      "",
      "just text",
      "<p>intro</p><table><tr><td>1</td></tr></table>",
      "<table><tr><td>1</td></tr></table>after",
      "<table><tr><td>1</td></tr></table><table><tr><td>2</td></tr></table>",
      "<table><tr><td><table><tr><td>in</td></tr></table></td></tr></table>",
      "<table></table>",
      "<td>no table</td>",
      "<br><table><tr><td>1</td></tr></table>",
      "<table><tr><td>1</td></tr></table><hr>",
      "<img src=x.png><table><tr><td>1</td></tr></table>",
      "<table><tr><td>1</td></tr><br></table>",
      "<!-- unclosed <table><tr><td>1</td></tr></table>",
    ].forEach((html) => assert.equal(htmlTable(html), null, html));
  });

  it("ignores comments, declarations, hidden elements and white space around the table", () => {
    const html = "<!DOCTYPE html><?xml version='1.0'?><title>t</title><style>.a{}</style><script>x()</script><!--c--> <table><tr><td>1</td></tr></table>\n";
    assert.deepEqual(grid(html), [["1"]]);
    assert.deepEqual(grid("<table><tr><td>1</td></tr></table><!-- left open, hiding <p>this</p>"), [["1"]]);
  });

  it("reads nothing inside a script or style as a tag, so a table there is no table", () => {
    assert.equal(htmlTable("<script><table><tr><td>1</td></tr></table></script>"), null);
    assert.deepEqual(grid("<style>td{}<table></style><table><tr><td>1</td></tr></table>"), [["1"]]);
  });

  it("stops placing a table once it covers more cells than allowed, giving its size so far without cells", () => {
    const rows = Array.from({ length: 3000 }, () => `<tr><td rowspan="65534">x</td></tr>`).join("");
    const html = `<table>${rows}</table>`;
    // Placing stops at the first row; going on, each row would pass over every column the rows above cover.
    const { meter } = workBudget(READS_PER_CHARACTER * html.length);
    const table = htmlTable(html, 1000, meter);
    assert.deepEqual(table?.cells, []);
    assert.equal((table?.width ?? 0) * (table?.height ?? 0) > 1000, true);
    assert.equal(htmlTable("<table><tr><td>a</td><td>b</td></tr></table>", 2)?.cells.length, 2);
  });

  it("places generated spanned tables as slot-by-slot placing does", () => {
    const draw = seededDraws(1);
    Array.from({ length: GENERATED_TABLES }, () => generatedSpans(draw)).forEach((spans) => {
      const placedCells = htmlTable(spannedHtml(spans))?.cells.map(({ row, col }) => [row, col]);
      assert.deepEqual(placedCells, slotBySlotPlaces(spans), spannedHtml(spans));
    });
    // A shorter span overlapping a taller one does not free the taller one's columns early.
    const overlapping: SpanPair[][] = [
      [
        [1, 1],
        [1, 5],
      ],
      [[2, 2]],
      [],
      [
        [1, 1],
        [1, 1],
      ],
      [],
    ];
    assert.deepEqual(
      htmlTable(spannedHtml(overlapping))?.cells.map(({ row, col }) => [row, col]),
      slotBySlotPlaces(overlapping),
    );
  });

  it("falls back to the text when a cell holds a reference it may read otherwise than a browser", () => {
    assert.equal(htmlTable("<table><tr><td>caf&eacute;</td></tr></table>"), null);
    assert.equal(htmlTable("<table><tr><td>&amp</td></tr></table>"), null);
    assert.deepEqual(grid("<table><tr><td>a&amp;b &#233;</td></tr></table>"), [["a&b é"]]);
  });

  it("ignores an end tag closing no open table, as an HTML parser does", () => {
    assert.deepEqual(grid("</table><table><tr><td>1</td></tr></table></table>"), [["1"]]);
  });

  it("keeps an attribute value holding `>` in its tag", () => {
    assert.deepEqual(grid(`<table><tr><td title="a>b">1</td></tr></table>`), [["1"]]);
  });
});

describe("attributesOf", () => {
  it("reads quoted, bare and valueless attributes, names in small letters, values decoded", () => {
    const attributes = attributesOf(` class=xl65 X:NUM="1.5" x:str data-v='{&quot;1&quot;:2}' style="a: b"`);
    assert.deepEqual(
      [...attributes],
      [
        ["class", "xl65"],
        ["x:num", "1.5"],
        ["x:str", ""],
        ["data-v", '{"1":2}'],
        ["style", "a: b"],
      ],
    );
    assert.deepEqual([...attributesOf("")], []);
  });
});

describe("decodedEntities", () => {
  it("writes out named and numeric references, leaving unknown names; a number naming no character is U+FFFD", () => {
    assert.equal(decodedEntities("a &amp; b &lt;c&gt; &quot;&apos; &nbsp;&#65;&#x42;"), `a & b <c> "'  AB`);
    assert.equal(decodedEntities("&unknown; &#0; &#x110000; &#55296; &#xDFFF; &"), "&unknown; \uFFFD \uFFFD \uFFFD \uFFFD &");
    assert.equal(decodedEntities("&#x10FFFF;&#xD7FF;&#xE000;"), "\u{10FFFF}\uD7FF\uE000");
  });
});

describe("holdsUncertainReference", () => {
  it("is true for an unknown name or a reference without its `;`", () => {
    ["caf&eacute;", "&amp", "&#65", "&#x41", "AT&T", "&#12345678;"].forEach((text) => assert.equal(holdsUncertainReference(text), true, text));
  });

  it("is false for the known names, numbers ended by `;`, and an ampersand before no letter", () => {
    assert.equal(holdsUncertainReference("&AMP; &lt; &#233; &#xE9; a & b &; &1"), false);
    assert.equal(holdsUncertainReference(""), false);
  });
});

describe("shownText", () => {
  it("collapses runs of white space, keeps line breaks, trims each line", () => {
    assert.equal(shownText("  a \t b  \n  c  "), "a b\nc");
    assert.equal(shownText(""), "");
  });
});

describe("styleText", () => {
  it("is the text of every style block", () => {
    assert.equal(styleText("<style>.a{}</style><p><STYLE type=x>.b{}</STYLE>"), ".a{}\n.b{}");
    assert.equal(styleText("<p>none</p>"), "");
  });

  it("reads a style tag whole when a quoted value holds `>`, and ends the block at the next `</style>`", () => {
    assert.equal(styleText('<style media="a>b">.x{}</style>'), ".x{}");
    assert.equal(styleText("<style a='>'>.x{}</style >.y{}</style>"), ".x{}");
    assert.equal(styleText("<style>\n<!--table\n.xl65{}\n-->\n</style>"), "\n<!--table\n.xl65{}\n-->\n");
    assert.equal(styleText("<style>a<style>b</style>c"), "a<style>b");
    assert.equal(styleText('<style"foo bar">.x{}</style>'), ".x{}");
  });

  it("opens no block from a comment, an attribute value or another element, nor one never closed", () => {
    ["<!-- <style>.g{}</style> -->", '<p title="<style>.g{}</style>">t</p>', "<style-x>.g{}</style-x></style>", "<style>.g{}"].forEach((html) =>
      assert.equal(styleText(html), "", html),
    );
  });

  const seed = Number(process.env["HTML_FRAGMENT_SEED"] ?? Date.now() % 1_000_000);
  const FRAGMENTS = 5000;
  it(`reads each generated fragment as its plain writing, and as the style text written (seed ${seed})`, () => {
    const random = seededRandom(seed);
    Array.from({ length: FRAGMENTS }, () => fragmentPair(random)).forEach(({ raw, plain, css }) => {
      assert.equal(styleText(raw), css.join("\n"), `seed ${seed}: ${raw}`);
      assert.equal(styleText(plain), css.join("\n"), `seed ${seed}: ${plain}`);
    });
  });

  it("stays linear over style tags and quotes that never close", () => {
    const REPEATS = 100_000;
    ["<style>", "<style ", '<style a="', "<!--<style>", "<a ", "<!a"].forEach((unit) => {
      const text = unit.repeat(REPEATS);
      assert.equal(styleText(text, workBudget(READS_PER_CHARACTER * text.length).meter), "", unit);
      assert.equal(htmlTable(text, Number.POSITIVE_INFINITY, workBudget(READS_PER_CHARACTER * text.length).meter), null, unit);
    });
  });
});
