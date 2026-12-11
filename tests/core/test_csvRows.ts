// CSV rows with too many or too few fields, comment lines and a footer (`csv: { comment, skipFooter }`): texts
// pandas read_csv read, the rules behind them, and the load note naming the rows.
// Regenerate the fixture with `uv run --with pandas==3.0.5 python3 -I tests/tools/generate_csv_rows_reference.py && yarn format`.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { sheetsFromCsv } from "../../src/core/csvImport.js";
import { csvOptionsOf } from "../../src/core/csvOptions.js";
import { detectTakenDelimiter } from "../../src/core/csvDetect.js";
import { parseCommentedCsv, type CsvDelimiter } from "../../src/core/csvParse.js";
import { csvRowsTaken } from "../../src/core/csvRowsTaken.js";
import { fieldCountMismatches, fieldCountSaid, MAX_NAMED_ROWS } from "../../src/core/csvFieldCounts.js";
import { isRecord } from "../../src/engine/guards.js";
import { workBudget, generatedTexts } from "./workBudget.ts";
import { seededRandom } from "../engine/seededRandom.js";

const ROWS_SEED = Number(process.env["CSV_ROWS_SEED"] ?? 1537);
const ROWS_TRIALS = 300;

interface RowsCase {
  name: string;
  text: string;
  csv: Record<string, unknown>;
  values: (string | null)[][];
  firstBadRow: number | null;
}

const isDelimiter = (value: unknown): value is CsvDelimiter => value === "," || value === "\t";
const isTextOrNull = (value: unknown): value is string | null => value === null || typeof value === "string";

function rowsCases(): RowsCase[] {
  const recorded: unknown = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/csv/pandas_rows.json"), "utf8"));
  assert.ok(isRecord(recorded) && Array.isArray(recorded["cases"]) && recorded["cases"].length > 0);
  return recorded["cases"].map((entry: unknown) => {
    assert.ok(isRecord(entry) && typeof entry["name"] === "string" && typeof entry["text"] === "string" && isRecord(entry["csv"]));
    const { values, firstBadRow } = entry;
    assert.ok(Array.isArray(values) && values.every((row) => Array.isArray(row) && row.every(isTextOrNull)));
    assert.ok(firstBadRow === null || typeof firstBadRow === "number");
    return { name: entry["name"], text: entry["text"], csv: entry["csv"], values, firstBadRow };
  });
}

/** A loaded cell as pandas' text reads it (dtype=object): a number written back, an empty cell null. */
function asPandasText(cell: unknown): string | null {
  if (!isRecord(cell)) return null;
  return String(cell["v"]);
}

/** The data rows a case loads, without those with too many fields, as pandas keeps them; and the rows named. */
async function loadedLikePandas(entry: RowsCase): Promise<{ values: (string | null)[][]; tooMany: number[] }> {
  const delimiter = entry.csv["delimiter"];
  assert.ok(isDelimiter(delimiter));
  const options = csvOptionsOf(entry.csv);
  const taken = csvRowsTaken(parseCommentedCsv(entry.text, delimiter, options.comment), options);
  const width = taken.rows[0]?.length ?? 0;
  const tooMany = fieldCountMismatches(taken, taken.rows.length).filter((row) => row.fields > width);
  const { sheets } = await sheetsFromCsv([{ name: "S", csv: { text: entry.text, ...entry.csv } }], null);
  const [sheet] = sheets;
  assert.ok(isRecord(sheet) && Array.isArray(sheet["data"]));
  const skipped = new Set(tooMany.map((row) => row.fileRow));
  const header = options.header === null ? 0 : 1;
  const values = sheet["data"]
    .map((row: unknown, index) => ({ row, fileRow: taken.fileRows[index] ?? 0 }))
    .slice(header)
    .filter(({ fileRow }) => !skipped.has(fileRow))
    .map(({ row }) => Array.from({ length: width }, (_, column) => asPandasText(Array.isArray(row) ? row[column] : null)));
  return { values, tooMany: tooMany.map((row) => row.fileRow) };
}

