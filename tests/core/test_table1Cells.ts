// A workbook reading checked against its bytes (Revision 25, §7): the spreadsheet's `table@1` check, and the optional
// check `readVerified`, `confirm`, `accept` and `importData` take.

import { WriteConflictError, type DataRef, type FileOps } from "gui-chat-protocol";
import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import * as XLSX from "xlsx";
import { sha256Hex } from "../../src/core/contentVersion.js";
import { accept } from "../../src/core/dataDescription/accept.js";
import { cellsVerdict, unknownCells, type CellsVerdict, type CheckCells } from "../../src/core/dataDescription/cellsCheck.js";
import { readingPlaces } from "../../src/core/dataDescription/table1.js";
import { confirm } from "../../src/core/dataDescription/confirm.js";
import type { ConfirmChange } from "../../src/core/dataDescription/confirmEdit.js";
import { AcceptRefusedError } from "../../src/core/dataDescription/errors.js";
import { importData } from "../../src/core/dataDescription/importData.js";
import { readFiles } from "../../src/core/dataDescription/readFiles.js";
import { readVerified } from "../../src/core/dataDescription/readVerified.js";
import { DESCRIPTION_SCHEMA, type DataDescription, type Input } from "../../src/core/dataDescription/types.js";
import type { WriteIf } from "../../src/core/dataDescription/writeIf.js";
import { checkTable1Cells } from "../../src/core/table1Cells.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { zipEntryNames } from "../../src/core/zipParts.js";
import { PART_ID, SALES_ID, imported, refusesUnchanged } from "./dataDescriptions.js";
import { bytesFiles, withDeclaredSize, xlsxBytes } from "./xlsxBooks.js";
import { withZerosPart } from "./zipPackages.js";

const UNKNOWN_PART_ID = "8d0c7e1a-1b2c-4d3e-8f40-5a6b7c8d9e0f";
const XLSX_FORMAT = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const REF: DataRef = { id: SALES_ID, path: "artifacts/data/book.xlsx" };
const BOOK_KEY = "data/book.xlsx";
const DESCRIPTION_KEY = "data/book.xlsx.gcmeta.json";
const BOOK = xlsxBytes([
  ["Sales", { "!ref": "A1:B3", A1: "month", B1: "revenue", A2: "Jan", B2: { t: "n", v: 100 }, A3: "Feb", B3: { t: "n", v: 150 } }],
  ["Notes", { "!ref": "A1", A1: "n" }],
]);
const OTHER_BOOK = xlsxBytes([["Other", { "!ref": "A1", A1: "x" }]]);
const BYTES_PER_MB = 1024 * 1024;
const OVER_WORKBOOK_LIMIT = 16 * BYTES_PER_MB + 1;
const OVER_UNPACKED_LIMIT = 256 * BYTES_PER_MB + 1;
/** Enough long cells that the stored workbook passes the size opening one reads. */
const BIG_CELLS = 600;
/** Far more rows and columns than any workbook holds: expanding them would never finish. */
const HUGE_REPEAT = 100_000_000;
const SPREADSHEET_END = "</office:spreadsheet>";
const NAMED_RANGE =
  '<table:named-expressions><table:named-range table:name="Ghost" table:base-cell-address="$Sales.$A$1" table:cell-range-address="$Sales.$A$1"/></table:named-expressions>';
const BIG_CELL_CHARS = 30_000;
const REPEATED_INPUTS = 8;
/** A UTF-16LE CSV whose first two characters are written as the bytes a zip package starts with. */
const UTF16_CSV = "\u4b50\u0403,value\nA,1\n";
const ZIP_SIGNATURE_BYTES = 4;
const SHA256_HEX = 64;
/** Deeper than copying an object can go, though reading it as JSON can. */
const DEEP_NESTING = 4000;
/** Stands in the description's JSON for the deep data, written in afterwards. */
const DEEP_MARK = "deep data goes here";
/** A compound file's header alone: it starts as an .xls does, and opens as nothing. */
const BIFF8_HEADER = 512;
const CSV_BYTES = new TextEncoder().encode("month,revenue\nJan,100\n");
/** As long as `content.xml`, so renaming it in place keeps the package's offsets. */
const SECOND_CONTENT = "contentXxml";
/** Long enough that another check started meanwhile would be seen running. */
const CHECK_HOLD_MS = 20;
const OTHER_TABLE = '<other:table xmlns:other="urn:example" other:name="Other"/>';
const EXTENSION_SHEET =
  '<extLst><ext uri="urn:example"><x:sheet xmlns:x="urn:example" name="Ghost" sheetId="9" r:id="rId1" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/></ext></extLst>';

const table = (sheet: string | undefined): Record<string, unknown> => ({
  ...(sheet === undefined ? {} : { sheet }),
  range: "A1:B3",
  headerRows: 1,
  fields: [
    { column: "A", role: "label" },
    { column: "B", role: "value" },
  ],
});

/** The check run on a description, shown what `cellsVerdict` shows it. */
const checkReading = (description: Pick<DataDescription, "format" | "parts" | "extensions">, bytes: Uint8Array): Promise<CellsVerdict> =>
  checkTable1Cells({ format: description.format, places: readingPlaces(description) }, bytes);

const reading = (format: string, ...sheets: (string | undefined)[]): Pick<DataDescription, "format" | "parts"> => ({
  format,
  parts: sheets.map((sheet, at) => ({
    id: at === 0 ? PART_ID : crypto.randomUUID(),
    kind: "table",
    extensions: { "table@1": format === "text/csv" ? { ...table(sheet), csv: { delimiter: "," } } : table(sheet) },
  })),
});

const bookOf = (book: XLSX.WorkBook, bookType: XLSX.BookType): Uint8Array => new Uint8Array(XLSX.write(book, { type: "array", bookType }));
const ODS_BOOK = bookOf(XLSX.read(BOOK, { type: "array" }), "ods");

