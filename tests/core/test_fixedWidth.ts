// Fixed-width text through a csv sheet's `fwf`: generated texts read as pandas 3.1.2 read_fwf reads them
// (fixtures/fixed-width, from tests/tools/generate_fixed_width_reference.py), the rules in both directions, and the
// columns inferred on generated lines. Rerun the generated lines with FIXED_WIDTH_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fixedWidthFields, fixedWidthLines, fixedWidthRows, inferredSpans, type ColumnSpan } from "../../src/core/fixedWidth.ts";
import { DEFAULT_INFER_ROWS, fixedWidthLayoutOf } from "../../src/core/fixedWidthOptions.ts";
import { fixedWidthRead, fixedWidthTaken } from "../../src/core/fixedWidthRead.ts";
import { sheetsFromCsv } from "../../src/core/csvImport.ts";
import { isRecord } from "../../src/engine/guards.ts";
import { forTrials, type Random } from "../engine/seededRandom.ts";

interface FwfCase {
  text: string;
  fwf: Record<string, unknown>;
  skipRows: number;
  skipFooter: number;
  comment: string | null;
  error?: string;
  rows: string[][];
}

const isFwfCase = (value: unknown): value is FwfCase =>
  isRecord(value) && typeof value["text"] === "string" && isRecord(value["fwf"]) && Array.isArray(value["rows"]);

const fixture: unknown = JSON.parse(readFileSync(new URL("./fixtures/fixed-width/pandas_read_fwf.json", import.meta.url), "utf8"));
const CASES = isRecord(fixture) && Array.isArray(fixture["cases"]) ? fixture["cases"].filter(isFwfCase) : [];

/** The rows a case's text gives through the reader, none when its columns cannot be inferred. */
function rowsRead(entry: FwfCase): string[][] {
  const layout = fixedWidthLayoutOf(entry.fwf);
  if (layout === null) throw new Error("the fixture gives fwf");
  try {
    const read = fixedWidthRead(entry.text, layout, { skipRows: entry.skipRows, comment: entry.comment });
    return fixedWidthTaken(read, { skipRows: entry.skipRows, header: null, skipFooter: entry.skipFooter }).rows;
  } catch {
    return [];
  }
}

describe("fixed-width texts read as pandas read_fwf reads them", () => {
  it("gives every field of every text pandas reads, and no rows for one with nothing to parse", () => {
    const read = CASES.filter((entry) => entry.error !== "ParserError");
    assert.ok(read.length > CASES.length / 2, "most generated texts are read");
    read.forEach((entry, index) => assert.deepEqual(rowsRead(entry), entry.rows, `case ${index}: ${JSON.stringify(entry)}`));
  });
});

