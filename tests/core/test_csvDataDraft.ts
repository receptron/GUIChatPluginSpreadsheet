import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { csvFieldValue } from "../../src/core/csvCells.js";
import { csvDataDraft, DRAFT_MAX_COLUMNS } from "../../src/core/csvDataDraft.js";
import { descriptionProblem } from "../../src/core/dataDescription/guards.js";
import type { ImportDraft } from "../../src/core/dataDescription/importData.js";
import { DESCRIPTION_SCHEMA } from "../../src/core/dataDescription/types.js";
import { pick, seededRandom, type Random } from "./seededRandom.js";

const PART = "0b7c2d4e-5f60-4a71-8b92-a3b4c5d6e7f8";
const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);
const draftOf = (text: string, name = "sales.csv"): ImportDraft | null => csvDataDraft(bytesOf(text), name, PART);

/** The one table reading of a draft. */
function tableOf(draft: ImportDraft | null): Record<string, unknown> {
  const table = draft?.parts?.[0]?.extensions["table@1"];
  assert.ok(typeof table === "object" && table !== null && !Array.isArray(table), JSON.stringify(draft));
  return Object.fromEntries(Object.entries(table));
}

/** A draft as the description `importData` would store, for the guards to judge. */
const asDescription = (draft: ImportDraft): unknown => ({
  schema: DESCRIPTION_SCHEMA,
  id: "4f1d2c3b-5a69-4788-9a0b-1c2d3e4f5a6b",
  interpretation: "6e5d4c3b-2a19-4087-b6a5-948372615041",
  describes: { sha256: "0".repeat(SHA256_HEX), bytes: 1 },
  ...draft,
});

const SHA256_HEX = 64;
const LONG_RECORDS = 200_000;
const RAGGED_ROWS = 100_000;
const LONG_FIELD = 40_000;
/** Enough empty lines to overflow a regular expression's backtracking stack. */
const MANY_EMPTY_LINES = 9_000_000;
const MAX_TYPED = 64;
const LONG_TRIALS = 2000;
const LONG_SPREAD = 40;
const LONG_PIECES = ["1", "0", "9", ".", "e", "E", "-", "+", " ", "x", "'", "="];

/** A field longer than the typed-field cut: digits with a sign and a tail that may or may not end a number, or noise. */
function longField(random: Random): string {
  const length = MAX_TYPED + 1 + Math.floor(random() * LONG_SPREAD);
  if (random() < 0.5) return Array.from({ length }, () => pick(random, LONG_PIECES)).join("");
  const sign = pick(random, ["", "-", "+", " "]);
  return `${sign}${"1".repeat(length)}${pick(random, ["", ".5", "e3", "e", ".", "x", " ", ".1.1"])}`;
}
/** Far above one pass over the fields, far below a pass per column over every record (billions of visits). */
const RAGGED_MS = 3000;
/** "月,売上\n1,2\n" in Shift_JIS: not UTF-8, so the reader falls back to Shift_JIS as the CSV import does. */
const SHIFT_JIS_CSV = Uint8Array.from([0x8c, 0x8e, 0x2c, 0x94, 0x84, 0x8f, 0xe3, 0x0a, 0x31, 0x2c, 0x32, 0x0a]);
const UTF16_BOM = [0xff, 0xfe];