/** The sheets opening `bytes` as an .xlsx shows, through the opener a call uses. */
const openedNames = async (bytes: Uint8Array): Promise<string[]> =>
  (await openedWorkbook({ file: "artifacts/data/opened.xlsx" }, bytesFiles({ "data/opened.xlsx": bytes }))).sheets.map((sheet) => sheet.name);

/** `bytes` with the part `from` moved to `to`. */
const renamedPart = (bytes: Uint8Array, from: string, to: string): Uint8Array =>
  repacked(bytes, (container) => {
    const entry = XLSX.CFB.find(container, `/${from}`);
    assert.ok(entry !== null && entry.content !== undefined, from);
    const content = new Uint8Array(entry.content);
    XLSX.CFB.utils.cfb_del(container, `/${from}`);
    XLSX.CFB.utils.cfb_add(container, `/${to}`, content);
  });

/** An .ods's content with its first row and every cell repeated far past what opening reads. */
const repeatedHugely = (text: string): string =>
  text
    .replace("<table:table-row", `<table:table-row table:number-rows-repeated="${HUGE_REPEAT}"`)
    .replaceAll("<table:table-cell", `<table:table-cell table:number-columns-repeated="${HUGE_REPEAT}"`);

/** `bytes` with every entry named {@link SECOND_CONTENT} renamed, in its headers, to `content.xml`, which a package
 *  writer would not let through twice. */
function sameNamedTwice(bytes: Uint8Array): Uint8Array {
  const from = new TextEncoder().encode(SECOND_CONTENT);
  const to = new TextEncoder().encode("content.xml");
  const copy = new Uint8Array(bytes);
  const starts = Array.from({ length: copy.length - from.length + 1 }, (_, at) => at).filter((at) => from.every((byte, k) => copy[at + k] === byte));
  assert.ok(starts.length >= 2, "local and directory names");
  starts.forEach((at) => copy.set(to, at));
  return copy;
}

/** A real .xlsx larger than opening one reads. */
function bigBook(): Uint8Array {
  const cells = Array.from({ length: BIG_CELLS }, (_, at) => [`${at}`.padEnd(BIG_CELL_CHARS, "w")]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(cells), "Sales");
  return new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx", compression: false }));
}

type PackageContainer = ReturnType<typeof XLSX.CFB.read>;

/** `container` given the parts that make SheetJS read a package as an .xlsx, so only an .ods marker can win. */
const withXlsxParts = (container: PackageContainer): void => {
  XLSX.CFB.utils.cfb_add(container, "/[Content_Types].xml", new TextEncoder().encode("<Types/>"));
  XLSX.CFB.utils.cfb_add(container, "/xl/workbook.xml", new TextEncoder().encode("<workbook/>"));
};

/** `bytes` repacked with `edit` applied to the package's container: parts changed, added or removed. */
function repacked(bytes: Uint8Array, edit: (container: PackageContainer) => void): Uint8Array {
  const container = XLSX.CFB.read(bytes, { type: "array" });
  edit(container);
  return new Uint8Array(XLSX.CFB.write(container, { fileType: "zip", type: "array" }));
}

const partText = (container: PackageContainer, part: string): string => {
  const entry = XLSX.CFB.find(container, `/${part}`);
  assert.ok(entry !== null && entry.content !== undefined, part);
  return new TextDecoder().decode(new Uint8Array(entry.content));
};

/** `bytes` with one part's text replaced through `edit`. */
const withPart = (bytes: Uint8Array, part: string, edit: (text: string) => string): Uint8Array =>
  repacked(bytes, (container) => {
    const text = partText(container, part);
    const changed = edit(text);
    assert.notEqual(changed, text, `${part} unchanged`);
    XLSX.CFB.utils.cfb_add(container, `/${part}`, new TextEncoder().encode(changed));
  });

async function bookDescription(sheet: string | undefined, bytes: Uint8Array = BOOK): Promise<DataDescription> {
  return {
    schema: DESCRIPTION_SCHEMA,
    id: SALES_ID,
    format: XLSX_FORMAT,
    interpretation: crypto.randomUUID(),
    describes: { sha256: await sha256Hex(bytes), bytes: bytes.length },
    parts: [{ id: PART_ID, kind: "table", extensions: { "table@1": table(sheet) } }],
  };
}

/** Binary in-memory files with a `writeIf` that compares and sets with no await in between. */
function writableBytes(initial: Record<string, Uint8Array>): FileOps & { store: Map<string, Uint8Array>; writeIf: WriteIf } {
  const files = bytesFiles(initial);
  const writeIf: WriteIf = async (rel, content, expect) => {
    const before = files.store.get(rel);
    const bytes = typeof content === "string" ? new TextEncoder().encode(content) : new Uint8Array(content);
    const [stored, written] = await Promise.all([before === undefined ? null : sha256Hex(before), sha256Hex(bytes)]);
    const matches = expect === "absent" ? before === undefined : stored === expect.sha256;
    if (!matches || files.store.get(rel) !== before) throw new WriteConflictError(rel);
    files.store.set(rel, bytes);
    return { sha256: written };
  };
  return { ...files, writeIf };
}

async function bookFiles(sheet: string | undefined, bytes: Uint8Array = BOOK): Promise<ReturnType<typeof writableBytes>> {
  return writableBytes({ [BOOK_KEY]: bytes, [DESCRIPTION_KEY]: new TextEncoder().encode(JSON.stringify(await bookDescription(sheet, bytes))) });
}