describe("fixedWidthLayoutOf", () => {
  it("reads colspecs, widths and infer, inferring by default", () => {
    assert.equal(fixedWidthLayoutOf(undefined), null);
    assert.deepEqual(
      fixedWidthLayoutOf({
        colspecs: [
          [0, 8],
          [8, null],
        ],
      }),
      {
        kind: "given",
        spans: [
          [0, 8],
          [8, null],
        ],
      },
    );
    assert.deepEqual(fixedWidthLayoutOf({ widths: [8, 12, 1] }), {
      kind: "given",
      spans: [
        [0, 8],
        [8, 20],
        [20, 21],
      ],
    });
    assert.deepEqual(fixedWidthLayoutOf({}), { kind: "inferred", inferRows: DEFAULT_INFER_ROWS });
    assert.deepEqual(fixedWidthLayoutOf({ colspecs: "infer", inferRows: 3 }), { kind: "inferred", inferRows: 3 });
  });
  it("refuses every other shape, saying what it takes", () => {
    const problems: [unknown, RegExp][] = [
      ["infer", /csv\.fwf must be \{ "colspecs"/],
      [{ colspecs: [[0, 8]], widths: [8] }, /takes colspecs or widths, not both/],
      [{ delimiter: "," }, /takes colspecs, widths and inferRows, not "delimiter"/],
      [{ colspecs: [] }, /colspecs must be a list of 1 to 16384 spans/],
      [{ colspecs: "auto" }, /colspecs must be a list/],
      [{ colspecs: [[3, 3]] }, /entry 1 is a list; each is \[from, to\]/],
      [
        {
          colspecs: [
            [0, 2],
            [-1, 2],
          ],
        },
        /entry 2 is a list/,
      ],
      [{ colspecs: [[0.5, 2]] }, /entry 1 is a list/],
      [{ colspecs: [[0]] }, /entry 1 is a list/],
      [{ colspecs: [5] }, /entry 1 is the number 5/],
      [{ widths: [8, 0] }, /widths must be whole numbers of at least 1/],
      [{ widths: "8" }, /widths must be a list/],
      [{ colspecs: [[0, 1]], inferRows: 2 }, /inferRows applies only when the columns are inferred/],
      [{ inferRows: 0 }, /inferRows must be a whole number of at least 1/],
    ];
    problems.forEach(([fwf, problem]) => assert.throws(() => fixedWidthLayoutOf(fwf), problem, JSON.stringify(fwf)));
  });
});

describe("fixed-width fields", () => {
  it("cuts each span by code point and strips spaces, tabs and line breaks", () => {
    assert.deepEqual(
      fixedWidthFields(
        " 😀ab\t c  ",
        [
          [0, 3],
          [3, null],
        ],
        null,
      ),
      ["😀a", "b\t c"],
    );
    assert.deepEqual(
      fixedWidthFields(
        "ab",
        [
          [1, 9],
          [5, 7],
        ],
        null,
      ),
      ["b", ""],
    );
    assert.deepEqual(fixedWidthFields("　x　", [[0, 3]], null), ["　x　"]);
  });
  it("cuts the first field holding the comment there and empties the rest", () => {
    assert.deepEqual(
      fixedWidthFields(
        "x 1#2 3",
        [
          [0, 1],
          [2, 5],
          [6, 7],
        ],
        "#",
      ),
      ["x", "1", ""],
    );
    assert.deepEqual(
      fixedWidthFields(
        "x#y",
        [
          [0, 1],
          [2, 3],
        ],
        "#",
      ),
      ["x", "y"],
    );
    assert.deepEqual(
      fixedWidthFields(
        "#x 1",
        [
          [0, 2],
          [3, 4],
        ],
        "#",
      ),
      ["", ""],
    );
  });
  it("splits lines at any line end, drops a final one and a byte-order mark, and lists rows with no field", () => {
    assert.deepEqual(fixedWidthLines("﻿a\r\nb\rc\n"), ["a", "b", "c"]);
    assert.deepEqual(fixedWidthLines(""), []);
    assert.deepEqual(
      fixedWidthRows(
        "a  b\n   \n　\nc  d",
        [
          [0, 1],
          [3, 4],
        ],
        null,
      ),
      {
        rows: [
          ["a", "b"],
          ["", ""],
          ["　", ""],
          ["c", "d"],
        ],
        emptyRows: [1, 2],
      },
    );
  });
  it("counts skipFooter in the file's last lines, empty ones too, and skipRows before empty rows are left out", () => {
    const read = fixedWidthRead("h\n\na\nb\n\n", { kind: "given", spans: [[0, 1]] }, { skipRows: 1, comment: null });
    assert.deepEqual(fixedWidthTaken(read, { skipRows: 1, header: null, skipFooter: 2 }), { rows: [["a"]], fileRows: [3], commentLines: 1, footerRows: 1 });
    assert.deepEqual(fixedWidthTaken(read, { skipRows: 1, header: 2, skipFooter: 0 }).rows, [["b"]]);
  });
  it("infers the runs of characters other than padding, from the lines after those skipped", () => {
    assert.deepEqual(inferredSpans(["id  name", "1   Bob Ray", "# x"], "#"), [
      [0, 2],
      [4, 11],
    ]);
    assert.deepEqual(inferredSpans(["id  nam", "1   Bob Ray"], null), [
      [0, 2],
      [4, 7],
      [8, 11],
    ]);
    assert.deepEqual(inferredSpans(["a\tb", "😀  c"], null), [
      [0, 1],
      [2, 4],
    ]);
    assert.deepEqual(inferredSpans(["   ", ""], null), []);
    assert.throws(() => fixedWidthRead("x\n", { kind: "inferred", inferRows: 5 }, { skipRows: 1, comment: null }), /found no lines to infer the columns from/);
    assert.throws(() => fixedWidthRead(" \n", { kind: "inferred", inferRows: 5 }, { skipRows: 0, comment: null }), /found no columns in the first 1 lines/);
  });
});

const STATEMENT = "date      payee        amount\n2024-01-05ACME Corp.   1,200.50\n\n2024-01-09Café 😀        -35\n";

const loaded = async (csv: Record<string, unknown>): Promise<{ data: unknown; note: string }> => {
  const { sheets, note } = await sheetsFromCsv([{ name: "Stmt", csv }], null);
  const [sheet] = sheets;
  return { data: isRecord(sheet) ? sheet["data"] : undefined, note };
};

describe("a csv sheet with fwf", () => {
  it("loads the issue's statement with colspecs, reading numbers as delimited text is read", async () => {
    const { data, note } = await loaded({
      text: STATEMENT,
      fwf: {
        colspecs: [
          [0, 10],
          [10, 23],
          [23, 32],
        ],
      },
      thousands: ",",
    });
    assert.deepEqual(data, [
      [{ v: "date" }, { v: "payee" }, { v: "amount" }],
      [{ v: "2024-01-05" }, { v: "ACME Corp." }, { v: 1200.5 }],
      [{ v: "2024-01-09" }, { v: "Café 😀" }, { v: -35 }],
    ]);
    assert.match(
      note,
      /^ Sheet "Stmt" was loaded from fixed-width text \(columns at characters \[\[0,10\],\[10,23\],\[23,32\]\], counted from 0\): 3 rows, 3 columns, row 1 as written\. 1 line with no field was left out\./,
    );
  });
  it("infers the columns when none are given, and says from how many lines", async () => {
    const { note } = await loaded({ text: "a  b\nc  d\n", fwf: {}, header: 1 });
    assert.match(note, /columns at characters \[\[0,1\],\[3,4\]\], counted from 0, inferred from its first 2 lines\): 2 rows, 2 columns, row 1 is the header/);
  });
  it("refuses a delimiter beside fwf, and an fwf it cannot read, naming the sheet", async () => {
    await assert.rejects(loaded({ text: "a", fwf: {}, delimiter: "," }), /^Error: Sheet "Stmt": csv\.delimiter does not apply with csv\.fwf/);
    await assert.rejects(loaded({ text: "a", fwf: { widths: [] } }), /^Error: Sheet "Stmt": csv\.fwf\.widths must be a list/);
    await assert.rejects(loaded({ text: "", fwf: {} }), /^Error: Sheet "Stmt": csv\.fwf found no lines/);
    assert.match((await loaded({ text: "", fwf: { widths: [2] } })).note, /0 rows, 0 columns, row 1 as written\. The text was empty\./);
  });
});

