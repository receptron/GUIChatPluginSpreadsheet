// The delimiter a CSV import detects with skipRows and header: found on the first row taken, counted in records,
// so a quoted field over several lines is one row. Checked against pandas read_csv (the C engine, which counts
// records). Regenerate the fixture with
// `uv run --isolated --no-project --with pandas==3.0.5 python -I tests/tools/generate_csv_detect_reference.py && yarn format`.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { detectTakenDelimiter, firstTakenWidth, type DetectOptions } from "../../src/core/csvDetect.js";
import { CSV_DELIMITERS, parseCommentedCsv, type CsvDelimiter } from "../../src/core/csvParse.js";
import { csvRowsTaken } from "../../src/core/csvRowsTaken.js";
import { sheetsFromCsv } from "../../src/core/csvImport.js";
import { isRecord } from "../../src/engine/guards.js";
import { forTrials, pick, type Random } from "../engine/seededRandom.js";

const DETECT_SEED = Number(process.env["CSV_DETECT_SEED"] ?? 1575);
const DETECT_TRIALS = 2000;
const MAX_LINES = 6;
const MAX_FIELDS = 4;
const MAX_PIECES = 3;
const MAX_SKIPPED = 4;
const MAX_HEADER = 4;
const QUOTED_SHARE = 0.4;
const NO_HEADER_SHARE = 0.4;
const FINAL_BREAK_SHARE = 0.5;

const NONE: DetectOptions = { skipRows: 0, header: null };
const ISSUE_TEXT = '"t\nx,y,z"\nx;y\n1;2\n';

describe("detectTakenDelimiter counts records, not lines", () => {
  it("skips a quoted field over several lines as one row, for header and for skipRows", () => {
    assert.equal(detectTakenDelimiter(ISSUE_TEXT, { skipRows: 0, header: 2 }), ";");
    assert.equal(detectTakenDelimiter(ISSUE_TEXT, { skipRows: 1, header: null }), ";");
    assert.equal(detectTakenDelimiter('"a\r\nb\rc";x|y\r\np|q\r\n', { skipRows: 1, header: null }), "|");
    assert.equal(detectTakenDelimiter('"a\r\nb\rc";x|y\r\np|q\r\n', { skipRows: 0, header: null }), ";");
  });
  it("judges each delimiter on the row it would take itself", () => {
    // Split by ";" the quote opens a field and the first record runs over two lines; split by "," it does not.
    const text = 'a;"b\nc,d,e,f"\nx;y\n';
    assert.equal(firstTakenWidth(text, ";", { skipRows: 1, header: null }), 2);
    assert.equal(firstTakenWidth(text, ",", { skipRows: 1, header: null }), 4);
    assert.equal(detectTakenDelimiter(text, { skipRows: 1, header: null }), ",");
  });
  it("skips comment lines after the rows skipped, and counts the rows above the header without them", () => {
    assert.equal(detectTakenDelimiter('# a,b,c\n"t\nu"\nx;y\n', { skipRows: 0, header: 2, comment: "#" }), ";");
    assert.equal(detectTakenDelimiter('"t\n# u"\n# a,b\nx|y\n', { skipRows: 1, header: null, comment: "#" }), "|");
  });
  it("is a comma when the text ends before the row taken, is empty, or that row is empty", () => {
    assert.equal(detectTakenDelimiter("", NONE), ",");
    assert.equal(detectTakenDelimiter("a;b\n", { skipRows: 1, header: null }), ",");
    assert.equal(detectTakenDelimiter('"a;b\nc;d', { skipRows: 1, header: null }), ",");
    assert.equal(detectTakenDelimiter("a;b\n\nc;d\n", { skipRows: 1, header: null }), ",");
    assert.equal(firstTakenWidth("a;b\n", ";", { skipRows: 0, header: 3 }), 0);
  });
  it("reads a text with an unclosed quote as one record to its end", () => {
    assert.equal(firstTakenWidth('"a\nb;c\nd;e', ";", NONE), 1);
    assert.equal(detectTakenDelimiter('t\n"a\nb;c\nd;e', { skipRows: 1, header: null }), ",");
  });
  it("reads past a byte order mark", () => {
    assert.equal(detectTakenDelimiter("﻿a|b\n", NONE), "|");
    assert.equal(detectTakenDelimiter('﻿"t\nu"\na|b\n', { skipRows: 1, header: null }), "|");
  });
});

