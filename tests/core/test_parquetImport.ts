// A tool call's sheets loaded from Parquet (`parquet: { file }`): every cell of files pyarrow wrote, against what
// pandas reads back from them (tests/tools/generate_parquet_reference.py), what the reply says, and the calls refused.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { FileOps } from "gui-chat-protocol";
import { parquetMetadata, parquetRead, parquetSchema } from "hyparquet";
import { pluginCore } from "../../src/core/plugin.js";
import { parquetSheetOf, sheetsFromParquet } from "../../src/core/parquetImport.js";
import { parquetColumnOf } from "../../src/core/parquetColumns.js";
import { parquetSheetData } from "../../src/core/parquetSheet.js";
import { exactTextValue } from "../../src/core/csvCells.js";
import { calculatedValues } from "../../src/core/shownTexts.js";
import { isRecord } from "../../src/engine/guards.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import type { SpreadsheetArgs, SpreadsheetSheet } from "../../src/core/types.js";
import { hostContext } from "./memoryFiles.js";

const FIXTURES = new URL("./fixtures/parquet/", import.meta.url);
const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(new URL(name, FIXTURES)));

type ExpectedCell = null | { n: number; f?: string } | { b: boolean } | { t: string } | { j: unknown };
interface ExpectedFile {
  columns: string[];
  rows: ExpectedCell[][];
}
interface Reference {
  seed: number;
  pyarrow: string;
  pandas: string;
  files: Record<string, ExpectedFile>;
}

const isReference = (value: unknown): value is Reference => isRecord(value) && typeof value["seed"] === "number" && isRecord(value["files"]);
const parsedReference: unknown = JSON.parse(readFileSync(new URL("pandas_read_parquet.json", FIXTURES), "utf8"));
if (!isReference(parsedReference)) throw new Error("tests/core/fixtures/parquet/pandas_read_parquet.json is not a reference");
const reference = parsedReference;

/** `files.artifacts` holding bytes, keyed by the artifacts-relative path; `sizes` overrides what stat reports. */
function byteFiles(initial: Record<string, Uint8Array>, sizes: Record<string, number> = {}): FileOps & { store: Map<string, Uint8Array> } {
  const store = new Map(Object.entries(initial));
  const readBytes = async (rel: string): Promise<Uint8Array> => {
    const content = store.get(rel);
    if (content === undefined) throw new Error(`ENOENT: ${rel}`);
    return content;
  };
  return {
    store,
    read: async (rel) => new TextDecoder().decode(await readBytes(rel)),
    readBytes,
    write: async (rel, content) => {
      store.set(rel, typeof content === "string" ? new TextEncoder().encode(content) : content);
    },
    readDir: async () => [],
    stat: async (rel) => ({ mtimeMs: 0, size: sizes[rel] ?? (await readBytes(rel)).length }),
    exists: async (rel) => store.has(rel),
    unlink: async (rel) => {
      store.delete(rel);
    },
  };
}

const loadedData = async (name: string): Promise<unknown> => {
  const files = byteFiles({ [`data/${name}`]: fixture(name) });
  const { sheets } = await sheetsFromParquet([{ name: "S", parquet: { file: `artifacts/data/${name}` } }], files);
  const [sheet] = sheets;
  return isRecord(sheet) ? sheet["data"] : undefined;
};

const textOf = (cell: unknown): string => {
  const value = isRecord(cell) ? cell["v"] : undefined;
  if (typeof value !== "string") throw new Error(`expected a text cell, got ${JSON.stringify(cell)}`);
  return value;
};

/** Asserts `actual` is the cell `expected` describes; a JSON text is compared as the JSON it parses to. */
function assertCell(actual: unknown, expected: ExpectedCell, where: string): void {
  if (expected === null) return assert.equal(actual, null, where);
  if ("j" in expected) {
    const text = textOf(actual);
    assert.equal(exactTextValue(text), text, `${where}: a JSON text is stored as written`);
    return assert.deepEqual(JSON.parse(text), expected.j, where);
  }
  if ("t" in expected) return assert.deepEqual(actual, { v: exactTextValue(expected.t) }, where);
  if ("b" in expected) return assert.deepEqual(actual, { v: expected.b }, where);
  return assert.deepEqual(actual, expected.f === undefined ? { v: expected.n } : { v: expected.n, f: expected.f }, where);
}

/** Asserts a loaded sheet holds the header and every cell the reference gives for the file. */
function assertSheet(data: unknown, expected: ExpectedFile, name: string): void {
  assert.ok(Array.isArray(data));
  assert.equal(data.length, expected.rows.length + 1, `${name}: the header and a row per record`);
  assert.deepEqual(
    data[0],
    expected.columns.map((column) => ({ v: exactTextValue(column) })),
  );
  expected.rows.forEach((row, r) => {
    const loaded: unknown = data[r + 1];
    assert.ok(Array.isArray(loaded), `${name} row ${r + 1}`);
    row.forEach((cell, c) => assertCell(loaded[c], cell, `${name} row ${r + 1} column ${expected.columns[c]}`));
  });
}

