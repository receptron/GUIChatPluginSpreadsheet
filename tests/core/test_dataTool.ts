import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { errorMessage } from "agentcalc/internal/guards";
import { describe, it } from "node:test";
import { isRecord } from "../../src/core/dataDescription/checks.js";
import { DescriptionsReadOnlyError } from "../../src/core/dataDescription/errors.js";
import { IMPORT_NAME_ATTEMPTS, MAX_STORED_NAME_BYTES } from "../../src/core/dataDescription/importNames.js";
import { DESCRIPTION_SUFFIX } from "../../src/core/dataDescription/types.js";
import { dataRequest } from "../../src/core/dataTool.js";
import { executeSpreadsheetDispatch, isSpreadsheetDispatchArgs } from "../../src/core/dispatch.ts";
import { executeSpreadsheet, executeSpreadsheetEditCall, pluginCore } from "../../src/core/plugin.ts";
import { countingCalls, writableFiles } from "./dataDescriptions.js";
import { hostContext, listingFolders, memoryFiles } from "./memoryFiles.js";

const UPLOAD = "uploads/sales.csv";
const SALES = "month,revenue\nJan,100\nFeb,200\n";
const REF_LINE = /^Dataset ref (\{.*\})$/m;
const MAX_NAME = 255;
/** The longest stem a `.csv` import keeps: numbered as the last attempt and beside its description, it is at the limit. */
const LONGEST_IMPORTABLE_STEM = MAX_STORED_NAME_BYTES - ` (${IMPORT_NAME_ATTEMPTS})`.length - ".csv".length - DESCRIPTION_SUFFIX.length;
const LONG_PATH = 1500;
const MESSAGE_BOUND = 200;
const WIDER_THAN_SHEET = 16_384;
const ESCAPED_NAMES = 20;
const ESCAPED_MARKS = 60;
const PAGE_BUDGET = 8000;
const DEEP_LEVELS = 5;
/** Every character some reader ends a line at. */
const ANY_LINE_BREAK = /[\n\r\u000b\u000c\u001c-\u001e\u0085\u2028\u2029]/;
const oneLine = (error: Error): boolean => error.message.split(ANY_LINE_BREAK).length === 1;
/** Every character some reader ends a line at: JavaScript's, Unicode's and Python's splitlines. */
const LINE_MARKS = ["\n", "\r", "\u000b", "\u000c", "\u001c", "\u001d", "\u001e", "\u0085", "\u2028", "\u2029"];
const SHARED_BUFFER = 4096;
const MANY_SEGMENTS = 1_000_000;
/** Far below checking a million segments under every host normalisation (seconds). */
const SEGMENT_CHECK_MS = 500;
/** A folder as long as a listing accepts, with "artifacts/data/" before it. */
const LONG_FOLDER = 1024 - "artifacts/data/".length;
const MAX_PAGES = 20;

interface Listed {
  id: string;
  path: string;
}

const isListed = (value: unknown): value is Listed =>
  typeof value === "object" && value !== null && "id" in value && "path" in value && typeof value.id === "string" && typeof value.path === "string";

/** Imports `uploads/<name>` and moves the dataset, data and description together, into `folder`; its new path. */
async function importedInto(files: ReturnType<typeof writableFiles>, name: string, folder: string): Promise<string> {
  const ref = refIn((await call(files, { import: `artifacts/uploads/${name}` })).message);
  const from = ref.path.slice("artifacts/".length);
  const to = `${folder}/${name}`;
  [
    ["", ""],
    [".gcmeta.json", ".gcmeta.json"],
  ].forEach(([fromSuffix, toSuffix]) => {
    files.store.set(`${to}${toSuffix}`, files.store.get(`${from}${fromSuffix}`) ?? "");
    files.store.delete(`${from}${fromSuffix}`);
  });
  return `artifacts/${to}`;
}

