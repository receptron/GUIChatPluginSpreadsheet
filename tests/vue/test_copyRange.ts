import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { copyIsTables, displayTexts, rangeAsTsv, tsvField } from "../../src/vue/copyRange.js";
import { shownWorksheet } from "../../src/vue/shownSheet.js";

describe("tsvField", () => {
  it("leaves plain text alone", () => {
    assert.equal(tsvField("$1,234.50"), "$1,234.50");
    assert.equal(tsvField(""), "");
    assert.equal(tsvField("a b,c;d'"), "a b,c;d'");
  });

  it("quotes text holding a tab, a line break or a quote, doubling its quotes", () => {
    assert.equal(tsvField("a\tb"), '"a\tb"');
    assert.equal(tsvField("a\nb"), '"a\nb"');
    assert.equal(tsvField("a\r\nb"), '"a\r\nb"');
    assert.equal(tsvField('say "hi"'), '"say ""hi"""');
    assert.equal(tsvField('"'), '""""');
  });
});

describe("rangeAsTsv", () => {
  const texts = [
    ["Item", "Qty", "Price"],
    ["A", "3", "$1,234.50"],
    ["B", "2"],
  ];

  it("writes one line per row and splits cells by tabs", () => {
    assert.equal(rangeAsTsv(texts, { top: 0, left: 0, bottom: 1, right: 2 }), "Item\tQty\tPrice\nA\t3\t$1,234.50");
    assert.equal(rangeAsTsv(texts, { top: 1, left: 1, bottom: 2, right: 1 }), "3\n2");
  });

  it("keeps the block's shape where the range runs past the data", () => {
    assert.equal(rangeAsTsv(texts, { top: 1, left: 1, bottom: 3, right: 2 }), "3\t$1,234.50\n2\t\n\t");
    assert.equal(rangeAsTsv([], { top: 0, left: 0, bottom: 0, right: 1 }), "\t");
  });

  it("keeps a cell holding a tab or line break as one cell", () => {
    assert.equal(rangeAsTsv([["a\tb", "c\nd"]], { top: 0, left: 0, bottom: 0, right: 1 }), '"a\tb"\t"c\nd"');
  });

  it("leaves out the rows a filter hides, keeping the others in order", () => {
    const rows = [
      ["h", "k"],
      ["a", "1"],
      ["b", "2"],
      ["c", "3"],
    ];
    assert.equal(rangeAsTsv(rows, { top: 0, left: 0, bottom: 3, right: 1 }, new Set([1, 3])), "h\tk\nb\t2");
    assert.equal(rangeAsTsv(rows, { top: 1, left: 0, bottom: 1, right: 1 }, new Set([1])), "");
    assert.equal(rangeAsTsv(rows, { top: 0, left: 0, bottom: 1, right: 0 }, new Set([7])), "h\na");
  });
});

describe("displayTexts", () => {
  it("gives the text the table shows: formatted text as is, logical values in capitals, gaps empty", () => {
    assert.deepEqual(displayTexts([["$1,234.50", 0.30000000000000004, true, null, undefined, 1e21, "", 17269802093.5]]), [
      ["$1,234.50", "0.3", "TRUE", "", "", "1E+21", "", "17269802094"],
    ]);
    assert.deepEqual(displayTexts([]), []);
    assert.deepEqual(displayTexts([[], ["x"]]), [[], ["x"]]);
  });
});

describe("displayTexts, generated sheets", () => {
  const SEED = Number(process.env.SEED ?? Date.now() % 1_000_000);
  const ROUNDS = 200;
  const MAX_ROWS = 6;
  const MAX_COLS = 5;
  const VALUES: unknown[] = [
    null,
    0,
    -1.5,
    42,
    1 / 3,
    1e21,
    123456789012,
    17269802093.5,
    "",
    "a",
    "<td>",
    "x&y",
    '"q"',
    "a\nb",
    "\tz",
    "$1,234.50",
    true,
    false,
  ];

  // A small deterministic generator, so a failing seed reproduces.
  const generator = (seed: number) => {
    const state = { value: seed || 1 };
    return (limit: number): number => {
      state.value = (state.value * 1_103_515_245 + 12_345) % 2_147_483_648;
      return state.value % limit;
    };
  };

  const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&amp;": "&" };
  const decode = (html: string): string =>
    html
      .replaceAll("<br/>", "\n")
      .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
      .replace(/&(lt|gt|quot|apos|amp);/g, (entity) => ENTITIES[entity] ?? entity);

  /** Each cell's text as SheetJS writes it into the table the card shows, by address. */
  const renderedTexts = (rows: unknown[][]): Map<string, string> => {
    const html = XLSX.utils.sheet_to_html(shownWorksheet(rows), { id: "t", editable: false });
    return new Map([...html.matchAll(/ id="t-([A-Z]+\d+)">([\s\S]*?)<\/td>/g)].map(([, address, text]) => [address ?? "", decode(text ?? "")]));
  };

  it(`matches the text the rendered table shows, cell for cell (seed ${SEED})`, () => {
    const next = generator(SEED);
    Array.from({ length: ROUNDS }).forEach(() => {
      const rows = Array.from({ length: 1 + next(MAX_ROWS) }, () => Array.from({ length: 1 + next(MAX_COLS) }, () => VALUES[next(VALUES.length)]));
      const rendered = renderedTexts(rows);
      displayTexts(rows).forEach((cells, row) =>
        cells.forEach((text, col) => {
          const address = XLSX.utils.encode_cell({ r: row, c: col });
          assert.equal(text, rendered.get(address) ?? "", `${address} of ${JSON.stringify(rows)}`);
        }),
      );
    });
  });
});

describe("copyIsTables", () => {
  it("answers a copy with no text selected, outside a text field", () => {
    assert.equal(copyIsTables(false, ""), true);
  });

  it("leaves a copy from a text field, or of text selected anywhere on the page, to the browser", () => {
    assert.equal(copyIsTables(true, ""), false);
    assert.equal(copyIsTables(false, "another card's paragraph"), false);
    assert.equal(copyIsTables(true, "x"), false);
    assert.equal(copyIsTables(false, " "), false);
  });
});
