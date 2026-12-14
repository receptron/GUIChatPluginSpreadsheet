// Replace in what cells store: the text rule, each kind of stored value, formulas refused when they would
// no longer read, and a sheet-wide replace. Generated texts check the text rule against a plain model.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { replacedCell, replacedInSheet, replacedText } from "../../src/vue/replaceCells.ts";
import { ANY_CASE_ANYWHERE, findMatches, textHolds, type MatchOptions } from "../../src/vue/findCells.ts";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";
import { pick, seededRandom, type Random } from "../core/seededRandom.ts";

const CASE: MatchOptions = { matchCase: true, wholeCell: false };
const WHOLE: MatchOptions = { matchCase: false, wholeCell: true };
const WHOLE_CASE: MatchOptions = { matchCase: true, wholeCell: true };

describe("replacedText", () => {
  it("replaces every occurrence, ignoring case, left to right without overlap", () => {
    assert.equal(replacedText("Apple apple APPLE", "apple", "pear", ANY_CASE_ANYWHERE), "pear pear pear");
    assert.equal(replacedText("aaa", "aa", "b", ANY_CASE_ANYWHERE), "ba");
    assert.equal(replacedText("abc", "b", "", ANY_CASE_ANYWHERE), "ac");
  });

  it("keeps the case of the text it does not replace", () => {
    assert.equal(replacedText("Total COST", "cost", "Price", ANY_CASE_ANYWHERE), "Total Price");
  });

  it("matches case when asked", () => {
    assert.equal(replacedText("Apple apple", "apple", "pear", CASE), "Apple pear");
    assert.equal(replacedText("Apple", "apple", "pear", CASE), null);
  });

  it("replaces the whole text only when it is the query", () => {
    assert.equal(replacedText("Apple", "apple", "Pear", WHOLE), "Pear");
    assert.equal(replacedText("Apple pie", "apple", "Pear", WHOLE), null);
    assert.equal(replacedText("Apple", "apple", "Pear", WHOLE_CASE), null);
    assert.equal(replacedText("apple", "apple", "Pear", WHOLE_CASE), "Pear");
  });

  it("answers null for no occurrence or an empty query", () => {
    assert.equal(replacedText("abc", "x", "y", ANY_CASE_ANYWHERE), null);
    assert.equal(replacedText("abc", "", "y", ANY_CASE_ANYWHERE), null);
    assert.equal(replacedText("", "", "y", WHOLE), null);
    assert.equal(replacedText("", "a", "y", ANY_CASE_ANYWHERE), null);
  });

  it("treats the query and the replacement as text, not patterns", () => {
    assert.equal(replacedText("a.b axb", ".", "$&", ANY_CASE_ANYWHERE), "a$&b axb");
    assert.equal(replacedText("(x) x", "(x)", "$1", ANY_CASE_ANYWHERE), "$1 x");
  });

  it("keeps positions where lowering a character would change its length", () => {
    assert.equal(replacedText("İa İA", "a", "b", ANY_CASE_ANYWHERE), "İb İb");
    assert.equal(replacedText("😀A😀", "a", "b", ANY_CASE_ANYWHERE), "😀b😀");
    // A find of part of a character's lowered form replaces the whole character, as the find box matched it.
    assert.equal(replacedText("xİy", "i", "I", ANY_CASE_ANYWHERE), "xIy");
    assert.equal(replacedText("xİy", "i\u0307", "I", ANY_CASE_ANYWHERE), "xIy");
  });
});

const ALPHABET = ["a", "A", "b", "B", ".", " ", "$", "é", "É"];
const GENERATED_TEXTS = 2000;
const MAX_TEXT_LENGTH = 8;
const baseSeed = Number(process.env["REPLACE_CELLS_SEED"] ?? Date.now() % 1_000_000);

const generatedText = (random: Random, longest: number): string =>
  Array.from({ length: Math.floor(random() * (longest + 1)) }, () => pick(random, ALPHABET)).join("");