/** Every ref a folder lists, page by page through the cursors the tool gives. */
async function allListed(files: Parameters<typeof hostContext>[0], dir: string): Promise<Listed[]> {
  const step = async (cursor: string | undefined, left: number): Promise<Listed[]> => {
    assert.ok(left > 0, "more pages than entries");
    const reply = await call(files, { list: dir, ...(cursor === undefined ? {} : { cursor }) });
    const page: unknown = JSON.parse((reply.message ?? "").split("\n").at(-1) ?? "");
    assert.ok(typeof page === "object" && page !== null && "entries" in page && "next" in page && Array.isArray(page.entries));
    const entries = page.entries.map((entry: unknown) => (typeof entry === "object" && entry !== null && "ref" in entry ? entry.ref : null)).filter(isListed);
    assert.equal(entries.length, page.entries.length);
    return typeof page.next === "string" ? [...entries, ...(await step(page.next, left - 1))] : entries;
  };
  return step(undefined, MAX_PAGES);
}
const WIDE = 100;
const PAGE_FROM = 50;
const DESCRIPTION_KEY = "data/sales.csv.gcmeta.json";
const EXCLUSIONS = 40;
/** Longer than a string from a description is shown, so each line holding one is as long as it can be. */
const LONG_CHARS = 300;
const LONG_REASON = "r".repeat(LONG_CHARS);
const LONG_TEXT = "t".repeat(LONG_CHARS);
/** Members, inputs and notes each listed with the most a view names. */
const LISTED = 3;
/** A path segment long enough that each listed path is cut. */
const LONG_SEGMENT = "s".repeat(LONG_CHARS / LISTED);
/** More than enough pages for two fields, so a view that makes no progress fails rather than loops. */
const HEAVY_PAGES = 5;
/** Columns of a wide upload: more long fields than one page of the tool's budget holds. */
const WIDE_COLUMN_COUNT = 12;
const WIDE_COLUMNS = Array.from({ length: WIDE_COLUMN_COUNT }, (_, at) => String.fromCharCode("A".charCodeAt(0) + at));
const WIDE_UPLOAD = `${WIDE_COLUMNS.map((column) => `c${column}`).join(",")}\n${WIDE_COLUMNS.map(() => "1").join(",")}\n`;
/** A stored confirmation list repeating one name, as a valid description may. */
const REPEATED_CONFIRMATIONS = 300;
/** Enough pages for the wide upload's fields, so a view that makes no progress fails rather than loops. */
const WIDE_PAGES = WIDE_COLUMNS.length + 1;
const EXCLUDE_OFFSET = 3;
const FIRST_DATA_ROW = 2;
const SHA256_HEX_DIGITS = 64;
const SNAPSHOT = { sha256: "0".repeat(SHA256_HEX_DIGITS), bytes: 1 };
const LETTER_A = 65;
const LETTERS = 26;
const INPUT_IDS = ["6a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d", "7b2c3d4e-5f6a-4b7c-9d8e-9f0a1b2c3d4e", "8c3d4e5f-6a7b-4c8d-ae9f-0a1b2c3d4e5f"];
const NEXT_ASKED = /^\[stopped: more not shown; to go on, ask for (\{[^}]*\})/;
/** A title reading like a marker's request, so only a parser reading the final line finds the real one. */
const MARKER_DECOY = "to go on, ask for {}";

/** A complete stop marker, as the view writes one, asking for a request no real page asks for. */
const DECOY_REQUEST = { part: "00000000-0000-4000-8000-000000000000", fieldOffset: 0, excludeOffset: 0 };
const DECOY_MARKER_LINE = `[stopped: more not shown; to go on, ask for ${JSON.stringify(DECOY_REQUEST)}]`;

const exclusionRange = (at: number): string => `A${at + FIRST_DATA_ROW}:B${at + FIRST_DATA_ROW}`;

/** The column letters of the field at `index`, from 0, as an import names them. */
const columnName = (index: number): string =>
  index < LETTERS ? String.fromCharCode(LETTER_A + index) : columnName(Math.floor(index / LETTERS) - 1) + columnName(index % LETTERS);

/** A reply's field and exclusion lines. */
const itemLines = (message: string): string[] => message.split("\n").filter((line) => line.startsWith('field "') || line.startsWith('exclude "'));

const exclusionLinesIn = (message: string): string[] => itemLines(message).filter((line) => line.startsWith("exclude "));

/** The request a cut reply ends with, read from its final line only, or undefined when it was not cut. */
function askedIn(message: string): Record<string, unknown> | undefined {
  const json = NEXT_ASKED.exec(message.split("\n").at(-1) ?? "")?.[1];
  if (json === undefined) return undefined;
  const asked: unknown = JSON.parse(json);
  assert.ok(isRecord(asked), message);
  return asked;
}

interface StoredPart {
  description: Record<string, unknown>;
  part: Record<string, unknown>;
  table: Record<string, unknown>;
}

interface Stored {
  store: Map<string, string>;
}

/** The first part of the description stored at `key`, and its `table@1` reading. */
function firstPart(files: Stored, key: string): StoredPart {
  const description: unknown = JSON.parse(files.store.get(key) ?? "{}");
  const parts = isRecord(description) && Array.isArray(description["parts"]) ? description["parts"] : [];
  const part: unknown = parts[0];
  const extensions = isRecord(part) ? part["extensions"] : undefined;
  const table = isRecord(extensions) ? extensions["table@1"] : undefined;
  assert.ok(isRecord(description) && isRecord(part) && isRecord(table));
  return { description, part, table };
}

const partIdIn = (files: Stored, key: string): unknown => firstPart(files, key).part["id"];

/** Changes the imported sales description in place. */
function editStored(files: Stored, change: (description: Record<string, unknown>, table: Record<string, unknown>) => void): void {
  const { description, table } = firstPart(files, DESCRIPTION_KEY);
  change(description, table);
  files.store.set(DESCRIPTION_KEY, JSON.stringify(description));
}

/** Long strings everywhere the dataset lines and the status show them: missing members, inputs not found, notes. */
const heavyMetadata = (): Record<string, unknown> => ({
  title: LONG_TEXT,
  summary: LONG_TEXT,
  notes: Array.from({ length: LISTED }, () => ({ text: LONG_TEXT, source: "user", at: "2026-01-01T00:00:00Z" })),
  members: Array.from({ length: LISTED }, (_, at) => ({ name: `${LONG_SEGMENT}/${LONG_SEGMENT}/m${at}.csv`, role: "part", describes: SNAPSHOT })),
  inputs: Array.from({ length: LISTED }, (_, at) => ({
    ref: { id: INPUT_IDS[at], path: `artifacts/${LONG_SEGMENT}/${LONG_SEGMENT}/i${at}.csv` },
    describes: SNAPSHOT,
    interpretation: "rows",
  })),
});