const FIXED_WIDTH_SEED = Number(process.env["FIXED_WIDTH_SEED"] ?? Date.now() % 1_000_000);
const LINE_TRIALS = 500;
const PADDING = new Set([" ", "\t"]);
const CHARACTERS = [" ", " ", " ", "\t", "a", "7", "😀", "東", "#"];

const generatedLine = (random: Random): string =>
  Array.from({ length: Math.floor(random() * 12) }, () => CHARACTERS[Math.floor(random() * CHARACTERS.length)] ?? " ").join("");

/** Whether position `index` of `characters` is padding or past its end. */
const isClear = (characters: readonly string[], index: number): boolean => index < 0 || PADDING.has(characters[index] ?? " ");

describe(`columns inferred from generated lines (seed ${FIXED_WIDTH_SEED})`, () => {
  it("cover every character but padding, mark each position inside, and are bounded by padding in every line", () => {
    console.log(`FIXED_WIDTH_SEED=${FIXED_WIDTH_SEED}`);
    forTrials(FIXED_WIDTH_SEED, LINE_TRIALS, (random) => {
      const lines = Array.from({ length: 1 + Math.floor(random() * 4) }, () => generatedLine(random));
      const spans: ColumnSpan[] = inferredSpans(lines, null);
      const context = `seed ${FIXED_WIDTH_SEED}: ${JSON.stringify(lines)} -> ${JSON.stringify(spans)}`;
      const lineCharacters = lines.map((line) => Array.from(line));
      const isCovered = (index: number): boolean => spans.some(([from, to]) => from <= index && index < (to ?? Infinity));
      lineCharacters.forEach((characters) => {
        characters.forEach((character, index) => assert.ok(PADDING.has(character) || isCovered(index), context));
        spans.forEach(([from, to]) => assert.ok(isClear(characters, from - 1) && isClear(characters, to ?? 0), context));
      });
      spans.forEach(([from, to]) =>
        Array.from({ length: (to ?? from) - from }, (_, offset) => from + offset).forEach((index) =>
          assert.ok(
            lineCharacters.some((characters) => !isClear(characters, index)),
            context,
          ),
        ),
      );
    });
  });
});