describe("checkTable1Cells", () => {
  it("finds each named sheet in an .xlsx, .xls or .ods, by its exact name", async () => {
    const books = [BOOK, bookOf(XLSX.read(BOOK, { type: "array" }), "biff8"), ODS_BOOK];
    const found = await Promise.all(books.map((bytes) => checkReading(reading(XLSX_FORMAT, "Sales", "Notes"), bytes)));
    assert.deepEqual(found, [{ kind: "present" }, { kind: "present" }, { kind: "present" }]);
    const missing = await checkReading(reading(XLSX_FORMAT, "Sales", "sales"), BOOK);
    assert.deepEqual(missing, { kind: "absent", problem: 'names the sheet "sales", which the workbook lacks' });
  });

  it("compares sheet names as written, not as XML escapes them", async () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["x"]]), "R&D");
    await Promise.all(
      (["xlsx", "ods"] as const).map(async (bookType) => {
        const bytes = bookOf(book, bookType);
        assert.deepEqual(await checkReading(reading(XLSX_FORMAT, "R&D"), bytes), { kind: "present" }, bookType);
        assert.equal((await checkReading(reading(XLSX_FORMAT, "R&amp;D"), bytes)).kind, "absent", bookType);
      }),
    );
  });

  it("finds an .xlsx sheet only when the package holds its part", async () => {
    const container = XLSX.CFB.read(BOOK, { type: "array" });
    XLSX.CFB.utils.cfb_del(container, "/xl/worksheets/sheet1.xml");
    const broken = new Uint8Array(XLSX.CFB.write(container, { fileType: "zip", type: "array" }));
    assert.equal((await checkReading(reading(XLSX_FORMAT, "Sales"), broken)).kind, "absent");
    assert.deepEqual(await checkReading(reading(XLSX_FORMAT, "Notes"), broken), { kind: "present" });
  });

  it("cannot tell for an .ods whose repeated cells opening refuses, without expanding them", async () => {
    const hostile = withPart(ODS_BOOK, "content.xml", repeatedHugely);
    assert.deepEqual(await checkReading(reading(XLSX_FORMAT, "Sales"), hostile), { kind: "unknown" });
    const asXlsx = repacked(hostile, withXlsxParts);
    assert.deepEqual(await checkReading(reading(XLSX_FORMAT, "Sales"), asXlsx), { kind: "unknown" }, "read as the .ods SheetJS takes it for");
  });

  it("cannot tell for an .ods package SheetJS finds by another case, whose checks would not hold", async () => {
    const hostile = withPart(ODS_BOOK, "content.xml", repeatedHugely);
    const lowerManifest = repacked(renamedPart(hostile, "META-INF/manifest.xml", "meta-inf/manifest.xml"), (container) => withXlsxParts(container));
    const backslashManifest = repacked(renamedPart(hostile, "META-INF/manifest.xml", "META-INF\\manifest.xml"), (container) => withXlsxParts(container));
    const otherContent = renamedPart(hostile, "content.xml", "Content.xml");
    const packages = [lowerManifest, backslashManifest, otherContent];
    const verdicts = await Promise.all(packages.map((bytes) => checkReading(reading(XLSX_FORMAT, "Sales"), bytes)));
    assert.deepEqual(verdicts, [{ kind: "unknown" }, { kind: "unknown" }, { kind: "unknown" }]);
  });

  it("takes a package as SheetJS's dispatch does: a manifest first, a nested package unknown, a duplicate content part unknown", async () => {
    const withExtra = (name: string): Uint8Array =>
      repacked(ODS_BOOK, (container) => XLSX.CFB.utils.cfb_add(container, `/${name}`, new TextEncoder().encode("x")));
    const extras = await Promise.all(
      ["objectdata.xml", "Index/Document.iwa"].map(async (name) => [
        await checkReading(reading(XLSX_FORMAT, "Sales"), withExtra(name)),
        (await checkReading(reading(XLSX_FORMAT, "Ghost"), withExtra(name))).kind,
      ]),
    );
    assert.deepEqual(extras, [
      [{ kind: "present" }, "absent"],
      [{ kind: "present" }, "absent"],
    ]);
    const uofOnly = repacked(withExtra("objectdata.xml"), (container) => XLSX.CFB.utils.cfb_del(container, "/META-INF/manifest.xml"));
    assert.deepEqual(await checkReading(reading(XLSX_FORMAT, "Sales"), uofOnly), { kind: "present" });
    const nested = XLSX.CFB.utils.cfb_new();
    XLSX.CFB.utils.cfb_add(nested, "/folder/Index.zip", ODS_BOOK);
    const outer = new Uint8Array(XLSX.CFB.write(nested, { fileType: "zip", type: "array" }));
    assert.deepEqual(await checkReading(reading(XLSX_FORMAT, "Sales"), outer), { kind: "unknown" });
    const twice = sameNamedTwice(repacked(ODS_BOOK, (container) => XLSX.CFB.utils.cfb_add(container, `/${SECOND_CONTENT}`, new TextEncoder().encode("<x/>"))));
    assert.equal(zipEntryNames(XLSX.CFB.read(twice, { type: "array" })).filter((name) => name === "content.xml").length, 2);
    assert.deepEqual(await checkReading(reading(XLSX_FORMAT, "Sales"), twice), { kind: "unknown" });
  });

  it("reads an .ods whose manifest is written with a backslash as the .ods it is", async () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["x"]]), "R&D");
    const bytes = renamedPart(bookOf(book, "ods"), "META-INF/manifest.xml", "META-INF\\manifest.xml");
    assert.deepEqual(await checkReading(reading(XLSX_FORMAT, "R&D"), bytes), { kind: "present" });
    assert.equal((await checkReading(reading(XLSX_FORMAT, "R&amp;D"), bytes)).kind, "absent");
  });

  it("counts only an .ods's sheets: not a named range, another namespace's table, or a name cut at a quoted >", async () => {
    const named = withPart(ODS_BOOK, "content.xml", (text) => text.replace(SPREADSHEET_END, `${NAMED_RANGE}${OTHER_TABLE}${SPREADSHEET_END}`));
    assert.deepEqual(await checkReading(reading(XLSX_FORMAT, "Sales"), named), { kind: "present" });
    assert.equal((await checkReading(reading(XLSX_FORMAT, "Ghost"), named)).kind, "absent");
    assert.equal((await checkReading(reading(XLSX_FORMAT, "Other"), named)).kind, "absent");
    const quoted = withPart(ODS_BOOK, "content.xml", (text) => text.replace('table:name="Notes"', 'table:name="A>B"'));
    assert.deepEqual(await checkReading(reading(XLSX_FORMAT, "A>B"), quoted), { kind: "present" });
  });

  it("agrees with opening on an .xlsx whose sheet points at another part, or that has an extension's sheet element", async () => {
    const themed = repacked(
      withPart(BOOK, "xl/_rels/workbook.xml.rels", (text) => text.replace('Target="worksheets/sheet1.xml"', 'Target="theme/theme1.xml"')),
      (container) => XLSX.CFB.utils.cfb_del(container, "/xl/worksheets/sheet1.xml"),
    );
    const extended = withPart(BOOK, "xl/workbook.xml", (text) => text.replace("</workbook>", `${EXTENSION_SHEET}</workbook>`));
    await Promise.all(
      [themed, extended, renamedPart(BOOK, "xl/workbook.xml", "xl/Workbook.xml")].map(async (bytes) => {
        const opened = await openedNames(bytes);
        const verdicts = await Promise.all(["Sales", "Ghost"].map((sheet) => checkReading(reading(XLSX_FORMAT, sheet), bytes)));
        assert.deepEqual(
          verdicts.map((verdict) => verdict.kind),
          ["Sales", "Ghost"].map((sheet) => (opened.includes(sheet) ? "present" : "absent")),
        );
      }),
    );
  });

  it("refuses CSV settings on a workbook, whatever its media type says, on a part or dataset-wide", async () => {
    const withCsv = (onPart: boolean): Pick<DataDescription, "format" | "parts" | "extensions"> => {
      const table1 = { ...table("Sales"), csv: { delimiter: "," } };
      return onPart
        ? { format: "application/octet-stream", parts: [{ id: PART_ID, kind: "table", extensions: { "table@1": table1 } }] }
        : { format: "application/octet-stream", parts: [], extensions: { "table@1": table1 } };
    };
    const verdicts = await Promise.all([true, false].map((onPart) => checkReading(withCsv(onPart), BOOK)));
    const refused = { kind: "absent", problem: "has CSV settings, and the file is a workbook" };
    assert.deepEqual(verdicts, [refused, refused]);
  });

  it("refuses a workbook reading naming no sheet, and a CSV reading naming one", async () => {
    assert.deepEqual(await checkReading(reading(XLSX_FORMAT, undefined), BOOK), {
      kind: "absent",
      problem: "names no sheet, and a workbook has no default sheet",
    });
    assert.deepEqual(await checkReading(reading("text/csv", "Sales"), BOOK), { kind: "absent", problem: "names a sheet, and a CSV file has none" });
    assert.deepEqual(await checkReading(reading("text/csv", undefined), CSV_BYTES), { kind: "present" });
    const asCsv = await Promise.all(
      [BOOK, ODS_BOOK, bookOf(XLSX.read(BOOK, { type: "array" }), "biff8")].map((bytes) => checkReading(reading("text/csv", undefined), bytes)),
    );
    const workbook = { kind: "absent", problem: "is read as CSV, and the file is a workbook" };
    assert.deepEqual(asCsv, [workbook, workbook, workbook]);
    const utf16 = new Uint8Array(new Uint16Array([...UTF16_CSV].map((character) => character.charCodeAt(0))).buffer);
    assert.deepEqual([...utf16.slice(0, ZIP_SIGNATURE_BYTES)], [0x50, 0x4b, 0x03, 0x04], "starts like a zip package");
    const utf16Reading = {
      format: "text/csv",
      parts: [{ id: PART_ID, kind: "table", extensions: { "table@1": { ...table(undefined), csv: { delimiter: ",", encoding: "utf-16le" } } } }],
    };
    assert.deepEqual(await checkReading(utf16Reading, utf16), { kind: "unknown" }, "not told apart from a damaged package");
    const damaged = await Promise.all(
      [BOOK.slice(0, -1), bookOf(XLSX.read(BOOK, { type: "array" }), "biff8").slice(0, BIFF8_HEADER)].map((bytes) =>
        checkReading(reading("text/csv", undefined), bytes),
      ),
    );
    assert.deepEqual(damaged, [{ kind: "unknown" }, { kind: "unknown" }]);
  });

  it("cannot tell for a real workbook larger than opening one reads", async () => {
    const big = bigBook();
    assert.ok(big.length > OVER_WORKBOOK_LIMIT, String(big.length));
    assert.deepEqual(await checkReading(reading(XLSX_FORMAT, "Sales"), big), { kind: "unknown" });
    assert.deepEqual(await checkReading(reading("text/csv", undefined), big), { kind: "unknown" }, "nor as CSV");
  });

  it("cannot tell for a workbook with a part unpacking past its declared size, and never has SheetJS unpack it", async () => {
    const warnings = mock.method(console, "error", () => undefined);
    try {
      assert.deepEqual(await checkReading(reading(XLSX_FORMAT, "Sales"), withZerosPart(BOOK)), { kind: "unknown" });
      assert.deepEqual(warnings.mock.calls, [], "SheetJS warns of a size mismatch only once it has unpacked the part");
    } finally {
      warnings.mock.restore();
    }
  });

  it("cannot tell for bytes that are not a workbook, or past the limits opening one keeps", async () => {
    const oversized = new Uint8Array(OVER_WORKBOOK_LIMIT);
    oversized.set(BOOK);
    const cases = [new TextEncoder().encode("a,b\n1,2\n"), oversized, withDeclaredSize(BOOK, OVER_UNPACKED_LIMIT), BOOK.slice(0, BOOK.length / 2)];
    const verdicts = await Promise.all(cases.map((bytes) => checkReading(reading(XLSX_FORMAT, "Sales"), bytes)));
    assert.deepEqual(
      verdicts,
      cases.map(() => ({ kind: "unknown" })),
    );
    assert.deepEqual(await checkReading(reading("chemical/x-pdb", undefined), new TextEncoder().encode("ATOM")), { kind: "unknown" });
  });
});