describe("CSV rows as pandas read_csv reads them", () => {
  const cases = rowsCases();
  it("keeps the rows pandas keeps, and names first the row pandas names", async () => {
    await Promise.all(
      cases.map(async (entry) => {
        const { values, tooMany } = await loadedLikePandas(entry);
        assert.deepEqual(values, entry.values, entry.name);
        assert.equal(tooMany[0] ?? null, entry.firstBadRow, entry.name);
      }),
    );
  });
  it("covers comments, footers and rows with the wrong count", () => {
    assert.ok(cases.some((entry) => entry.firstBadRow !== null));
    assert.ok(cases.some((entry) => entry.csv["skipFooter"] !== undefined && entry.csv["comment"] !== undefined));
    assert.ok(cases.some((entry) => entry.csv["header"] === 2 && entry.csv["comment"] !== undefined));
  });
});

const parsed = (text: string, comment: string | null = "#", delimiter: CsvDelimiter = ","): ReturnType<typeof parseCommentedCsv> =>
  parseCommentedCsv(text, delimiter, comment);

describe("parseCommentedCsv", () => {
  it("leaves out a line starting with the comment character as an empty row it lists", () => {
    assert.deepEqual(parsed("# top\na,b\n#x,2\n1,2"), { rows: [[], ["a", "b"], [], ["1", "2"]], unclosedQuoteLine: null, commentRows: [0, 2] });
  });
  it("ends a line's fields at the comment character outside quotes, as pandas' C engine does", () => {
    assert.deepEqual(parsed("a,b,c\n1,x#y,3\n4,5,6#n\n").rows, [
      ["a", "b", "c"],
      ["1", "x"],
      ["4", "5", "6"],
    ]);
    assert.deepEqual(parsed("1,#x\n").rows, [["1", ""]]);
  });
  it("keeps the comment character inside quotes and after a closing quote", () => {
    assert.deepEqual(parsed('1,"x#y"\n2,"x"#y\n').rows, [
      ["1", "x#y"],
      ["2", "x#y"],
    ]);
  });
  it("keeps a line indented before the comment character, and reads a quote over lines as one row", () => {
    assert.deepEqual(parsed('  # c\n"a\n#b",1\n').rows, [["  "], ["a\n#b", "1"]]);
  });
  it("takes any one character, a letter or a regular-expression symbol included", () => {
    assert.deepEqual(parsed("1d2\n", "d").rows, [["1"]]);
    assert.deepEqual(parsed("1\\2\n\\x\n", "\\").rows, [["1"], []]);
    assert.deepEqual(parsed("a^b\tc\n", "^", "\t").rows, [["a"]]);
  });
  it("reads as parseCsv does without a comment character", () => {
    assert.deepEqual(parsed("#a,b\n1\n", null).rows, [["#a", "b"], ["1"]]);
  });
  it("tells the meter of every character of a comment line and of a comment ending a line", () => {
    [
      ["#x\n", 3],
      ["a#x\n", 4],
      ["#\n#\n", 4],
    ].forEach(([text, steps]) => {
      const budget = workBudget(Number.MAX_SAFE_INTEGER);
      parseCommentedCsv(String(text), ",", "#", budget.meter);
      assert.equal(budget.used(), steps, JSON.stringify(text));
    });
  });
  it("reads each character once, comments included (quotes closed: an unclosed one also counts its lines)", () => {
    generatedTexts(1537, ["#", "a", ",", '"x"', '"#"', "\n", "\r", "x#"], 200, 60).forEach((text) => {
      const { meter } = workBudget(text.length + 1);
      parseCommentedCsv(text, ",", "#", meter);
    });
  });
});

const options = (extra: Record<string, unknown>): ReturnType<typeof csvOptionsOf> => csvOptionsOf(extra);