describe("csvDataDraft", () => {
  it("reads a header row and each column's header, type and role, none confirmed", () => {
    const draft = draftOf("month,revenue,date\nJan,100,2024-01-31\nFeb,200.5,2024-02-29\n");
    assert.equal(draft?.format, "text/csv");
    assert.equal(draft?.title, "sales.csv");
    assert.deepEqual(tableOf(draft), {
      range: "A1:C3",
      headerRows: 1,
      csv: { delimiter: "," },
      fields: [
        { column: "A", header: "month", role: "label", type: "text" },
        { column: "B", header: "revenue", role: "value", type: "number" },
        { column: "C", header: "date", role: "time", type: "date" },
      ],
    });
  });

  it("takes the delimiter the CSV import would, and a .tsv as tab-separated", () => {
    assert.deepEqual(tableOf(draftOf("a;b\n1;2\n"))["csv"], { delimiter: ";" });
    const tsv = draftOf("a\tb\n1\t2\n", "log.TSV");
    assert.deepEqual([tsv?.format, tableOf(tsv)["csv"]], ["text/tab-separated-values", { delimiter: "\t" }]);
  });

  it("records an encoding other than UTF-8, and reads past a UTF-8 byte-order mark", () => {
    assert.deepEqual(tableOf(csvDataDraft(SHIFT_JIS_CSV, "jp.csv", PART))["csv"], { delimiter: ",", encoding: "shift_jis" });
    const utf16 = Uint8Array.from([...UTF16_BOM, ...new Uint8Array(new Uint16Array([..."a,b\n1,2\n"].map((character) => character.charCodeAt(0))).buffer)]);
    assert.deepEqual(tableOf(csvDataDraft(utf16, "w.csv", PART))["csv"], { delimiter: ",", encoding: "utf-16le" });
    const marked = tableOf(draftOf("\uFEFFname,n\nx,1\n"));
    assert.deepEqual(
      [marked["csv"], marked["fields"]],
      [
        { delimiter: "," },
        [
          { column: "A", header: "name", role: "label", type: "text" },
          { column: "B", header: "n", role: "value", type: "number" },
        ],
      ],
    );
  });

  it("takes no header when the first row is not all names over values", () => {
    const cases = ["1,2\n3,4\n", "name,city\nAnn,Oslo\n", "name,\nx,1\n", "a,b\n", "TRUE,1\nFALSE,2\n"];
    assert.deepEqual(
      cases.map((text) => tableOf(draftOf(text))["headerRows"]),
      cases.map(() => 0),
    );
    assert.deepEqual(tableOf(draftOf("1,2\n3,4\n"))["fields"], [
      { column: "A", role: "value", type: "number" },
      { column: "B", role: "value", type: "number" },
    ]);
  });

  it("gives a column of mixed or no values a label role and no type", () => {
    const fields = tableOf(draftOf("id,a,b,c\n1,1,x,\n2,hello,2,\n3,9,3,\n"))["fields"];
    assert.deepEqual(fields, [
      { column: "A", header: "id", role: "value", type: "number" },
      { column: "B", header: "a", role: "label" },
      { column: "C", header: "b", role: "label" },
      { column: "D", header: "c", role: "label" },
    ]);
  });

  it("counts records as §7 does: empty lines are not records, a short record does not narrow the table", () => {
    assert.equal(tableOf(draftOf("a,b\n\n1,2\n\n\n3\n"))["range"], "A1:B3");
    assert.equal(tableOf(draftOf('a,b\n"x\n\ny",2\n'))["range"], "A1:B2");
    assert.equal(tableOf(draftOf("a\n1,2,3\n"))["range"], "A1:C2");
    assert.deepEqual(tableOf(draftOf("\n\nx;1\ny;2\n"))["csv"], { delimiter: ";" }, "empty lines before the first record do not decide the delimiter");
  });

  it("keeps a header as written, its spaces included, and a field it only classifies trimmed", () => {
    const fields = tableOf(draftOf(" a ,a\n1,2\n"))["fields"];
    assert.deepEqual(fields, [
      { column: "A", header: " a ", role: "value", type: "number" },
      { column: "B", header: "a", role: "value", type: "number" },
    ]);
  });

  it("ignores one leading byte-order mark, as §7 does, and reads a second as text, in the split and the detection", () => {
    const table = tableOf(draftOf("\uFEFF\uFEFF\na,b\n1,2\n"));
    assert.deepEqual([table["range"], table["headerRows"]], ["A1:B3", 0]);
    const quoted = tableOf(draftOf('\uFEFF\uFEFF"a;b;c"\nx;y;z\n'));
    assert.deepEqual([quoted["csv"], quoted["range"]], [{ delimiter: ";" }, "A1:C2"]);
    assert.deepEqual(tableOf(draftOf("\uFEFF\n\na;b\n1;2\n"))["csv"], { delimiter: ";" });
    const many = tableOf(draftOf(`${"\n".repeat(MANY_EMPTY_LINES)}\r\n\na;b\n1;2\n`));
    assert.deepEqual([many["csv"], many["range"]], [{ delimiter: ";" }, "A1:B2"]);
    const carriage = tableOf(draftOf("\r\rname;count\rA;1\r"));
    assert.deepEqual([carriage["csv"], carriage["range"], carriage["headerRows"]], [{ delimiter: ";" }, "A1:B2", 1]);
    const inner = tableOf(draftOf('\n\uFEFF"a;b;c"\nx;y;z\n'));
    assert.deepEqual([inner["csv"], inner["range"]], [{ delimiter: ";" }, "A1:C2"]);
  });

  it("splits a .tsv at tabs, as the CSV import does, whatever its commas", () => {
    const table = tableOf(draftOf("Last, First\tAmount\nDoe\t42\n", "x.tsv"));
    assert.deepEqual([table["csv"], table["range"], table["headerRows"]], [{ delimiter: "\t" }, "A1:B2", 1]);
  });

  it("refuses a file wider than a sheet, before describing its columns", () => {
    assert.throws(() => draftOf(",".repeat(DRAFT_MAX_COLUMNS)), /16384/);
    assert.equal(tableOf(draftOf(",".repeat(DRAFT_MAX_COLUMNS - 1)))["range"], "A1:XFD1");
  });

  it("takes only real calendar dates as dates", () => {
    const types = [
      "2024-02-29",
      "2025-99-99",
      "2024-13-01",
      "2024-01-32",
      "2024-00-10",
      "2025-02-29",
      "2024-04-31",
      "2024-01-01 99:99",
      "2024-01-01 23:60",
    ].map((date) => {
      const fields = tableOf(draftOf(`d\n${date}\n`))["fields"];
      return Array.isArray(fields) ? fields[0] : null;
    });
    assert.deepEqual(types, [
      { column: "A", header: "d", role: "time", type: "date" },
      { column: "A", role: "label", type: "text" },
      { column: "A", role: "label", type: "text" },
      { column: "A", role: "label", type: "text" },
      { column: "A", role: "label", type: "text" },
      { column: "A", role: "label", type: "text" },
      { column: "A", role: "label", type: "text" },
      { column: "A", role: "label", type: "text" },
      { column: "A", role: "label", type: "text" },
    ]);
    assert.deepEqual(tableOf(draftOf("d\n2000-02-29 23:59:59\n"))["fields"], [{ column: "A", header: "d", role: "time", type: "date" }]);
    const early = tableOf(draftOf("0099-12-31\n0000-01-01\n0100-01-01\n"));
    assert.deepEqual([early["headerRows"], early["fields"]], [0, [{ column: "A", role: "time", type: "date" }]]);
  });

  it("reads a long file without overflowing, and a ragged one in time with what it holds", () => {
    assert.equal(tableOf(draftOf("1\n".repeat(LONG_RECORDS)))["range"], `A1:A${LONG_RECORDS}`);
    const ragged = `${",".repeat(DRAFT_MAX_COLUMNS - 1)}\n${"1\n".repeat(RAGGED_ROWS)}`;
    const started = performance.now();
    assert.equal(tableOf(draftOf(ragged))["range"], `A1:XFD${RAGGED_ROWS + 1}`);
    assert.ok(performance.now() - started < RAGGED_MS, "a pass per column over every record would take far longer");
  });

  it("reads a long field as text without the number reading's quadratic time", () => {
    const long = `${"1".repeat(LONG_FIELD)}x`;
    const started = performance.now();
    const fields = tableOf(draftOf(`a\n${long}\n`))["fields"];
    assert.ok(performance.now() - started < RAGGED_MS);
    assert.deepEqual(fields, [{ column: "A", role: "label", type: "text" }]);
    assert.deepEqual(tableOf(draftOf(`n\n1.${"0".repeat(MAX_TYPED - 2)}\n`))["fields"], [{ column: "A", header: "n", role: "value", type: "number" }]);
    const longNumber = tableOf(draftOf(`1.${"0".repeat(MAX_TYPED)}\n2\n`));
    assert.deepEqual([longNumber["headerRows"], longNumber["fields"]], [0, [{ column: "A", role: "value", type: "number" }]]);
    const blank = tableOf(draftOf('id,amount\n1,10\n2,"\n\n"\n3," "\n'))["fields"];
    assert.deepEqual(Array.isArray(blank) ? blank[1] : null, { column: "B", header: "amount", role: "label" }, "a quoted blank is a value, not a gap");
    const padded = tableOf(draftOf(`${" ".repeat(MAX_TYPED)}1\n2\n`));
    assert.deepEqual([padded["headerRows"], padded["fields"]], [0, [{ column: "A", role: "value", type: "number" }]]);
  });

  it("over generated long fields, reads a number exactly where the CSV import reads one", () => {
    const random = seededRandom(SEED);
    const misread = Array.from({ length: LONG_TRIALS }, () => longField(random)).filter((field) => {
      const fields = tableOf(draftOf(`h\n"${field.replaceAll('"', '""')}"\n`))["fields"];
      const drafted = Array.isArray(fields) && JSON.stringify(fields[0]).includes('"number"');
      return drafted !== (typeof csvFieldValue(field) === "number");
    });
    assert.deepEqual(misread, [], `seed ${SEED}`);
  });

  it("gives null for a file with no record", () => {
    assert.deepEqual(
      ["", "\n\n", "\r\n"].map((text) => draftOf(text)),
      [null, null, null],
    );
  });

  it("over generated tables, gives a draft the description guards accept, with one field per column", () => {
    const random = seededRandom(SEED);
    Array.from({ length: TRIALS }).forEach(() => checkGenerated(random));
  });
});