describe("readVerified with a cells check", () => {
  it("makes a workbook reading fresh only with a check that finds its sheet", async () => {
    const files = await bookFiles("Sales");
    assert.equal((await readVerified(files, REF)).result.state, "unverified");
    assert.equal((await readVerified(files, REF, checkTable1Cells)).result.state, "fresh");
  });

  it("makes the description invalid when the matching bytes lack the sheet", async () => {
    const verified = await readVerified(await bookFiles("Missing"), REF, checkTable1Cells);
    assert.equal(verified.result.state, "invalid");
    assert.equal(verified.description, null);
    assert.match(verified.problem ?? "", /names the sheet "Missing", which the workbook lacks/);
  });

  it("is not asked when the bytes changed: the dataset is stale", async () => {
    const files = await bookFiles("Missing");
    files.store.set(BOOK_KEY, OTHER_BOOK);
    const asked: string[] = [];
    const check: CheckCells = async (given, bytes) => (asked.push(String(bytes.length)), checkTable1Cells(given, bytes));
    assert.equal((await readVerified(files, REF, check)).result.state, "stale");
    assert.deepEqual(asked, []);
  });

  it("treats a check that throws or answers something else as unable to tell, and gives it a copy of the bytes", async () => {
    const files = await bookFiles("Sales");
    const throwing: CheckCells = async () => Promise.reject(new Error("broken"));
    const odd: CheckCells = async () => JSON.parse('{"kind":"absent"}');
    const scribbling: CheckCells = async (_, bytes) => (bytes.fill(0), { kind: "present" });
    assert.equal((await readVerified(files, REF, throwing)).result.state, "unverified");
    assert.equal((await readVerified(files, REF, odd)).result.state, "unverified");
    const verified = await readVerified(files, REF, scribbling);
    assert.equal(verified.result.state, "fresh");
    assert.deepEqual(verified.bytes.get(REF.path), new Uint8Array(BOOK));
  });

  it("checks a workbook input's sheet too", async () => {
    const files = await bookFiles("Sales");
    const description = await bookDescription("Sales");
    const reportText = new TextEncoder().encode("month\nJan\n");
    const report: DataDescription = {
      schema: DESCRIPTION_SCHEMA,
      id: crypto.randomUUID(),
      format: "text/csv",
      interpretation: crypto.randomUUID(),
      describes: { sha256: await sha256Hex(reportText), bytes: reportText.length },
      inputs: [{ ref: REF, describes: description.describes, interpretation: description.interpretation }],
    };
    files.store.set("data/report.csv", reportText);
    files.store.set("data/report.csv.gcmeta.json", new TextEncoder().encode(JSON.stringify(report)));
    files.store.set(DESCRIPTION_KEY, new TextEncoder().encode(JSON.stringify(description)));
    const reportRef = { id: report.id, path: "artifacts/data/report.csv" };
    assert.equal((await readVerified(files, reportRef)).result.state, "unverified");
    assert.equal((await readVerified(files, reportRef, checkTable1Cells)).result.state, "fresh");
    const renamed = { ...description, interpretation: crypto.randomUUID(), parts: reading(XLSX_FORMAT, "Missing").parts };
    files.store.set(DESCRIPTION_KEY, new TextEncoder().encode(JSON.stringify(renamed)));
    const result = (await readVerified(files, reportRef, checkTable1Cells)).result;
    assert.deepEqual([result.changedInputs, result.unverifiedInputs], [[], [REF.path]]);
  });

  it("hands out verdicts a caller may change without changing any later one", async () => {
    const ghost = reading(XLSX_FORMAT, "Ghost");
    Object.assign(await cellsVerdict(undefined, ghost, BOOK), { kind: "present" });
    Object.assign(await checkReading(reading("text/csv", undefined), CSV_BYTES), { kind: "unknown" });
    assert.deepEqual(await cellsVerdict(undefined, ghost, BOOK), { kind: "unknown" });
    assert.deepEqual(await cellsVerdict(undefined, reading("text/csv", undefined), CSV_BYTES), { kind: "present" });
    assert.deepEqual(await checkReading(ghost, new TextEncoder().encode("x")), { kind: "unknown" });
    assert.deepEqual(await checkReading(reading("text/csv", undefined), CSV_BYTES), { kind: "present" });
    const files = await bookFiles("Ghost");
    assert.equal((await readVerified(files, REF)).result.state, "unverified");
  });

  it("keeps what it found of each member file when the reading's sheet is absent", async () => {
    const notes = new TextEncoder().encode("notes");
    const description: DataDescription = {
      ...(await bookDescription("Ghost")),
      members: [
        { name: "notes.txt", role: "notes", describes: { sha256: await sha256Hex(notes), bytes: notes.length } },
        { name: "gone.txt", role: "notes", describes: { sha256: await sha256Hex(notes), bytes: notes.length } },
      ],
    };
    const files = writableBytes({ [BOOK_KEY]: BOOK, [DESCRIPTION_KEY]: new TextEncoder().encode(JSON.stringify(description)), "data/notes.txt": CSV_BYTES });
    const verified = await readVerified(files, REF, checkTable1Cells);
    assert.equal(verified.result.state, "invalid");
    assert.deepEqual(verified.result.changedLocal, ["artifacts/data/notes.txt", "artifacts/data/gone.txt"]);
  });

  it("keeps what it found of each input when the reading's sheet is absent", async () => {
    const gone: Input = {
      ref: { id: crypto.randomUUID(), path: "artifacts/data/gone.csv" },
      describes: { sha256: "0".repeat(SHA256_HEX), bytes: 1 },
      interpretation: crypto.randomUUID(),
    };
    const description: DataDescription = { ...(await bookDescription("Ghost")), inputs: [gone] };
    const files = writableBytes({ [BOOK_KEY]: BOOK, [DESCRIPTION_KEY]: new TextEncoder().encode(JSON.stringify(description)) });
    const verified = await readVerified(files, REF, checkTable1Cells);
    assert.deepEqual([verified.result.state, verified.result.unverifiedInputs], ["invalid", ["artifacts/data/gone.csv"]]);
  });

  it("checks the sheet however deep the data it does not read is nested", async () => {
    // Written as text: building it as an object and stringifying it would overflow this test's own stack first.
    const deepText = `${"[".repeat(DEEP_NESTING)}${"]".repeat(DEEP_NESTING)}`;
    const description = await bookDescription("Ghost");
    const parts = (description.parts ?? []).map((part) => ({
      ...part,
      extensions: { ...part.extensions, "table@1": { ...table("Ghost"), extra: DEEP_MARK }, "@a/x:deep@1": DEEP_MARK },
    }));
    const deepBook = JSON.stringify({ ...description, parts }).replaceAll(JSON.stringify(DEEP_MARK), deepText);
    const files = writableBytes({ [BOOK_KEY]: BOOK, [DESCRIPTION_KEY]: new TextEncoder().encode(deepBook) });
    const verified = await readVerified(files, REF, checkTable1Cells);
    assert.deepEqual([verified.result.state, verified.problem], ["invalid", 'its reading names the sheet "Ghost", which the workbook lacks']);
    const reportText = new TextEncoder().encode("month\nJan\n");
    const report: DataDescription = {
      schema: DESCRIPTION_SCHEMA,
      id: crypto.randomUUID(),
      format: "text/csv",
      interpretation: crypto.randomUUID(),
      describes: { sha256: await sha256Hex(reportText), bytes: reportText.length },
      inputs: [{ ref: REF, describes: description.describes, interpretation: crypto.randomUUID() }],
    };
    files.store.set("data/report.csv", reportText);
    files.store.set("data/report.csv.gcmeta.json", new TextEncoder().encode(JSON.stringify(report)));
    const derived = (await readVerified(files, { id: report.id, path: "artifacts/data/report.csv" }, checkTable1Cells)).result;
    assert.deepEqual([derived.unverifiedInputs, derived.changedInputs], [["artifacts/data/book.xlsx"], []], "an invalid input is unverified, not changed");
  });

  it("keeps each input's verdict when a check hands back one object it reuses", async () => {
    const files = await bookFiles("Sales");
    const missing: DataDescription = { ...(await bookDescription("Missing")), id: crypto.randomUUID() };
    files.store.set("data/missing.xlsx", BOOK);
    files.store.set("data/missing.xlsx.gcmeta.json", new TextEncoder().encode(JSON.stringify(missing)));
    const present = await bookDescription("Sales");
    files.store.set(DESCRIPTION_KEY, new TextEncoder().encode(JSON.stringify(present)));
    const inputOf = (description: DataDescription, path: string): Input => ({
      ref: { id: description.id, path },
      describes: description.describes,
      interpretation: description.interpretation,
    });
    const reportText = new TextEncoder().encode("month\nJan\n");
    const report: DataDescription = {
      schema: DESCRIPTION_SCHEMA,
      id: crypto.randomUUID(),
      format: "text/csv",
      interpretation: crypto.randomUUID(),
      describes: { sha256: await sha256Hex(reportText), bytes: reportText.length },
      inputs: [inputOf(missing, "artifacts/data/missing.xlsx"), inputOf(present, REF.path)],
    };
    files.store.set("data/report.csv", reportText);
    files.store.set("data/report.csv.gcmeta.json", new TextEncoder().encode(JSON.stringify(report)));
    const scratch: Record<string, unknown> = {};
    const reusing: CheckCells = async (checked, primary) => {
      Object.keys(scratch).forEach((key) => delete scratch[key]);
      return Object.assign(scratch, await checkTable1Cells(checked, primary));
    };
    const result = (await readVerified(files, { id: report.id, path: "artifacts/data/report.csv" }, reusing)).result;
    assert.deepEqual([result.state, result.unverifiedInputs], ["unverified", ["artifacts/data/missing.xlsx"]]);
  });

  it("checks a workbook named by many inputs once, never two checks at a time", async () => {
    const files = await bookFiles("Sales");
    const description = await bookDescription("Sales");
    const other: DataDescription = { ...(await bookDescription("Other", OTHER_BOOK)), id: crypto.randomUUID() };
    files.store.set("data/other.xlsx", OTHER_BOOK);
    files.store.set("data/other.xlsx.gcmeta.json", new TextEncoder().encode(JSON.stringify(other)));
    const otherInput = { ref: { id: other.id, path: "artifacts/data/other.xlsx" }, describes: other.describes, interpretation: other.interpretation };
    const reportText = new TextEncoder().encode("month\nJan\n");
    const input = { ref: REF, describes: description.describes, interpretation: description.interpretation };
    const report: DataDescription = {
      schema: DESCRIPTION_SCHEMA,
      id: crypto.randomUUID(),
      format: "text/csv",
      interpretation: crypto.randomUUID(),
      describes: { sha256: await sha256Hex(reportText), bytes: reportText.length },
      inputs: [
        ...Array.from({ length: REPEATED_INPUTS }, (_, at) => ({ ...input, ref: { ...REF, id: at % 2 === 0 ? REF.id : REF.id.toUpperCase() } })),
        otherInput,
      ],
    };
    files.store.set("data/report.csv", reportText);
    files.store.set("data/report.csv.gcmeta.json", new TextEncoder().encode(JSON.stringify(report)));
    files.store.set(DESCRIPTION_KEY, new TextEncoder().encode(JSON.stringify(description)));
    const seen = { calls: 0, running: 0, most: 0 };
    const counting: CheckCells = async (checked, primary) => {
      seen.calls += 1;
      seen.running += 1;
      seen.most = Math.max(seen.most, seen.running);
      const verdict = await checkTable1Cells(checked, primary);
      await new Promise((resolve) => setTimeout(resolve, CHECK_HOLD_MS));
      seen.running -= 1;
      return verdict;
    };
    assert.equal((await readVerified(files, { id: report.id, path: "artifacts/data/report.csv" }, counting)).result.state, "fresh");
    assert.deepEqual([seen.calls, seen.most], [2, 1]);
  });
});