const referenceFile = (name: string): ExpectedFile => {
  const expected = reference.files[name];
  if (expected === undefined) throw new Error(`the reference has no ${name}`);
  return expected;
};

/** The sheet a file makes when its DATE columns carry the logical type alone, as writers other than pyarrow may
 *  leave them: the file's own metadata with the converted type taken off, read the way the import reads it. */
async function logicalDateData(name: string): Promise<unknown> {
  const buffer = Uint8Array.from(fixture(name)).buffer;
  const metadata = parquetMetadata(buffer);
  const elements = metadata.schema.filter((element) => element.converted_type === "DATE");
  assert.ok(elements.length > 0, `${name} has a DATE column`);
  elements.forEach((element) => {
    assert.deepEqual(element.logical_type, { type: "DATE" }, `${name}: ${element.name} also has the logical type`);
    delete element.converted_type;
  });
  const columns = parquetSchema(metadata).children.map((child) => parquetColumnOf(child.element));
  const rows: unknown[][][] = [];
  await parquetRead({ file: buffer, metadata, utf8: false, onComplete: (read) => rows.push(read) });
  return parquetSheetData(columns, rows[0] ?? []);
}

describe(`Parquet files against pandas ${reference.pandas} reading pyarrow ${reference.pyarrow}'s files (seed ${reference.seed})`, () => {
  Object.entries(reference.files).forEach(([name, expected]) =>
    it(`loads every cell of ${name} as pandas reads it`, async () => assertSheet(await loadedData(name), expected, name)),
  );
  ["types.parquet", "random.parquet"].forEach((name) =>
    it(`loads every cell of ${name} as pandas reads it when its DATE columns have only the logical type`, async () =>
      assertSheet(await logicalDateData(name), referenceFile(name), name)),
  );
});

const created = async (files: ReturnType<typeof byteFiles>, sheets: SpreadsheetArgs["sheets"]): Promise<{ message: string; sheets: SpreadsheetSheet[] }> => {
  const result = await pluginCore.execute(hostContext(files), { title: "Parquet", sheets });
  const saved = [...files.store.entries()].find(([key]) => key.startsWith("spreadsheets/"))?.[1];
  return { message: result.message ?? "", sheets: JSON.parse(saved === undefined ? "[]" : new TextDecoder().decode(saved)) };
};

const failure = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
};

const parquetSheet = (file: string, extra: Record<string, unknown> = {}): SpreadsheetArgs["sheets"] => [{ name: "P", parquet: { file }, ...extra }];

describe("a sheet loaded from Parquet through the tool", () => {
  it("lets formulas read the loaded cells, and says what was loaded", async () => {
    const files = byteFiles({ "data/types.parquet": fixture("types.parquet") });
    const { message, sheets } = await created(files, [
      { name: "Types", parquet: { file: "artifacts/data/types.parquet" } },
      { name: "Sum", data: [[{ v: "=SUM(Types!C2:C7)" }, { v: "=COUNTA(Types!Q2:Q7)" }, { v: "=YEAR(Types!Q2)" }]] },
    ]);
    assert.deepEqual(calculatedValues(sheets, 1, NO_CUSTOM_FUNCTIONS), [[-2147483648 + 2147483647 + 42 - 7, 5, 2024]]);
    assert.match(message, /Sheet "Types" was loaded from Parquet: 6 rows, 26 columns, row 1 holding the column names\. Zoned timestamps are shown in UTC\./);
    assert.doesNotMatch(message, /JSON text/);
  });
  it("says when lists, structs and maps are kept as JSON text", async () => {
    const files = byteFiles({ "data/nested.parquet": fixture("nested.parquet") });
    const { message } = await created(files, parquetSheet("artifacts/data/nested.parquet"));
    assert.match(message, /Lists, structs and maps are kept as their JSON text\./);
    assert.doesNotMatch(message, /Zoned/);
  });
  it("loads a file of no rows as its header alone", async () => {
    const files = byteFiles({ "data/empty.parquet": fixture("empty.parquet") });
    const { message, sheets } = await created(files, parquetSheet("artifacts/data/empty.parquet"));
    assert.equal(sheets[0]?.data.length, 1);
    assert.match(message, /loaded from Parquet: 0 rows, 26 columns/);
  });
});