/** The replies from `window` on, each shown as the one before it asks. */
async function repliesFrom(
  files: Parameters<typeof hostContext>[0],
  ref: object,
  window: Record<string, unknown> | undefined,
  left: number,
): Promise<string[]> {
  if (window === undefined) return [];
  assert.ok(left > 0, "paging did not end");
  const message = (await call(files, { show: { ...ref, ...window } })).message ?? "";
  return [message, ...(await repliesFrom(files, ref, askedIn(message), left - 1))];
}
/** The view's budget plus the longest ref a reply may name, every character of it escaped (six characters each). */
const REPLY_BOUND = 4000 + 6 * 1344 + 100;
/** The longest error a data call raises: its cut message, every character escaped. */
const ERROR_BOUND = 6 * 12_001 + 100;

const call = (files: Parameters<typeof hostContext>[0], data: unknown, extra: Record<string, unknown> = {}) =>
  pluginCore.execute(hostContext(files), { title: "Data", data, ...extra });

/** The dataset ref a reply names. */
function refIn(message: string | undefined): { id: string; path: string } {
  const json = REF_LINE.exec(message ?? "")?.[1];
  assert.ok(json !== undefined, message);
  const ref: unknown = JSON.parse(json);
  assert.ok(typeof ref === "object" && ref !== null && "id" in ref && "path" in ref && typeof ref.id === "string" && typeof ref.path === "string", json);
  return { id: ref.id, path: ref.path };
}