describe("importData, confirm and accept with a cells check", () => {
  it("importData refuses a reading naming a sheet the bytes lack, and imports one naming a sheet they have", async () => {
    const files = writableBytes({});
    const { schema, id, describes, interpretation, ...draft } = await bookDescription("Missing");
    assert.ok(schema && id && describes && interpretation);
    await assert.rejects(
      importData(files, "artifacts/data", "book.xlsx", BOOK, draft, checkTable1Cells),
      /names the sheet "Missing", which the workbook lacks/,
    );
    assert.equal(files.store.size, 0);
    const { ref } = await importData(files, "artifacts/data", "book.xlsx", BOOK, { ...draft, parts: reading(XLSX_FORMAT, "Sales").parts }, checkTable1Cells);
    assert.equal((await readVerified(files, ref, checkTable1Cells)).result.state, "fresh");
    await importData(files, "artifacts/data", "book.xlsx", BOOK, draft);
  });

  it("confirm works on a workbook reading once its sheet is checked", async () => {
    const files = await bookFiles("Sales");
    const { token } = await readVerified(files, REF, checkTable1Cells);
    assert.ok(token !== null);
    const answer: ConfirmChange = { parts: [{ part: PART_ID, settings: ["headerRows"] }] };
    await assert.rejects(confirm(files, REF, token, answer));
    const { token: next } = await confirm(files, REF, token, answer, checkTable1Cells);
    const lacked: ConfirmChange = { parts: [{ part: PART_ID, settings: ["csv"] }] };
    const before = files.store.get(DESCRIPTION_KEY);
    await assert.rejects(confirm(files, REF, next, lacked, checkTable1Cells), /has no csv to confirm/);
    assert.equal(files.store.get(DESCRIPTION_KEY), before, "a workbook's reading has no CSV settings to confirm");
  });

  it("confirm refuses a setting a CSV reading leaves out, with a check or without one, and writes nothing", async () => {
    const lacking: ConfirmChange = { parts: [{ part: PART_ID, settings: ["headerRows", "sheet"] }] };
    const unchecked = await imported();
    await refusesUnchanged(unchecked.files, () => confirm(unchecked.files, unchecked.ref, unchecked.token, lacking), /has no sheet to confirm/);
    const checked = await imported();
    await refusesUnchanged(checked.files, () => confirm(checked.files, checked.ref, checked.token, lacking, checkTable1Cells), /has no sheet to confirm/);
  });

  it("confirm with a check reports an unknown part as such, not as lacking the setting", async () => {
    const { files, ref, token } = await imported();
    const unknownPart: ConfirmChange = { parts: [{ part: UNKNOWN_PART_ID, settings: ["sheet"] }] };
    await refusesUnchanged(files, () => confirm(files, ref, token, unknownPart, checkTable1Cells), /no part/);
  });

  it("accept checks the sheet when it verifies, so an answer on an unchanged workbook is taken", async () => {
    const files = await bookFiles("Sales");
    const { token } = await readVerified(files, REF, checkTable1Cells);
    assert.ok(token !== null);
    const derivedFrom = { describes: (await readFiles(files, REF, [])).primary.snapshot, members: [], discarded: [] };
    const rebuilt = { format: XLSX_FORMAT, parts: (await bookDescription("Sales")).parts };
    const answer: ConfirmChange = { parts: [{ part: PART_ID, settings: ["headerRows"] }] };
    await accept(files, REF, token, rebuilt, derivedFrom, { answer }, checkTable1Cells);
    assert.equal((await readVerified(files, REF, checkTable1Cells)).result.state, "fresh");
  });

  it("accept refuses rebuilding a workbook's reading as CSV, and writes nothing", async () => {
    const files = await bookFiles("Sales");
    const { token } = await readVerified(files, REF, checkTable1Cells);
    assert.ok(token !== null);
    const before = files.store.get(DESCRIPTION_KEY);
    const derivedFrom = { describes: (await readFiles(files, REF, [])).primary.snapshot, members: [], discarded: [] };
    const csvTable = { range: "A1:B3", headerRows: 1, csv: { delimiter: "," }, fields: [{ column: "A", role: "label" }] };
    const rebuilt = { format: "text/csv", parts: [{ id: PART_ID, kind: "table", extensions: { "table@1": csvTable } }] };
    const answer: ConfirmChange = { parts: [{ part: PART_ID, settings: ["csv"] }] };
    const refused = (error: unknown): boolean => error instanceof AcceptRefusedError && /is read as CSV, and the file is a workbook/.test(error.reason);
    await assert.rejects(accept(files, REF, token, rebuilt, derivedFrom, { answer }, checkTable1Cells), refused);
    assert.equal(files.store.get(DESCRIPTION_KEY), before);
  });

  it("accept refuses reading a workbook too large to open as CSV, and writes nothing", async () => {
    const files = await bookFiles("Sales");
    files.store.set(BOOK_KEY, bigBook());
    const { token } = await readVerified(files, REF, checkTable1Cells);
    assert.ok(token !== null);
    const before = files.store.get(DESCRIPTION_KEY);
    const derivedFrom = { describes: (await readFiles(files, REF, [])).primary.snapshot, members: [], discarded: [] };
    const rebuilt = { format: "text/csv", parts: reading("text/csv", undefined).parts };
    const refused = (error: unknown): boolean =>
      error instanceof AcceptRefusedError && /could not be checked against the file's bytes/.test(error.reason) && !/sheet/.test(error.reason);
    await assert.rejects(accept(files, REF, token, rebuilt, derivedFrom, {}, checkTable1Cells), refused);
    assert.equal(files.store.get(DESCRIPTION_KEY), before);
  });

  it("accept takes a rebuilt reading whose sheet the new bytes have, and refuses one naming a sheet they lack", async () => {
    const files = await bookFiles("Sales");
    files.store.set(BOOK_KEY, OTHER_BOOK);
    const { token } = await readVerified(files, REF, checkTable1Cells);
    assert.ok(token !== null);
    const derivedFrom = { describes: (await readFiles(files, REF, [])).primary.snapshot, members: [], discarded: [] };
    const rebuilt = (sheet: string) => ({ format: XLSX_FORMAT, parts: reading(XLSX_FORMAT, sheet).parts });
    const refused = (error: unknown): boolean => error instanceof AcceptRefusedError && /names the sheet "Sales", which the workbook lacks/.test(error.reason);
    await assert.rejects(accept(files, REF, token, rebuilt("Sales"), derivedFrom, {}, checkTable1Cells), refused);
    await accept(files, REF, token, rebuilt("Other"), derivedFrom, {}, checkTable1Cells);
    assert.equal((await readVerified(files, REF, checkTable1Cells)).result.state, "fresh");
  });

  it("accept without a check refuses unchecked cells before judging what the caller keeps, as it did", async () => {
    const files = await bookFiles("Sales");
    files.store.set(BOOK_KEY, OTHER_BOOK);
    const { token } = await readVerified(files, REF);
    assert.ok(token !== null);
    const derivedFrom = { describes: (await readFiles(files, REF, [])).primary.snapshot, members: [], discarded: [] };
    const rebuilt = { format: XLSX_FORMAT, parts: reading(XLSX_FORMAT, "Ghost").parts };
    const keepConfirmed: ConfirmChange = { parts: [{ part: PART_ID, settings: ["sheet"] }] };
    const refused = (error: unknown): boolean => error instanceof AcceptRefusedError && /cannot be checked yet/.test(error.reason);
    await assert.rejects(accept(files, REF, token, rebuilt, derivedFrom, { keepConfirmed }), refused);
  });
});