// The plain model: walk the text, replacing where the query is found as the find box finds it.
function modelReplace(text: string, query: string, replacement: string, matchCase: boolean): string | null {
  const same = (part: string): boolean => (matchCase ? part === query : part.toLowerCase() === query.toLowerCase());
  const parts: string[] = [];
  const walk = (at: number, found: boolean): boolean => {
    if (at >= text.length) return found;
    if (same(text.slice(at, at + query.length))) {
      parts.push(replacement);
      return walk(at + query.length, true);
    }
    parts.push(text.charAt(at));
    return walk(at + 1, found);
  };
  return walk(0, false) ? parts.join("") : null;
}

describe(`replacedText over generated texts (seed ${baseSeed})`, () => {
  it("agrees with a walk over the text, and replaces exactly when the find box finds the query", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: GENERATED_TEXTS }).forEach(() => {
      const text = generatedText(random, MAX_TEXT_LENGTH);
      const query = generatedText(random, 2) || "a";
      const matchCase = random() < 0.5;
      const options = { matchCase, wholeCell: false };
      const label = `seed ${baseSeed}: ${JSON.stringify({ text, query, matchCase })}`;
      assert.equal(replacedText(text, query, "<>", options), modelReplace(text, query, "<>", matchCase), label);
      assert.equal(replacedText(text, query, "<>", options) !== null, textHolds(text, query, options), label);
    });
  });
});