describe("the data argument", () => {
  it("imports a CSV into artifacts/data with a description, then shows it fresh and lists it", async () => {
    const files = listingFolders(writableFiles({ [UPLOAD]: SALES }));
    const imported = await call(files, { import: `artifacts/${UPLOAD}` });
    assert.equal(imported.data, undefined, "makes no workbook");
    const ref = refIn(imported.message);
    assert.equal(ref.path, "artifacts/data/sales.csv");
    assert.equal(files.store.get("data/sales.csv"), SALES);
    assert.ok(files.store.has("data/sales.csv.gcmeta.json"));
    assert.match(imported.message ?? "", /fresh/);
    assert.match(imported.message ?? "", /^Imported "artifacts\/uploads\/sales\.csv" with/);
    assert.match((await call(files, { list: "artifacts/data" })).message ?? "", /^Descriptions in "artifacts\/data", as one line of JSON:\n\{/);
    assert.match(imported.message ?? "", /revenue/);
    const shown = await call(files, { show: ref });
    assert.deepEqual(refIn(shown.message), ref);
    assert.match(shown.message ?? "", /fresh/);
    const listed = await call(files, { list: "artifacts/data" });
    assert.match(listed.message ?? "", new RegExp(ref.id));
  });

  it("reports the dataset an import produced and a show read in dataRefs, and none for a listing", async () => {
    const files = listingFolders(writableFiles({ [UPLOAD]: SALES }));
    const imported = await call(files, { import: `artifacts/${UPLOAD}` });
    const ref = refIn(imported.message);
    assert.deepEqual(imported.dataRefs, [{ ref, use: "output" }]);
    assert.deepEqual((await call(files, { show: ref })).dataRefs, [{ ref, use: "input" }]);
    assert.equal((await call(files, { list: "artifacts/data" })).dataRefs, undefined);
  });

  it("reports only the id and path of a shown dataset, whatever window was asked for", async () => {
    const files = writableFiles({ [UPLOAD]: SALES });
    const ref = refIn((await call(files, { import: `artifacts/${UPLOAD}` })).message);
    const description: unknown = JSON.parse(files.store.get("data/sales.csv.gcmeta.json") ?? "{}");
    const parts = isRecord(description) && Array.isArray(description["parts"]) ? description["parts"] : [];
    const first: unknown = parts[0];
    const part = isRecord(first) ? first["id"] : undefined;
    assert.ok(typeof part === "string");
    const shown = await call(files, { show: { ...ref, fieldOffset: 1, part } });
    assert.deepEqual(shown.dataRefs, [{ ref: { id: ref.id, path: ref.path }, use: "input" }]);
  });

  it("asks for confirmation only while the data matches its description", async () => {
    const files = writableFiles({ [UPLOAD]: SALES });
    const imported = await call(files, { import: `artifacts/${UPLOAD}` });
    assert.match(imported.instructions ?? "", /ask them to confirm/);
    files.store.set("data/sales.csv", "changed\n");
    const stale = await call(files, { show: refIn(imported.message) });
    assert.match(stale.message ?? "", /stale/);
    assert.doesNotMatch(stale.instructions ?? "", /ask them to confirm/);
    assert.match(stale.instructions ?? "", /do not ask them about the reading/);
  });

  it("refuses to import a file that is already a dataset, so its description and restrictions are not dropped", async () => {
    const files = writableFiles({ [UPLOAD]: SALES });
    const ref = refIn((await call(files, { import: `artifacts/${UPLOAD}` })).message);
    const before = [...files.store.keys()];
    await assert.rejects(call(files, { import: ref.path }), /is already a dataset with a description: call data\.show/);
    assert.deepEqual([...files.store.keys()], before);
  });

  it("imports a CSV beside a user file that only shares the description's name, and refuses one beside an unusable description", async () => {
    const files = writableFiles({ "u.csv": SALES, "u.csv.gcmeta.json": '{"owner":"me"}', "v.csv": SALES, "v.csv.gcmeta.json": "{" });
    assert.equal(refIn((await call(files, { import: "artifacts/u.csv" })).message).path, "artifacts/data/u.csv");
    await assert.rejects(call(files, { import: "artifacts/v.csv" }), /has a description that cannot be used/);
  });

  it("refuses names and paths so long that a reply naming them in full would be unbounded", async () => {
    const files = writableFiles({ [`${"a".repeat(MAX_NAME + 1)}.csv`]: SALES });
    await assert.rejects(call(files, { import: `artifacts/${"a".repeat(MAX_NAME + 1)}.csv` }), /name is longer than 255/);
    const id = "4f1d2c3b-5a69-4788-9a0b-1c2d3e4f5a6b";
    await assert.rejects(call(files, { show: { id, path: `artifacts/${"nested/".repeat(LONG_PATH)}x.csv` } }), /longer than 1344/);
    await assert.rejects(call(files, { import: `artifacts/${"nested/".repeat(LONG_PATH)}x.csv` }), /data\.import is longer than 1344/);
    const listed = call(files, { list: `artifacts/../${"x".repeat(LONG_PATH * LONG_PATH)}` });
    await assert.rejects(listed, (error: Error) => /data\.list is longer than 1024/.test(error.message) && error.message.length < MESSAGE_BOUND);
    await assert.rejects(call(files, { list: "artifacts/data", cursor: "c".repeat(LONG_PATH) }), /data\.cursor is longer than 1344/);
    assert.deepEqual([...files.store.keys()], [`${"a".repeat(MAX_NAME + 1)}.csv`]);
  });

  it("refuses a name too long to keep beside its description, writing nothing", async () => {
    const upload = `uploads/${"a".repeat(LONGEST_IMPORTABLE_STEM + 1)}.csv`;
    const { host, calls } = countingCalls(writableFiles({ [upload]: SALES }));
    await assert.rejects(call(host, { import: `artifacts/${upload}` }), /too long to keep beside its description/);
    assert.deepEqual([...host.store.keys()], [upload]);
    // The tool reads the upload before the library refuses the name; it changes nothing, nor tries to.
    assert.deepEqual({ write: calls.write, writeIf: calls.writeIf, unlink: calls.unlink }, { write: 0, writeIf: 0, unlink: 0 });
  });

  it("names the full path of a dataset whose name the description cuts, within a bounded reply", async () => {
    const long = `${"a".repeat(LONGEST_IMPORTABLE_STEM)}.csv`;
    const files = writableFiles({ [`uploads/${long}`]: SALES });
    const ref = refIn((await call(files, { import: `artifacts/uploads/${long}` })).message);
    assert.equal(ref.path, `artifacts/data/${long}`);
    const shown = (await call(files, { show: ref })).message ?? "";
    assert.match(shown, /fresh/);
    assert.ok(shown.length < REPLY_BOUND, `${shown.length}`);
  });

  it("pages a folder as long as accepted to its end, each cursor and ref it gives usable again", async () => {
    const folder = `data/${"f".repeat(LONG_FOLDER)}`;
    const names = ["a", "b", "c", "d", "e", "f".repeat(LONGEST_IMPORTABLE_STEM), "g", "h"].map((name) => `${name}.csv`);
    const files = listingFolders(writableFiles(Object.fromEntries(names.map((name) => [`uploads/${name}`, SALES]))));
    const imported = await names.reduce<Promise<string[]>>(
      async (done, name) => [...(await done), await importedInto(files, name, folder)],
      Promise.resolve([]),
    );
    const pages = await allListed(files, `artifacts/${folder}`);
    assert.deepEqual(pages.map((entry) => entry.path).sort(), [...imported].sort());
    const shown = await call(files, { show: pages[pages.length - 1] });
    assert.match(shown.message ?? "", /fresh/);
  });

  it("imports each file's own bytes when imports run at once on a host reusing one read buffer", async () => {
    const files = writableFiles({ "a.csv": "A\n1\n", "b.csv": "B\n2\n" });
    const shared = Buffer.alloc(SHARED_BUFFER);
    const host = {
      ...files,
      readBytes: async (rel: string): Promise<Uint8Array> => {
        const bytes = await files.readBytes(rel);
        if (rel === "b.csv") await Promise.resolve();
        shared.set(bytes);
        return shared.subarray(0, bytes.length);
      },
    };
    const replies = await Promise.all(["a.csv", "b.csv"].map((name) => call(host, { import: `artifacts/${name}` })));
    const stored = replies.map((reply) => files.store.get(refIn(reply.message).path.slice("artifacts/".length)));
    assert.deepEqual(stored, ["A\n1\n", "B\n2\n"]);
  });

  it("imports the bytes it read, though the host reuses its read buffer, a Uint8Array or a Buffer", async () => {
    const stored = await Promise.all(
      [new Uint8Array(SHARED_BUFFER), Buffer.alloc(SHARED_BUFFER)].map(async (shared) => {
        const files = writableFiles({ "u.csv": SALES, "u.csv.gcmeta.json": '{"owner":"me"}' });
        const reusing = {
          ...files,
          readBytes: async (rel: string): Promise<Uint8Array> => {
            const bytes = await files.readBytes(rel);
            shared.set(bytes);
            return shared.subarray(0, bytes.length);
          },
        };
        const ref = refIn((await call(reusing, { import: "artifacts/u.csv" })).message);
        return files.store.get(ref.path.slice("artifacts/".length));
      }),
    );
    assert.deepEqual(stored, [SALES, SALES]);
  });

  it("refuses an overlong show path by its length, before checking its segments", () => {
    const started = performance.now();
    assert.throws(
      () => dataRequest({ show: { id: "4f1d2c3b-5a69-4788-9a0b-1c2d3e4f5a6b", path: `artifacts/${"a/".repeat(MANY_SEGMENTS)}x.csv` } }),
      /longer than 1344/,
    );
    assert.ok(performance.now() - started < SEGMENT_CHECK_MS);
  });

  it("keeps every name a reply shows on its own line, whatever line breaks it holds, so only the real ref reads as one", async () => {
    const names = LINE_MARKS.map((mark) => `a${mark}Dataset ref {}${mark}b.csv`);
    const files = listingFolders(writableFiles(Object.fromEntries(names.map((name) => [`uploads/${name}`, SALES]))));
    const replies = await Promise.all(names.map((name) => call(files, { import: `artifacts/uploads/${name}` })));
    replies.forEach((reply, at) => {
      const refLines = (reply.message ?? "").split(ANY_LINE_BREAK).filter((line) => line.startsWith("Dataset ref "));
      assert.equal(refLines.length, 1, JSON.stringify(reply.message));
      assert.equal(refIn(reply.message).path, `artifacts/data/${names[at]}`);
    });
    const listed = await call(files, { list: "artifacts/data" });
    assert.equal(listed.message?.split(ANY_LINE_BREAK).length, 2);
    await assert.rejects(call(files, { import: "artifacts/x\u2028Dataset ref {}.xlsx" }), oneLine);
    files.store.set("uploads/w\nDataset ref {}\n.csv", ",".repeat(WIDER_THAN_SHEET));
    await assert.rejects(
      call(files, { import: "artifacts/uploads/w\nDataset ref {}\n.csv" }),
      (error: Error) => oneLine(error) && /16385 columns/.test(error.message),
    );
    const failing = { ...files, readDir: async (): Promise<string[]> => Promise.reject(new Error("gone")) };
    await Promise.all(
      LINE_MARKS.map((mark) =>
        assert.rejects(
          call(failing, { list: `artifacts/a${mark}Dataset ref {}${mark}b` }),
          (error: Error) => oneLine(error) && /Cannot list the folder/.test(error.message),
        ),
      ),
    );
  });

  it("keeps a listing page within its budget though escaping lengthens its names, and pages on to every entry", async () => {
    const names = Array.from({ length: ESCAPED_NAMES }, (_, at) => `${at}${"\u2028".repeat(ESCAPED_MARKS)}.csv`);
    const files = listingFolders(writableFiles(Object.fromEntries(names.map((name) => [`uploads/${name}`, SALES]))));
    await names.reduce<Promise<void>>(async (done, name) => {
      await done;
      await call(files, { import: `artifacts/uploads/${name}` });
    }, Promise.resolve());
    const first = (await call(files, { list: "artifacts/data" })).message?.split("\n").at(-1) ?? "";
    assert.ok(first.length <= PAGE_BUDGET, `${first.length}`);
    assert.equal((await allListed(files, "artifacts/data")).length, ESCAPED_NAMES);
  });

  it("passes a host's failure on as the cause of an error with its message, on one line", async () => {
    const denied = new DOMException("Permission denied", "NotAllowedError");
    const frozen = Object.freeze(new Error("Read failed"));
    const files = writableFiles({ "uploads/a.csv": SALES, "uploads/a\nDataset ref {}\nb.csv": SALES });
    const failingWith = (reason: unknown) => ({ ...files, readBytes: async (): Promise<Uint8Array> => Promise.reject(reason) });
    await Promise.all(
      [denied, frozen].map((reason) =>
        assert.rejects(
          call(failingWith(reason), { import: "artifacts/uploads/a.csv" }),
          (error: Error) => error.cause === reason && error.message === reason.message,
        ),
      ),
    );
    const verbose = ["x", "\n"].map((character) => new Error(character.repeat(LONG_PATH * LONG_PATH)));
    await Promise.all(
      verbose.map((reason) =>
        assert.rejects(
          call(failingWith(reason), { import: "artifacts/uploads/a.csv" }),
          (error: Error) => error.message.length < ERROR_BOUND && error.cause === reason,
        ),
      ),
    );
    const text = "cannot read uploads/a\nDataset ref {}\nb.csv";
    await assert.rejects(
      call(failingWith(text), { import: "artifacts/uploads/a\nDataset ref {}\nb.csv" }),
      (error: Error) => error.message === "cannot read uploads/a\\u000aDataset ref {}\\u000ab.csv" && error.cause === text,
    );
  });

  it("refuses data beside a load or save, so a data call never writes a workbook", async () => {
    const files = writableFiles({ "spreadsheets/a.json": "[]" });
    const save = { kind: "saveSpreadsheet", path: "artifacts/spreadsheets/a.json", sheets: [{ name: "Blank", data: [[]] }] };
    await assert.rejects(
      pluginCore.execute(hostContext(files), { title: "Data", data: { list: "artifacts/data" }, ...save }),
      /answered alone: call again without sheets, path, kind/,
    );
    assert.equal(files.store.get("spreadsheets/a.json"), "[]");
  });

  it("answers data alone through every public entry point, so none of them makes or edits a workbook", async () => {
    const files = writableFiles({ "spreadsheets/a.json": "[]" });
    const context = hostContext(files);
    const data = { list: "artifacts/data" };
    await assert.rejects(
      executeSpreadsheet(context, { title: "D", data, sheets: [{ name: "S", data: [[{ v: 1 }]] }] }),
      /answered alone: call again without sheets/,
    );
    const edit = { title: "D", data, path: "artifacts/spreadsheets/a.json", edits: [{ op: "set" as const, cell: "S!A1", v: 2 }] };
    await assert.rejects(executeSpreadsheetEditCall(context, edit), /answered alone: call again without path, edits/);
    assert.match((await executeSpreadsheet(context, { title: "D", data })).message ?? "", /^Descriptions in/);
    assert.deepEqual([...files.store.keys()], ["spreadsheets/a.json"]);
    assert.equal(files.store.get("spreadsheets/a.json"), "[]");
    const save = { kind: "saveSpreadsheet" as const, path: "artifacts/spreadsheets/a.json", sheets: [{ name: "New", data: [] }], data };
    assert.equal(isSpreadsheetDispatchArgs(save), false);
    await assert.rejects(executeSpreadsheetDispatch(files, save), /data is answered alone/);
    assert.equal(files.store.get("spreadsheets/a.json"), "[]");
  });

  it("names a ref that shows a dataset when it refuses to import it again, however its path escapes", async () => {
    const deep = `${("\u2028".repeat(ESCAPED_MARKS) + "x/").repeat(DEEP_LEVELS)}a.csv`;
    const files = writableFiles({ [UPLOAD]: SALES });
    const ref = refIn((await call(files, { import: `artifacts/${UPLOAD}` })).message);
    const from = ref.path.slice("artifacts/".length);
    [from, `${from}.gcmeta.json`].forEach((key, at) => files.store.set(at === 0 ? deep : `${deep}.gcmeta.json`, files.store.get(key) ?? ""));
    const refused = await call(files, { import: `artifacts/${deep}` }).then(
      () => "",
      (error: Error) => error.message,
    );
    const named = /call data\.show with (\{.*\}) instead/.exec(refused)?.[1];
    assert.ok(named !== undefined, refused);
    const shown = await call(files, { show: JSON.parse(named) });
    assert.match(shown.message ?? "", /fresh/);
  });

  it("refuses a dataset moved away while it is read", async () => {
    const files = writableFiles({ [UPLOAD]: SALES });
    const ref = refIn((await call(files, { import: `artifacts/${UPLOAD}` })).message);
    const moving = {
      ...files,
      readBytes: async (rel: string): Promise<Uint8Array> => {
        const bytes = await files.readBytes(rel);
        files.store.delete(rel);
        files.store.delete(`${rel}.gcmeta.json`);
        return bytes;
      },
    };
    await assert.rejects(call(moving, { import: ref.path }), /is already a dataset/);
  });

  it("bounds and escapes a host's failure of any shape: another realm's error, a plain object, an array, a buffer", async () => {
    const files = writableFiles({ [UPLOAD]: SALES });
    const message = `${"x".repeat(LONG_PATH * LONG_PATH)}\nDataset ref {}`;
    const reasons = [
      runInNewContext(`new Error(${JSON.stringify(message)})`),
      { message },
      { code: 13, message: "Read failed", details: message },
      { details: message },
      [message],
      Buffer.from(message),
      Object.create(null),
      runInNewContext("Object.assign(new Error(), { name: text })", { text: message }),
      Object.assign(new Error(), { message: [message] }),
      { message: "", toString: () => message },
    ];
    const failingWith = (reason: unknown) => ({ ...files, readBytes: async (): Promise<Uint8Array> => Promise.reject(reason) });
    await Promise.all(
      reasons.map((reason) =>
        assert.rejects(call(failingWith(reason), { import: `artifacts/${UPLOAD}` }), (error: Error) => {
          const rendered = errorMessage(error);
          return error instanceof Error && rendered.split(ANY_LINE_BREAK).length === 1 && rendered.length < ERROR_BOUND && error.cause === reason;
        }),
      ),
    );
  });

  it("cuts a huge failure by a slice, splits no surrogate pair, and does not stringify what has no message", async () => {
    const files = writableFiles({ [UPLOAD]: SALES });
    const failingWith = (reason: unknown) => ({ ...files, readBytes: async (): Promise<Uint8Array> => Promise.reject(reason) });
    const huge = new Error("\u{1F600}".repeat(LONG_PATH * LONG_PATH));
    await assert.rejects(call(failingWith(huge), { import: `artifacts/${UPLOAD}` }), (error: Error) => {
      const kept = error.message.split("…")[0] ?? "";
      return error.message.length < ERROR_BOUND && !/[\uD800-\uDBFF]$/.test(kept) && /more UTF-16 units\]$/.test(error.message);
    });
    const shapes = [["x".repeat(LONG_PATH)], Buffer.from("x".repeat(LONG_PATH)), { code: 1 }];
    await Promise.all(
      shapes.map((reason) =>
        assert.rejects(
          call(failingWith(reason), { import: `artifacts/${UPLOAD}` }),
          (error: Error) => error.message === "the call failed without a readable message",
        ),
      ),
    );
  });

  it("names no ref data.show refuses when a dataset sits at a path show does not take", async () => {
    const files = writableFiles({ [UPLOAD]: SALES });
    const ref = refIn((await call(files, { import: `artifacts/${UPLOAD}` })).message);
    const from = ref.path.slice("artifacts/".length);
    ["", ".gcmeta.json"].forEach((suffix) => files.store.set(`batch./a.csv${suffix}`, files.store.get(`${from}${suffix}`) ?? ""));
    await assert.rejects(
      call(files, { import: "artifacts/batch./a.csv" }),
      (error: Error) => /does not take: move it/.test(error.message) && !/call data\.show with/.test(error.message),
    );
  });

  it("refuses a part that is not a part id before reading anything", async () => {
    const files = writableFiles({ [UPLOAD]: SALES });
    const ref = refIn((await call(files, { import: `artifacts/${UPLOAD}` })).message);
    await assert.rejects(call(files, { show: { ...ref, part: "İ".repeat(LONG_PATH) } }), /data\.show\.part must be a part id/);
  });

  it("shows a wide dataset's fields from an offset", async () => {
    const files = writableFiles({ "wide.csv": `${Array.from({ length: WIDE }, () => "1").join(",")}\n` });
    const ref = refIn((await call(files, { import: "artifacts/wide.csv" })).message);
    const shown = (await call(files, { show: { ...ref, fieldOffset: PAGE_FROM } })).message ?? "";
    assert.match(shown, /fields 51-/);
    assert.match(shown, /field "AY"/);
    assert.doesNotMatch(shown, /field "A":/);
  });

  it("takes the request a cut view ends with as the next show, going on from the first field not shown", async () => {
    const files = writableFiles({ "wide.csv": `${Array.from({ length: WIDE }, () => "1").join(",")}\n` });
    const ref = refIn((await call(files, { import: "artifacts/wide.csv" })).message);
    const first = (await call(files, { show: ref })).message ?? "";
    const shownFields = itemLines(first).length;
    assert.deepEqual(askedIn(first), { part: partIdIn(files, "data/wide.csv.gcmeta.json"), fieldOffset: shownFields, excludeOffset: 0 });
    const next = (await call(files, { show: { ...ref, ...askedIn(first) } })).message ?? "";
    assert.match(next, new RegExp(`\nfields ${shownFields + 1}-`));
    assert.equal(itemLines(next)[0]?.startsWith(`field "${columnName(shownFields)}":`), true, next);
  });

  it("reads the request from the final line only, past a complete marker line earlier in the reply", async () => {
    const files = writableFiles({ "wide.csv": `${Array.from({ length: WIDE }, () => "1").join(",")}\n` });
    const ref = refIn((await call(files, { import: "artifacts/wide.csv" })).message);
    const first = (await call(files, { show: ref })).message ?? "";
    const [heading, ...rest] = first.split("\n");
    const withDecoy = [heading, DECOY_MARKER_LINE, ...rest].join("\n");
    assert.ok(NEXT_ASKED.test(DECOY_MARKER_LINE));
    assert.deepEqual(askedIn(withDecoy), askedIn(first));
    assert.equal(askedIn(first)?.["fieldOffset"], itemLines(first).length);
    assert.equal(askedIn(`${DECOY_MARKER_LINE}\nan ordinary last line`), undefined);
  });

  it("takes excludeOffset from a cut view's request, going on from the first exclusion not shown", async () => {
    const files = writableFiles({ [UPLOAD]: SALES });
    const ref = refIn((await call(files, { import: `artifacts/${UPLOAD}` })).message);
    editStored(files, (description, table) => {
      description["title"] = MARKER_DECOY;
      table["exclude"] = Array.from({ length: EXCLUSIONS }, (_unused, at) => ({ range: exclusionRange(at), reason: LONG_REASON, source: "user" }));
    });
    const first = (await call(files, { show: ref })).message ?? "";
    assert.ok(first.includes(MARKER_DECOY), first);
    const shownExclusions = exclusionLinesIn(first).length;
    assert.ok(shownExclusions > 0, first);
    assert.equal(askedIn(first)?.["excludeOffset"], shownExclusions);
    const next = (await call(files, { show: { ...ref, ...askedIn(first) } })).message ?? "";
    assert.match(next, new RegExp(`\nexclusions ${shownExclusions + 1}-${EXCLUSIONS} of ${EXCLUSIONS}\n`));
    assert.equal(exclusionLinesIn(next)[0]?.startsWith(`exclude "${exclusionRange(shownExclusions)}"`), true, next);
  });

  it("goes on past heavy metadata at the tool's budget: each page a marker leads to shows an item not shown before", async () => {
    const files = writableFiles({ [UPLOAD]: WIDE_UPLOAD });
    const ref = refIn((await call(files, { import: `artifacts/${UPLOAD}` })).message);
    editStored(files, (description, table) => {
      Object.assign(description, heavyMetadata());
      table["fields"] = WIDE_COLUMNS.map((column) => ({ column, role: "value", type: "number", unit: LONG_TEXT, header: LONG_TEXT, description: LONG_TEXT }));
    });
    const pages = await repliesFrom(files, ref, {}, WIDE_PAGES);
    assert.match(pages[0] ?? "", /: (stale|missing|unverified)\n/);
    assert.ok(pages.length > 1, String(pages.length));
    pages.forEach((page) => assert.ok(itemLines(page).length > 0, page));
    assert.deepEqual(
      pages.flatMap(itemLines).map((line) => line.slice(0, line.indexOf(":"))),
      WIDE_COLUMNS.map((column) => `field "${column}"`),
    );
  });

  it("goes on past a field whose stored confirmations repeat a name", async () => {
    const files = writableFiles({ [UPLOAD]: SALES });
    const ref = refIn((await call(files, { import: `artifacts/${UPLOAD}` })).message);
    editStored(files, (_, table) => {
      const fields = Array.isArray(table["fields"]) ? table["fields"].filter(isRecord) : [];
      table["fields"] = fields.map((field, at) =>
        at === 0 ? { ...field, confirmed: Array.from({ length: REPEATED_CONFIRMATIONS }, () => "description") } : field,
      );
    });
    const pages = await repliesFrom(files, ref, {}, HEAVY_PAGES);
    assert.deepEqual(
      pages.flatMap(itemLines).map((line) => line.slice(0, line.indexOf(":"))),
      ['field "A"', 'field "B"'],
    );
    assert.match(pages.flatMap(itemLines)[0] ?? "", / \| confirmed: description; inferred: /, "the confirmed name shown once");
  });

  it("imports the same file again under a free name, leaving the first", async () => {
    const files = writableFiles({ [UPLOAD]: SALES });
    const first = refIn((await call(files, { import: `artifacts/${UPLOAD}` })).message);
    const second = refIn((await call(files, { import: `artifacts/${UPLOAD}` })).message);
    assert.deepEqual([first.path, second.path], ["artifacts/data/sales.csv", "artifacts/data/sales (2).csv"]);
    assert.notEqual(first.id, second.id);
  });

  it("on a host that cannot write conditionally, refuses an import and writes nothing, and still lists", async () => {
    const files = memoryFiles({ [UPLOAD]: SALES });
    const readOnly = (error: Error): boolean => error.cause instanceof DescriptionsReadOnlyError;
    await assert.rejects(call(files, { import: `artifacts/${UPLOAD}` }), readOnly);
    await assert.rejects(call(files, { import: "artifacts/uploads/none.csv" }), readOnly, "refused before reading the file");
    assert.deepEqual([...files.store.keys()], [UPLOAD]);
    assert.match((await call(files, { list: "artifacts/data" })).message ?? "", /"entries":\[\]/);
  });

  it("refuses a call without files.artifacts, or one that also names a workbook", async () => {
    await assert.rejects(pluginCore.execute({}, { title: "Data", data: { list: "artifacts/data" } }), /files\.artifacts/);
    const files = writableFiles({ [UPLOAD]: SALES });
    await assert.rejects(call(files, { list: "artifacts/data" }, { sheets: [] }), /answered alone: call again without sheets/);
    assert.deepEqual([...files.store.keys()], [UPLOAD]);
  });

  it("refuses a file that is not a CSV, is missing, or holds no record", async () => {
    const files = writableFiles({ "uploads/empty.csv": "\n\n" });
    await assert.rejects(call(files, { import: "artifacts/uploads/book.xlsx" }), /data\.import .* must be a \.csv, \.tsv or \.txt file/);
    await assert.rejects(call(files, { import: "artifacts/uploads/none.csv" }), /data\.import .* does not exist/);
    await assert.rejects(call(files, { import: "artifacts/uploads/empty.csv" }), /holds no record/);
    assert.deepEqual([...files.store.keys()], ["uploads/empty.csv"]);
  });
});