const cannotTell: CheckCells = async () => unknownCells();

describe("cells check: cases left from its review", () => {
  it("importData takes a reading its check cannot tell about, and readVerified with that check reports it unverified", async () => {
    const files = writableBytes({});
    const { schema, id, describes, interpretation, ...draft } = await bookDescription("Sales");
    assert.ok(schema && id && describes && interpretation);
    const asked = mock.fn(cannotTell);
    const { ref } = await importData(files, "artifacts/data", "book.xlsx", BOOK, draft, asked);
    assert.equal(asked.mock.callCount(), 1, "importData asked the check");
    assert.equal((await readVerified(files, ref, asked)).result.state, "unverified");
    assert.equal(asked.mock.callCount(), 2, "readVerified asked the check");
    assert.equal((await readVerified(files, ref, checkTable1Cells)).result.state, "fresh");
  });

  it("finds a dataset-wide reading's sheet absent beside a part reading whose sheet is present", async () => {
    const absent = { kind: "absent", problem: 'names the sheet "Missing", which the workbook lacks' };
    const description = { ...reading(XLSX_FORMAT, "Sales"), extensions: { "table@1": table("Missing") } };
    assert.deepEqual(await checkReading(description, BOOK), absent);
    const reversed = { ...reading(XLSX_FORMAT, "Missing"), extensions: { "table@1": table("Sales") } };
    assert.deepEqual(await checkReading(reversed, BOOK), absent, "a part's sheet absent beside a dataset-wide one present");
    const files = await bookFiles("Sales");
    const stored = { ...(await bookDescription("Sales")), extensions: { "table@1": table("Missing") } };
    files.store.set(DESCRIPTION_KEY, new TextEncoder().encode(JSON.stringify(stored)));
    assert.equal((await readVerified(files, REF, checkTable1Cells)).result.state, "invalid");
  });

  it("makes workbook bytes described as text/csv, with CSV settings and no sheet, invalid with a check", async () => {
    const asCsv = { ...(await bookDescription(undefined)), format: "text/csv", parts: reading("text/csv", undefined).parts };
    const files = writableBytes({ [BOOK_KEY]: BOOK, [DESCRIPTION_KEY]: new TextEncoder().encode(JSON.stringify(asCsv)) });
    assert.equal((await readVerified(files, REF)).result.state, "fresh", "without a check, as it always was");
    const verified = await readVerified(files, REF, checkTable1Cells);
    assert.equal(verified.result.state, "invalid");
    assert.match(verified.problem ?? "", /is read as CSV, and the file is a workbook/);
  });
});