describe("replacedCell", () => {
  it("replaces in text, keeping the cell's format and style", () => {
    assert.deepEqual(replacedCell("Apple", "apple", "Pear", ANY_CASE_ANYWHERE), { kind: "replaced", cell: "Pear" });
    assert.deepEqual(replacedCell({ v: "Apple", f: "@", s: { bold: true } }, "apple", "Pear", ANY_CASE_ANYWHERE), {
      kind: "replaced",
      cell: { v: "Pear", f: "@", s: { bold: true } },
    });
  });

  it("drops a cell's rich text with its old text, so replacing back does not bring it back", () => {
    const bold = { v: "abc", s: { italic: true }, f: "@", runs: [{ t: "abc", s: { bold: true } }] };
    const replaced = replacedCell(bold, "abc", "xyz", WHOLE);
    assert.deepEqual(replaced, { kind: "replaced", cell: { v: "xyz", f: "@", s: { italic: true } } });
    const back = replaced.kind === "replaced" ? replacedCell(replaced.cell, "xyz", "abc", WHOLE) : replaced;
    assert.deepEqual(back, { kind: "replaced", cell: { v: "abc", f: "@", s: { italic: true } } });
    assert.deepEqual(replacedCell(bold, "zzz", "y", WHOLE), { kind: "unmatched" });
  });

  it("keeps a number a number while it reads as one, and text otherwise", () => {
    assert.deepEqual(replacedCell({ v: 500, f: "0.0" }, "5", "6", ANY_CASE_ANYWHERE), { kind: "replaced", cell: { v: 600, f: "0.0" } });
    assert.deepEqual(replacedCell(1.5, ".", ",", ANY_CASE_ANYWHERE), { kind: "replaced", cell: "1,5" });
    assert.deepEqual(replacedCell(12, "12", "", WHOLE), { kind: "replaced", cell: "" });
    assert.deepEqual(replacedCell(1, "1", "1e309", WHOLE), { kind: "replaced", cell: "1e309" });
    assert.deepEqual(replacedCell(1, "1", "-1e309", WHOLE), { kind: "replaced", cell: "-1e309" });
  });

  it("keeps a logical a logical while it reads TRUE or FALSE", () => {
    assert.deepEqual(replacedCell(true, "true", "false", WHOLE), { kind: "replaced", cell: false });
    assert.deepEqual(replacedCell({ v: false }, "FALSE", "no", WHOLE), { kind: "replaced", cell: { v: "no" } });
  });

  it("replaces in a formula and keeps it when it still reads", () => {
    assert.deepEqual(replacedCell({ v: "=SUM(A1:A9)" }, "A9", "A20", ANY_CASE_ANYWHERE), { kind: "replaced", cell: { v: "=SUM(A1:A20)" } });
    assert.deepEqual(replacedCell("=Sheet1!B2*2", "sheet1", "Prices", ANY_CASE_ANYWHERE), { kind: "replaced", cell: "=Prices!B2*2" });
  });

  it("refuses a formula the replace would leave unreadable", () => {
    assert.deepEqual(replacedCell({ v: "=SUM(A1:A9)" }, ")", "", ANY_CASE_ANYWHERE), { kind: "refused" });
    assert.deepEqual(replacedCell({ v: "=A1+B1" }, "B1", "+", ANY_CASE_ANYWHERE), { kind: "refused" });
    // Text that a replace turns into a formula is held to the same rule.
    assert.deepEqual(replacedCell("x=1+", "x", "", ANY_CASE_ANYWHERE), { kind: "refused" });
    assert.deepEqual(replacedCell("x=1+2", "x", "", ANY_CASE_ANYWHERE), { kind: "replaced", cell: "=1+2" });
  });

  it("refuses a formula the replace takes out of Excel's reach, though its grammar still reads", () => {
    assert.deepEqual(replacedCell({ v: "=SUM(A1+B1)" }, "+B", " ", ANY_CASE_ANYWHERE), { kind: "refused" });
    assert.deepEqual(replacedCell({ v: "=SUM(A1)" }, "SUM", "SPLIT", ANY_CASE_ANYWHERE), { kind: "refused" });
  });

  it("holds a formula already out of Excel's reach to the grammar only", () => {
    assert.deepEqual(replacedCell({ v: "=LET(x,1,x*2)" }, "2", "3", ANY_CASE_ANYWHERE), { kind: "replaced", cell: { v: "=LET(x,1,x*3)" } });
    assert.deepEqual(replacedCell({ v: '=SPLIT(A1,",")' }, "A1", "B1", ANY_CASE_ANYWHERE), { kind: "replaced", cell: { v: '=SPLIT(B1,",")' } });
    assert.deepEqual(replacedCell({ v: "=LET(x,1,x*2)" }, ")", "", ANY_CASE_ANYWHERE), { kind: "refused" });
  });

  it("lets a formula that could not be read before be replaced in", () => {
    assert.deepEqual(replacedCell({ v: "=SUM(" }, "SUM", "MAX", ANY_CASE_ANYWHERE), { kind: "replaced", cell: { v: "=MAX(" } });
  });

  it("lets a replace turn a formula into a constant", () => {
    assert.deepEqual(replacedCell("=A1", "=", "", ANY_CASE_ANYWHERE), { kind: "replaced", cell: "A1" });
  });

  it("tells a match whose replace changes nothing apart from a replace", () => {
    assert.deepEqual(replacedCell("CaTegory", "t", "T", ANY_CASE_ANYWHERE), { kind: "unchanged" });
    assert.deepEqual(replacedCell({ v: 5 }, "5", "5", ANY_CASE_ANYWHERE), { kind: "unchanged" });
    assert.deepEqual(replacedCell(true, "TRUE", "true", WHOLE), { kind: "unchanged" });
  });

  it("finds nothing in an empty cell or a cell without the query", () => {
    const empty: (StorableCell | undefined)[] = [null, undefined, {}, { v: null }, "", { f: "0%" }];
    empty.forEach((cell) => assert.deepEqual(replacedCell(cell, "a", "b", ANY_CASE_ANYWHERE), { kind: "unmatched" }, JSON.stringify(cell)));
    assert.deepEqual(replacedCell("abc", "x", "y", ANY_CASE_ANYWHERE), { kind: "unmatched" });
    assert.deepEqual(replacedCell("abc", "", "y", ANY_CASE_ANYWHERE), { kind: "unmatched" });
  });
});

const sheet = (data: StorableCell[][]): SpreadsheetSheet[] => [
  { name: "Other", data: [["a"]] },
  { name: "S", data },
];