describe("dataRequest", () => {
  it("reads each action", () => {
    const id = "4f1d2c3b-5a69-4788-9a0b-1c2d3e4f5a6b";
    assert.deepEqual(dataRequest({ import: "artifacts/a.csv" }), { kind: "import", file: "artifacts/a.csv" });
    assert.deepEqual(dataRequest({ list: "artifacts/data", cursor: "c" }), { kind: "list", dir: "artifacts/data", cursor: "c" });
    assert.deepEqual(dataRequest({ show: { id, path: "artifacts/data/a.csv", fieldOffset: 0 } }), {
      kind: "show",
      ref: { id, path: "artifacts/data/a.csv" },
      fieldOffset: 0,
    });
    assert.deepEqual(dataRequest({ show: { id, path: "artifacts/data/a.csv", excludeOffset: EXCLUDE_OFFSET } }), {
      kind: "show",
      ref: { id, path: "artifacts/data/a.csv" },
      excludeOffset: EXCLUDE_OFFSET,
    });
  });

  it("names what is wrong with a malformed request", () => {
    const id = "4f1d2c3b-5a69-4788-9a0b-1c2d3e4f5a6b";
    const cases: [unknown, RegExp][] = [
      [null, /data must be an object/],
      ["artifacts/a.csv", /data must be an object/],
      [{}, /exactly one of import, show, list/],
      [{ import: "artifacts/a.csv", list: "artifacts" }, /exactly one of/],
      [{ import: 3 }, /data\.import must be a string/],
      [{ list: "artifacts", cursor: 1 }, /data\.cursor must be a string/],
      [{ show: "x" }, /data\.show must be an object/],
      [{ show: { path: "artifacts/data/a.csv" } }, /needs the dataset's "id" and "path"/],
      [{ show: { id: "not-a-uuid", path: "artifacts/data/a.csv" } }, /needs the dataset's "id" and "path"/],
      [{ show: { id, path: "artifacts/data/a.csv", fieldOffset: -1 } }, /fieldOffset must be a whole number/],
      [{ show: { id, path: "artifacts/data/a.csv", fieldOffset: 1.5 } }, /fieldOffset must be a whole number/],
      [{ show: { id, path: "artifacts/data/a.csv", excludeOffset: -1 } }, /data\.show\.excludeOffset must be a whole number/],
      [{ show: { id, path: "artifacts/data/a.csv", excludeOffset: "2" } }, /data\.show\.excludeOffset must be a whole number/],
      [{ show: { id, path: "artifacts/data/a.csv", part: 2 } }, /data\.show\.part must be a part id/],
      [{ show: { id, path: "artifacts/data/a.csv", part: "A" } }, /data\.show\.part must be a part id/],
    ];
    cases.forEach(([raw, message]) => assert.throws(() => dataRequest(raw), message, JSON.stringify(raw)));
  });
});