describe("a Parquet file past the import limits", () => {
  const random = reference.files["random.parquet"];
  const bytes = fixture("random.parquet");
  const buffer = Uint8Array.from(bytes).buffer;
  it("decodes only the rows that fit, across row groups, and names the rows left out", async () => {
    const limits = { cells: 7 * 100, rows: 90 };
    const { data, note } = await parquetSheetOf(buffer, "r.parquet", "R", limits);
    assert.equal(data.length, 90);
    random?.rows.slice(0, 89).forEach((row, r) => row.forEach((cell, c) => assertCell(data[r + 1]?.[c], cell, `row ${r + 1} column ${c + 1}`)));
    assert.match(
      note,
      /^ Sheet "R" was loaded from Parquet: 600 rows, 7 columns, row 1 holding the column names\. Only the first 89 of 600 rows were loaded: a sheet takes at most 700 cells and 90 rows from a file\.$/,
    );
  });
  it("cuts by cells as well as rows, and refuses columns past the cell limit", async () => {
    const { data } = await parquetSheetOf(buffer, "r.parquet", "R", { cells: 7 * 10, rows: 1000 });
    assert.equal(data.length, 10);
    assert.match(
      await failure(() => parquetSheetOf(buffer, "r.parquet", "R", { cells: 6, rows: 1000 })),
      /the file has 7 columns; a sheet takes at most 6 cells from Parquet/,
    );
  });
});

describe("a Parquet sheet the import refuses, naming the sheet", () => {
  const refused = async (files: ReturnType<typeof byteFiles> | null, sheets: unknown[]): Promise<string> => failure(() => sheetsFromParquet(sheets, files));
  const one = (file: unknown, extra: Record<string, unknown> = {}): unknown[] => [{ name: "P", parquet: { file }, ...extra }];
  it("refuses a compression it cannot read, saying what to write instead", async () => {
    const files = byteFiles({ "data/z.parquet": fixture("zstd.parquet") });
    assert.equal(
      await refused(files, one("artifacts/data/z.parquet")),
      'Sheet "P": parquet.file "artifacts/data/z.parquet" is compressed with ZSTD, which this import cannot read: write it uncompressed or with Snappy (pyarrow\'s default)',
    );
  });
  it("refuses a file that is not Parquet, with the reader's words", async () => {
    const files = byteFiles({ "data/x.parquet": new TextEncoder().encode("a,b\n1,2\n") });
    assert.match(
      await refused(files, one("artifacts/data/x.parquet")),
      /^Sheet "P": parquet\.file "artifacts\/data\/x\.parquet" could not be read as Parquet \(parquet /,
    );
  });
  it("refuses a missing file, a file past the size limit, and a host without files", async () => {
    const files = byteFiles({ "data/big.parquet": fixture("types.parquet") }, { "data/big.parquet": Number.MAX_SAFE_INTEGER });
    assert.match(await refused(files, one("artifacts/data/none.parquet")), /parquet\.file "artifacts\/data\/none\.parquet" does not exist$/);
    assert.match(await refused(files, one("artifacts/data/big.parquet")), /is \d+ bytes; a Parquet import reads at most \d+$/);
    assert.match(await refused(null, one("artifacts/data/big.parquet")), /This host does not provide files\.artifacts/);
  });
  it("refuses a path that is not a .parquet file under artifacts/", async () => {
    const files = byteFiles({});
    await Promise.all(
      ["data/x.parquet", "artifacts/x.csv", "artifacts/../x.parquet", "/artifacts/x.parquet", "artifacts\\x.parquet", ""].map(async (path) =>
        assert.match(await refused(files, one(path)), /must be a \.parquet file under artifacts\//, path),
      ),
    );
  });
  it("refuses a parquet that is not { file } or that comes with another source", async () => {
    const files = byteFiles({});
    assert.match(await refused(files, one(3)), /^Sheet "P": parquet must be \{"file": /);
    assert.match(await refused(files, [{ name: "P", parquet: "artifacts/x.parquet" }]), /parquet must be \{"file": /);
    assert.match(await refused(files, [{ name: "P", parquet: null }]), /parquet must be \{"file": /);
    assert.match(await refused(files, one("artifacts/x.parquet", { data: [[1]] })), /give one of data, csv, json and parquet$/);
    assert.match(await refused(files, one("artifacts/x.parquet", { csv: { text: "a" } })), /give one of data, csv, json and parquet$/);
    assert.match(await refused(files, one("artifacts/x.parquet", { json: { text: "[]" } })), /give one of data, csv, json and parquet$/);
    assert.match(await refused(files, [{ name: "P", parquet: { file: "artifacts/x.parquet", columns: ["a"] } }]), /parquet takes only file, not columns$/);
  });
  it("passes on sheets without parquet, and holes, as they are", async () => {
    const sheets = [{ name: "D", data: [[1]] }, null, "x"];
    const loaded = await sheetsFromParquet(sheets, byteFiles({}));
    assert.deepEqual(loaded, { sheets, note: "" });
  });
});