describe("csvRowsTaken", () => {
  it("numbers rows by the file's records, skipped, blank and comment lines counted", () => {
    const taken = csvRowsTaken(parsed('t\na,b\n\n# c\n1,"x\ny"\n2,3,4\n'), options({ skipRows: 1, header: 1, comment: "#" }));
    assert.deepEqual(taken.fileRows, [2, 3, 5, 6]);
    assert.equal(taken.commentLines, 1);
  });
  it("skips rows before leaving out comment lines, and counts the header after", () => {
    assert.deepEqual(csvRowsTaken(parsed("# top\nx,y\na,b\n1,2"), options({ skipRows: 1, comment: "#", header: 1 })).rows[0], ["x", "y"]);
    assert.deepEqual(csvRowsTaken(parsed("# top\nx,y\na,b\n1,2"), options({ comment: "#", header: 2 })).rows[0], ["a", "b"]);
    assert.equal(csvRowsTaken(parsed("# top\nx,y\n"), options({ skipRows: 1, comment: "#" })).commentLines, 0);
  });
  it("leaves out the footer after the empty and comment lines that end the file, never the header", () => {
    const taken = csvRowsTaken(parsed("a,b\n1,2\n3,4\nTotal,7\n\n# end\n\n"), options({ header: 1, comment: "#", skipFooter: 1 }));
    assert.deepEqual(taken.rows, [
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
    assert.equal(taken.footerRows, 1);
    assert.deepEqual(csvRowsTaken(parsed("a,b\n1,2\n"), options({ header: 1, skipFooter: 9 })).rows, [["a", "b"]]);
    assert.deepEqual(csvRowsTaken(parsed("1,2\n"), options({ skipFooter: 9 })).rows, []);
  });
  it("without comment and skipFooter, takes the rows after skipRows and those above the header, numbered in order", () => {
    const random = seededRandom(ROWS_SEED);
    generatedTexts(ROWS_SEED, ["a", ",", '"', "\n", "\r\n", "#", ""], ROWS_TRIALS, 30).forEach((text) => {
      const asked = { skipRows: Math.floor(random() * 3), header: random() < 0.5 ? null : 1 + Math.floor(random() * 2) };
      const rows = parsed(text, null).rows;
      const leftOut = asked.skipRows + (asked.header ?? 1) - 1;
      const taken = csvRowsTaken(parsed(text, null), options(asked.header === null ? { skipRows: asked.skipRows } : asked));
      assert.deepEqual(taken.rows, rows.slice(leftOut), `seed ${ROWS_SEED}: ${JSON.stringify(text)}`);
      assert.deepEqual(
        taken.fileRows,
        taken.rows.map((_, index) => leftOut + index + 1),
      );
    });
  });
  it("takes every row, empty ones included, without the options", () => {
    assert.deepEqual(csvRowsTaken(parsed("a\n\n#b\n", null), options({})).rows, [["a"], [], ["#b"]]);
  });
});

describe("fieldCountMismatches and fieldCountSaid", () => {
  const taken = { rows: [["a", "b", "c"], ["1", "2", "3", "4"], [], ["1"], ["1", "2", "3"]], fileRows: [2, 4, 5, 6, 7] };
  it("lists the rows with another count than row 1, empty rows aside, within the rows loaded", () => {
    assert.deepEqual(fieldCountMismatches(taken, taken.rows.length), [
      { fileRow: 4, fields: 4 },
      { fileRow: 6, fields: 1 },
    ]);
    assert.deepEqual(fieldCountMismatches(taken, 2), [{ fileRow: 4, fields: 4 }]);
    assert.deepEqual(fieldCountMismatches({ rows: [], fileRows: [] }, 0), []);
  });
  it("names one row as the issue asks, several with a count, and many cut short", () => {
    assert.match(
      fieldCountSaid([{ fileRow: 4, fields: 4 }], 3, true),
      /^ Row 4 of the file has 4 fields where the header has 3\. They were loaded as they are/,
    );
    assert.match(fieldCountSaid([{ fileRow: 2, fields: 1 }], 3, false), /^ Row 2 of the file has 1 field where the first row has 3\./);
    assert.match(
      fieldCountSaid(fieldCountMismatches(taken, 9), 3, true),
      /^ 2 rows of the file do not have the 3 fields the header has: row 4 has 4, row 6 has 1\./,
    );
    const many = Array.from({ length: MAX_NAMED_ROWS + 2 }, (_, index) => ({ fileRow: index + 2, fields: 1 }));
    assert.match(fieldCountSaid(many, 2, true), /row 6 has 1, and 2 more\./);
    assert.equal(fieldCountSaid([], 3, true), "");
  });
});

describe("csv.comment and csv.skipFooter as options", () => {
  it("takes one character and a whole number", () => {
    assert.deepEqual([csvOptionsOf({ comment: "#", skipFooter: 2 }).comment, csvOptionsOf({ comment: "#", skipFooter: 2 }).skipFooter], ["#", 2]);
    assert.equal(csvOptionsOf({ comment: null }).comment, null);
  });
  it("refuses another comment or footer", () => {
    ["", "##", '"', "\n", "\r", 3].forEach((comment) => assert.throws(() => csvOptionsOf({ comment }), /csv\.comment must be one character/));
    [-1, 1.5, "1", null].forEach((skipFooter) => assert.throws(() => csvOptionsOf({ skipFooter }), /csv\.skipFooter must be a whole number of at least 0/));
  });
  it("refuses a comment character that is the delimiter, given or detected", async () => {
    await assert.rejects(
      sheetsFromCsv([{ name: "S", csv: { text: "a;b\n1;2", comment: ";" } }], null),
      /^Error: Sheet "S": csv\.comment must differ from the delimiter$/,
    );
    await assert.rejects(sheetsFromCsv([{ name: "S", csv: { text: "a,b", delimiter: ",", comment: "," } }], null), /must differ/);
  });
  it("detects the delimiter on the first row up to its comment", async () => {
    const { sheets, note } = await sheetsFromCsv([{ name: "S", csv: { text: "a;b#x,y\n1;2#z,w\n", comment: "#" } }], null);
    assert.match(note, /semicolon-separated/);
    const [sheet] = sheets;
    assert.ok(isRecord(sheet) && Array.isArray(sheet["data"]));
    assert.deepEqual(
      sheet["data"].map((row: unknown) => (Array.isArray(row) ? row.map(asPandasText) : [])),
      [
        ["a", "b"],
        ["1", "2"],
      ],
    );
  });
  it("detects the delimiter past comment lines above the header", () => {
    assert.equal(detectTakenDelimiter("t\n# a,b,c\nx;y\n", { skipRows: 1, header: 1, comment: "#" }), ";");
    assert.equal(detectTakenDelimiter("# a\nn\n# b\nx;y\n", { skipRows: 0, header: 2, comment: "#" }), ";");
    assert.equal(detectTakenDelimiter("# a;b;c\n", { skipRows: 0, header: 1, comment: "#" }), ",");
    assert.equal(detectTakenDelimiter("\uFEFF# a,b\nx;y", { skipRows: 0, header: 1, comment: "#" }), ";");
  });
});

describe("the load note", () => {
  const text = 'Report generated 2025-01-01\nid,name,amt\n1,a,10\n2,b,20,EXTRA\n# comment line\n3,c\n4,"d, inc",40\nTotal,,70\n';
  it("names the issue's rows and what was left out, and loads the rows pandas keeps", async () => {
    const { sheets, note } = await sheetsFromCsv([{ name: "S", csv: { text, skipRows: 1, header: 1, comment: "#", skipFooter: 1 } }], null);
    assert.match(note, /row 1 is the header \(row 2 of the file\)/);
    assert.match(note, / 1 comment line and the last 1 row \(csv\.skipFooter\) were left out\./);
    assert.match(note, / 2 rows of the file do not have the 3 fields the header has: row 4 has 4, row 6 has 2\./);
    const [sheet] = sheets;
    assert.ok(isRecord(sheet) && Array.isArray(sheet["data"]));
    assert.deepEqual(
      sheet["data"].map((row: unknown) => (Array.isArray(row) ? row.map(asPandasText) : [])),
      [
        ["id", "name", "amt"],
        ["1", "a", "10"],
        ["2", "b", "20", "EXTRA"],
        ["3", "c"],
        ["4", "d, inc", "40"],
      ],
    );
  });
  it("says the header's file row past comment lines, and nothing new for a CSV without the options", async () => {
    const commented = await sheetsFromCsv([{ name: "S", csv: { text: "# a\n# b\nx,y\n1,2\n", header: 1, comment: "#" } }], null);
    assert.match(commented.note, /row 1 is the header \(row 3 of the file\), kept as text\. 2 comment lines were left out\./);
    const plain = await sheetsFromCsv([{ name: "S", csv: { text: "x,y\n1,2\n" } }], null);
    assert.equal(plain.note, ' Sheet "S" was loaded from CSV (comma-separated): 2 rows, 2 columns, row 1 as written.');
  });
});
