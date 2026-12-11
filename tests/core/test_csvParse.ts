// CSV and TSV text read into rows (RFC 4180, Python csv's leniency) and written back. A failing
// round trip replays with CSV_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CSV_DELIMITERS, parseCsv, type CsvDelimiter } from "../../src/core/csvParse.js";
import { detectTakenDelimiter } from "../../src/core/csvDetect.js";
import { csvField, csvText } from "../../src/core/csvWrite.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";
import { workBudget } from "./workBudget.ts";

const rows = (text: string, delimiter: CsvDelimiter = ","): string[][] => parseCsv(text, delimiter).rows;

describe("parseCsv reads RFC 4180", () => {
  it("splits records on line breaks and fields on the delimiter", () => {
    assert.deepEqual(rows("a,b,c\r\n1,2,3\r\n"), [
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });
  it("keeps a delimiter, a quote and a line break inside quotes", () => {
    assert.deepEqual(rows('"x,y","say ""hi""","two\r\nlines","\n",""\n'), [["x,y", 'say "hi"', "two\r\nlines", "\n", ""]]);
  });
  it("reads LF, CRLF and CR line ends, mixed in one text", () => {
    assert.deepEqual(rows("a\nb\r\nc\rd"), [["a"], ["b"], ["c"], ["d"]]);
  });
  it("drops a byte-order mark at the start only", () => {
    assert.deepEqual(rows("\uFEFFid,name\n1,\uFEFFx\n"), [
      ["id", "name"],
      ["1", "\uFEFFx"],
    ]);
  });
  it("reads tab-separated text with commas as data", () => {
    assert.deepEqual(rows("a\tb,c\n1\t2\n", "\t"), [
      ["a", "b,c"],
      ["1", "2"],
    ]);
  });
  it("keeps empty fields, a trailing delimiter, and spaces as written", () => {
    assert.deepEqual(rows(",a,\n b ,,\n"), [
      ["", "a", ""],
      [" b ", "", ""],
    ]);
  });
});

describe("parseCsv on loose and malformed text", () => {
  it("has no rows for an empty text, and one empty row for a lone line break", () => {
    assert.deepEqual(parseCsv("", ","), { rows: [], unclosedQuoteLine: null });
    assert.deepEqual(rows("\uFEFF"), []);
    assert.deepEqual(rows("\n"), [[]]);
    assert.deepEqual(rows("\r\n\r\n"), [[], []]);
  });
  it("reads an empty line in the middle as an empty row, and a final line break as no row", () => {
    assert.deepEqual(rows("a\n\nb\n"), [["a"], [], ["b"]]);
  });
  it("keeps ragged rows as they are", () => {
    assert.deepEqual(rows("a,b,c\n1\n1,2,3,4\n"), [["a", "b", "c"], ["1"], ["1", "2", "3", "4"]]);
  });
  it("runs an unclosed quote to the end of the text and names the line it opened on", () => {
    assert.deepEqual(parseCsv('h\nok,"b\nc,d\n', ","), { rows: [["h"], ["ok", "b\nc,d\n"]], unclosedQuoteLine: 2 });
    assert.deepEqual(parseCsv('"a""', ","), { rows: [['a"']], unclosedQuoteLine: 1 });
  });
  it("counts the lines a quoted line break spans before an unclosed quote", () => {
    assert.equal(parseCsv('"x\r\ny"\r\n"z', ",").unclosedQuoteLine, 3);
  });
  it("reads a quote inside an unquoted field as a character, and keeps text after a closing quote", () => {
    assert.deepEqual(rows('a"b,"ab"c"d",e'), [['a"b', 'abc"d"', "e"]]);
  });
  it("reads a quote after leading spaces as a character", () => {
    assert.deepEqual(rows(' "a,b"'), [[' "a', 'b"']]);
  });
  // Every search starts where the cursor stands and the cursor only moves on, so the searches read each character
  // at most once; a search again from a field's or the text's start reads them once per field or row.
  it("reads a huge field in work that grows with its length", () => {
    const LENGTH = 2_000_000;
    const big = "x".repeat(LENGTH);
    const text = `"${big}"",""${big}",${big}\n`;
    const { meter } = workBudget(text.length);
    const parsed = parseCsv(text, ",", meter).rows;
    assert.equal(parsed[0]?.[0]?.length, LENGTH * 2 + 3);
    assert.equal(parsed[0]?.[1]?.length, LENGTH);
  });

  it("reads many short fields, quotes and rows each once, and an unclosed quote's lines once more", () => {
    const REPEATS = 50_000;
    const text = 'a,"b""c",d\r\n'.repeat(REPEATS);
    const { meter } = workBudget(text.length);
    assert.equal(parseCsv(text, ",", meter).rows.length, REPEATS);
    const unclosed = `${text}"open`;
    const twice = workBudget(2 * unclosed.length);
    assert.equal(parseCsv(unclosed, ",", twice.meter).unclosedQuoteLine, REPEATS + 1);
  });
});

/** The delimiter detected with no rows skipped and no header given. */
const detectDelimiter = (text: string): CsvDelimiter => detectTakenDelimiter(text, { skipRows: 0, header: null });

describe("detectTakenDelimiter with no rows skipped", () => {
  it("picks the delimiter that splits the first record most", () => {
    assert.equal(detectDelimiter("a,b,c\n1,2,3"), ",");
    assert.equal(detectDelimiter("a\tb\tc\n"), "\t");
    assert.equal(detectDelimiter("a;b;c\n1,5;2,5;3"), ";");
    assert.equal(detectDelimiter("a|b\n"), "|");
  });
  it("ignores delimiters inside quotes and on later lines", () => {
    assert.equal(detectDelimiter('"a,b,c";d\n1,2,3,4,5'), ";");
  });
  it("falls back to a comma when nothing splits the first record", () => {
    assert.equal(detectDelimiter(""), ",");
    assert.equal(detectDelimiter("single\nx,y"), ",");
  });
  it("prefers a comma on a tie", () => {
    assert.equal(detectDelimiter("a,b\tc"), ",");
  });
});

describe("csvField and csvText", () => {
  it("quotes a field holding the delimiter, a quote or a line break, doubling its quotes", () => {
    assert.equal(csvField("plain", ","), "plain");
    assert.equal(csvField("a,b", ","), '"a,b"');
    assert.equal(csvField("a,b", "\t"), "a,b");
    assert.equal(csvField("a\tb", "\t"), '"a\tb"');
    assert.equal(csvField('say "hi"', ","), '"say ""hi"""');
    assert.equal(csvField("x\ry", ","), '"x\ry"');
    assert.equal(csvField(" padded ", ","), " padded ");
  });
  it("ends each record with CRLF and writes a lone empty field as two quotes", () => {
    assert.equal(csvText([["a", "b"], [""], ["", ""]]), 'a,b\r\n""\r\n,\r\n');
    assert.equal(csvText([]), "");
  });
});

const ALPHABET = ["a", "Z", "0", "7", " ", ",", ";", "\t", "|", '"', "\n", "\r", "\r\n", "é", "日本", "😀", "="];

const generatedField = (random: Random): string => Array.from({ length: Math.floor(random() * 5) }, () => pick(random, ALPHABET)).join("");

/** A grid of generated fields: rectangular or ragged, a row of nothing now and then. */
function generatedGrid(random: Random): string[][] {
  const width = 1 + Math.floor(random() * 5);
  return Array.from({ length: Math.floor(random() * 8) }, () => {
    const rowWidth = random() < 0.2 ? Math.floor(random() * 7) : width;
    return Array.from({ length: rowWidth }, () => generatedField(random));
  });
}

const baseSeed = Number(process.env["CSV_SEED"] ?? Date.now() % 1_000_000);
const ROUND_TRIPS = 3_000;

describe(`a grid written as CSV reads back as the same grid (seed ${baseSeed})`, () => {
  it("for every delimiter, with and without a byte-order mark", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: ROUND_TRIPS }).forEach((_, index) => {
      const grid = generatedGrid(random);
      const delimiter = pick(random, CSV_DELIMITERS);
      const text = (random() < 0.3 ? "\uFEFF" : "") + csvText(grid, delimiter);
      assert.deepEqual(parseCsv(text, delimiter), { rows: grid, unclosedQuoteLine: null }, `case ${index}: ${JSON.stringify({ grid, delimiter })}`);
    });
  });
});