const SEED = Number(process.env["CSV_DRAFT_SEED"] ?? Date.now() % 1_000_000);
const TRIALS = 300;
const MAX_ROWS = 6;
const MAX_COLUMNS = 5;
const EMPTY_LINE_CHANCE = 0.2;
const DELIMITERS = [",", ";", "\t", "|"] as const;
const TOKENS = ["12", "-3.5", "Tokyo", "2024-01-02", "TRUE", "", "x y"] as const;

function generatedText(random: Random, width: number, rows: number): string {
  const tokens = width === 1 ? TOKENS.filter((token) => token !== "") : TOKENS;
  const delimiter = pick(random, DELIMITERS);
  const lines = Array.from({ length: rows }, () => Array.from({ length: width }, () => pick(random, tokens)).join(delimiter));
  return lines.flatMap((line) => (random() < EMPTY_LINE_CHANCE ? ["", line] : [line])).join("\n");
}

function checkGenerated(random: Random): void {
  const width = 1 + Math.floor(random() * MAX_COLUMNS);
  const rows = 1 + Math.floor(random() * MAX_ROWS);
  const text = generatedText(random, width, rows);
  const draft = draftOf(text);
  const where = `seed ${SEED}: ${JSON.stringify(text)}`;
  assert.ok(draft !== null, where);
  const table = tableOf(draft);
  assert.equal(table["range"], `A1:${String.fromCharCode("A".charCodeAt(0) + width - 1)}${rows}`, where);
  assert.equal(Array.isArray(table["fields"]) ? table["fields"].length : -1, width, where);
  assert.equal(descriptionProblem(asDescription(draft)), null, where);
}