interface DetectCase {
  text: string;
  options: DetectOptions;
  widths: number[];
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function detectCases(): DetectCase[] {
  const recorded: unknown = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/csv/pandas_detect.json"), "utf8"));
  assert.ok(isRecord(recorded) && Array.isArray(recorded["cases"]) && recorded["cases"].length > 0);
  return recorded["cases"].map((entry: unknown) => {
    assert.ok(isRecord(entry) && typeof entry["text"] === "string" && isCount(entry["skipRows"]));
    const { header, comment, widths } = entry;
    assert.ok((header === null || isCount(header)) && (comment === null || typeof comment === "string"));
    assert.ok(Array.isArray(widths) && widths.length === CSV_DELIMITERS.length && widths.every(isCount));
    return { text: entry["text"], options: { skipRows: entry["skipRows"], header, comment }, widths };
  });
}

/** The delimiter whose width is the largest, the earlier one on a tie. */
const widest = (widths: readonly number[]): CsvDelimiter => CSV_DELIMITERS[widths.indexOf(Math.max(...widths))] ?? CSV_DELIMITERS[0];

describe("detectTakenDelimiter against pandas read_csv", () => {
  const cases = detectCases();
  it(`takes, for each delimiter, the row pandas takes with it (${cases.length} texts)`, () => {
    cases.forEach(({ text, options, widths }) => {
      const ours = CSV_DELIMITERS.map((delimiter) => firstTakenWidth(text, delimiter, options));
      assert.deepEqual(ours, widths, JSON.stringify({ text, options }));
    });
  });
  it("detects the delimiter that splits that row into the most fields", () => {
    cases.forEach(({ text, options, widths }) => assert.equal(detectTakenDelimiter(text, options), widest(widths), JSON.stringify({ text, options })));
  });
  it("loads the issue's text with the semicolon through the import", async () => {
    const { sheets, note } = await sheetsFromCsv([{ name: "S", csv: { text: ISSUE_TEXT, header: 2 } }], null);
    assert.match(note, /semicolon-separated/);
    assert.deepEqual(sheets, [
      {
        name: "S",
        data: [
          [{ v: "x" }, { v: "y" }],
          [{ v: 1 }, { v: 2 }],
        ],
      },
    ]);
  });
});

const PIECES = ["a", "1", "x y", ",", ";", "\t", "|", '"', '""', "\n", "\r\n", "\r", "#", "é"];
const COMMENTS = [null, null, "#", ";"];

function generatedField(random: Random): string {
  const body = Array.from({ length: Math.floor(random() * MAX_PIECES) }, () => pick(random, PIECES)).join("");
  return random() < QUOTED_SHARE ? `"${body}"` : body.replace(/[\r\n]/g, "");
}

function generatedText(random: Random): string {
  const lines = Array.from({ length: 1 + Math.floor(random() * MAX_LINES) }, () => {
    const delimiter = pick(random, CSV_DELIMITERS);
    return Array.from({ length: 1 + Math.floor(random() * MAX_FIELDS) }, () => generatedField(random)).join(delimiter);
  });
  return lines.join(pick(random, ["\n", "\r\n", "\r"])) + (random() < FINAL_BREAK_SHARE ? "\n" : "");
}

function generatedOptions(random: Random): DetectOptions {
  const header = random() < NO_HEADER_SHARE ? null : 1 + Math.floor(random() * MAX_HEADER);
  return { skipRows: Math.floor(random() * MAX_SKIPPED), header, comment: pick(random, COMMENTS) };
}

describe(`detectTakenDelimiter over generated texts with quoted fields over several lines (seed ${DETECT_SEED}; rerun with CSV_DETECT_SEED)`, () => {
  it("picks the delimiter whose own first row taken by the import is the widest, the earlier one on a tie", () => {
    forTrials(DETECT_SEED, DETECT_TRIALS, (random) => {
      const [text, options] = [generatedText(random), generatedOptions(random)];
      const widths = CSV_DELIMITERS.map((delimiter) => {
        const taken = csvRowsTaken(parseCommentedCsv(text, delimiter, options.comment ?? null), { ...options, skipFooter: 0 });
        return taken.rows[0]?.length ?? 0;
      });
      assert.equal(detectTakenDelimiter(text, options), widest(widths), `seed ${DETECT_SEED}: ${JSON.stringify({ text, options })}`);
    });
  });
});