describe("replacedInSheet", () => {
  it("replaces in the given cells of the given sheet only, counting them", () => {
    const sheets = sheet([
      ["a1", "a2"],
      ["b", "=SUM(A1:A2)"],
    ]);
    const done = replacedInSheet(
      sheets,
      1,
      [
        { row: 0, col: 0 },
        { row: 1, col: 1 },
      ],
      "a",
      "c",
      ANY_CASE_ANYWHERE,
    );
    assert.deepEqual(
      done.sheets,
      sheet([
        ["c1", "a2"],
        ["b", "=SUM(c1:c2)"],
      ]),
    );
    assert.equal(done.replaced, 2);
    assert.equal(done.refused, 0);
    assert.deepEqual(sheets[0], { name: "Other", data: [["a"]] });
  });

  it("counts refused formulas and leaves them as they were", () => {
    const done = replacedInSheet(
      sheet([["=SUM(A1)", "x)"]]),
      1,
      [
        { row: 0, col: 0 },
        { row: 0, col: 1 },
      ],
      ")",
      "",
      ANY_CASE_ANYWHERE,
    );
    assert.deepEqual(done.sheets, sheet([["=SUM(A1)", "x"]]));
    assert.equal(done.replaced, 1);
    assert.equal(done.refused, 1);
  });

  it("does not count a cell its replace leaves as it was", () => {
    const done = replacedInSheet(
      sheet([["CaTegory", "tent"]]),
      1,
      [
        { row: 0, col: 0 },
        { row: 0, col: 1 },
      ],
      "t",
      "T",
      ANY_CASE_ANYWHERE,
    );
    assert.deepEqual(done.sheets, sheet([["CaTegory", "TenT"]]));
    assert.equal(done.replaced, 1);
  });

  it("skips cells past the stored data, such as a spilled value, and a missing sheet", () => {
    const sheets = sheet([["=SEQUENCE(2)"]]);
    assert.deepEqual(replacedInSheet(sheets, 1, [{ row: 1, col: 0 }], "2", "3", ANY_CASE_ANYWHERE), { sheets, replaced: 0, refused: 0, locked: 0 });
    assert.deepEqual(replacedInSheet(sheets, 5, [{ row: 0, col: 0 }], "2", "3", ANY_CASE_ANYWHERE), { sheets, replaced: 0, refused: 0, locked: 0 });
  });

  it("leaves the sheets it was given as they were", () => {
    const sheets = sheet([["a"]]);
    const text = JSON.stringify(sheets);
    replacedInSheet(sheets, 1, [{ row: 0, col: 0 }], "a", "b", ANY_CASE_ANYWHERE);
    assert.equal(JSON.stringify(sheets), text);
  });
});

const CELL_KINDS: readonly ((random: Random) => StorableCell)[] = [
  (random) => generatedText(random, MAX_TEXT_LENGTH),
  (random) => ({ v: `=${generatedText(random, MAX_TEXT_LENGTH)}` }),
  (random) => Math.floor(random() * 1000),
  (random) => random() < 0.5,
  () => null,
];

describe(`find in contents and replace over generated cells (seed ${baseSeed})`, () => {
  it("finds exactly the cells whose replace is more than unmatched", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: GENERATED_TEXTS }).forEach(() => {
      const cells = Array.from({ length: 4 }, () => pick(random, CELL_KINDS)(random));
      const query = generatedText(random, 2) || "a";
      const options = { matchCase: random() < 0.5, wholeCell: random() < 0.5 };
      // The shown texts are left out: in contents, they must not count.
      const found = findMatches([["?", "?", "?", "?"]], [cells], query, options, true).map(({ col }) => col);
      const replaceable = cells.flatMap((cell, col) => (replacedCell(cell, query, "<>", options).kind === "unmatched" ? [] : [col]));
      assert.deepEqual(found, replaceable, `seed ${baseSeed}: ${JSON.stringify({ cells, query, options })}`);
    });
  });
});
