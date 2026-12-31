// `listDescriptions` (Revision 25, §9 and §8): one folder's descriptions by page, without reading the data; titles and
// formats cut, a budget per page, only `ref` and `state` for a restricted description.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FileOps } from "gui-chat-protocol";
import { listDescriptions, type DescriptionPage, type ListedDescription, type ListOptions } from "../../src/core/dataDescription/listDescriptions.js";
import { VERIFY_MAX_BYTES } from "../../src/core/dataDescription/types.js";
import { csvDescription, SALES_CSV } from "./dataDescriptions.js";
import { listingFolders, memoryFiles } from "./memoryFiles.js";
import { pick, seededRandom, type Random } from "./seededRandom.js";

const DIR = "artifacts/data";
const MAX_PAGE_CHARS = 8000;
const SHOWN_CHARS = 200;
const HEX = "0123456789abcdef";
const UUID_SHAPE = [8, 4, 4, 4, 12];
const VARIANTS = "89ab";
const SEED = 1845;
const TRIALS = 40;
const MAX_FILES = 30;
const MAX_LIMIT = 100;
const LONG_TEXT = 1000;
/** Descriptions whose entries add up to just under the budget, so only the JSON around them goes over. */
const CLOSE_COUNT = 25;
const CLOSE_FIRST = 10;
const CLOSE_TITLE = 184;
/** More pages than any folder here needs: one entry a page at the least. */
const MAX_PAGES = MAX_FILES + 1;
/** The most description files one page reads, as the library bounds it. */
const MAX_READS_PER_PAGE = 200;
/** Files giving no entry: more than one page reads, so the reads run out before the description after them. */
const FOREIGN_COUNT = MAX_READS_PER_PAGE * 2 + 1;
/** A limit the bound is not a multiple of, so the last window before it must be cut short. */
const ODD_LIMIT = 30;
const FOREIGN_NAME_DIGITS = 4;
/** The last path one page reads, inside the window the bound cuts short at `ODD_LIMIT`, and the first it cannot read. */
const LAST_READ_AT = MAX_READS_PER_PAGE - 1;
const FIRST_UNREAD_AT = MAX_READS_PER_PAGE;
/** Files around the two descriptions: past the bound, and more after the second. */
const AROUND_BOUND_COUNT = MAX_READS_PER_PAGE + ODD_LIMIT;

/** A random (version 4) UUID drawn from `random`, so generated folders replay from the seed. */
function uuidFrom(random: Random): string {
  const groups = UUID_SHAPE.map((length) => Array.from({ length }, () => pick(random, [...HEX])).join(""));
  groups[2] = `4${groups[2].slice(1)}`;
  groups[3] = `${pick(random, [...VARIANTS])}${groups[3].slice(1)}`;
  return groups.join("-");
}

const folderFiles = (initial: Record<string, string> = {}): FileOps & { store: Map<string, string> } => listingFolders(memoryFiles(initial));

const describe1 = async (id: string, extra = {}): Promise<string> => JSON.stringify(await csvDescription(id, SALES_CSV, extra));

async function allPages(files: FileOps, options: ListOptions = {}): Promise<DescriptionPage[]> {
  const pages: DescriptionPage[] = [];
  const step = async (cursor: string | undefined): Promise<void> => {
    const page = await listDescriptions(files, DIR, { ...options, ...(cursor === undefined ? {} : { cursor }) });
    pages.push(page);
    assert.ok(pages.length <= MAX_PAGES, "paging does not end");
    if (page.next !== null) await step(page.next);
  };
  await step(undefined);
  return pages;
}

/** The page as a caller writes it out: the whole object, `next` included. */
const pageChars = (page: DescriptionPage): number => JSON.stringify(page).length;

/** Within the budget, unless the page holds exactly one entry. */
const fitsBudget = (page: DescriptionPage): boolean => page.entries.length === 1 || pageChars(page) <= MAX_PAGE_CHARS;

const LISTED_KINDS: readonly string[] = ["valid", "restricted", "broken"];

/** One generated file of a folder: a description of some kind, a file only sharing the suffix, or data. */
async function generatedFile(random: Random, at: number): Promise<{ kind: string; file: [string, string]; path: string }> {
  const kind = pick(random, ["valid", "restricted", "broken", "foreign", "data"] as const);
  const name = `data/n${at}-${uuidFrom(random).slice(0, 4)}.csv`;
  const id = uuidFrom(random);
  const title = "y".repeat(Math.floor(random() * LONG_TEXT));
  const content: Record<typeof kind, () => Promise<string>> = {
    valid: () => describe1(id, { title }),
    restricted: () => describe1(id, { access: { modelMayReadValues: false } }),
    broken: async () => "{",
    foreign: async () => "{}",
    data: async () => SALES_CSV,
  };
  return { kind, file: [kind === "data" ? name : `${name}.gcmeta.json`, await content[kind]()], path: `artifacts/${name}` };
}

const pathOf = (entry: ListedDescription): string => ("ref" in entry ? entry.ref.path : entry.path);

const foreignName = (at: number): string => `f${String(at).padStart(FOREIGN_NAME_DIGITS, "0")}.csv`;
const foreignPath = (at: number): string => `artifacts/data/${foreignName(at)}`;

/** `count` files only sharing the suffix, named in order. */
const foreignFiles = (count: number): Record<string, string> =>
  Object.fromEntries(Array.from({ length: count }, (_, at) => [`data/${foreignName(at)}.gcmeta.json`, "{}"]));

/** Every page of `files` at `limit`, and the description files each call read. */
async function countedPages(files: FileOps & { store: Map<string, string> }, limit: number): Promise<{ pages: DescriptionPage[]; reads: number[] }> {
  const reads: number[] = [];
  const counted: FileOps = { ...files, readBytes: async (rel) => ((reads[reads.length - 1] += 1), files.readBytes(rel)) };
  const pages: DescriptionPage[] = [];
  const step = async (cursor: string | undefined): Promise<void> => {
    reads.push(0);
    pages.push(await listDescriptions(counted, DIR, { limit, ...(cursor === undefined ? {} : { cursor }) }));
    assert.ok(pages.length <= MAX_PAGES, "paging does not end");
    const next = pages.at(-1)?.next ?? null;
    if (next !== null) await step(next);
  };
  await step(undefined);
  return { pages, reads };
}

describe("listDescriptions: entries", () => {
  it("gives ref, title, format and unchecked for a description, without reading the data", async () => {
    const id = uuidFrom(seededRandom(SEED));
    const files = folderFiles({ "data/sales.csv.gcmeta.json": await describe1(id, { title: "Sales" }) });
    const page = await listDescriptions(files, DIR);
    assert.deepEqual(page, {
      entries: [{ ref: { id, path: "artifacts/data/sales.csv" }, title: "Sales", format: "text/csv", state: "unchecked" }],
      next: null,
    });
  });

  it("gives only ref and state for a restricted description", async () => {
    const id = uuidFrom(seededRandom(SEED));
    const files = folderFiles({ "data/s.csv.gcmeta.json": await describe1(id, { title: "secret", access: { modelMayReadValues: false } }) });
    assert.deepEqual((await listDescriptions(files, DIR)).entries, [{ ref: { id, path: "artifacts/data/s.csv" }, state: "unchecked" }]);
  });

  it("marks a broken description unusable, and passes over other files and files only sharing the suffix", async () => {
    const files = folderFiles({
      "data/a.csv": SALES_CSV,
      "data/a.csv.gcmeta.json": "{not json",
      "data/b.csv.gcmeta.json": JSON.stringify({ schema: "gui-chat-protocol/data-description@1", id: "not-a-uuid" }),
      "data/c.csv.gcmeta.json": JSON.stringify({ mine: true }),
      "data/d.csv.gcmeta.json": JSON.stringify({ schema: "gui-chat-protocol/data-description@1", id: uuidFrom(seededRandom(SEED)) }),
      "data/sub/e.csv.gcmeta.json": "{}",
    });
    assert.deepEqual((await listDescriptions(files, DIR)).entries, [
      { path: "artifacts/data/a.csv", state: "unusable" },
      { path: "artifacts/data/b.csv", state: "unusable" },
      { path: "artifacts/data/d.csv", state: "unusable" },
    ]);
  });

  it("cuts titles and formats", async () => {
    const files = folderFiles({ "data/s.csv.gcmeta.json": await describe1(uuidFrom(seededRandom(SEED)), { title: "t".repeat(LONG_TEXT) }) });
    const [entry] = (await listDescriptions(files, DIR)).entries;
    assert.ok(entry !== undefined && "title" in entry && entry.title !== undefined);
    assert.equal(entry.title, `${"t".repeat(SHOWN_CHARS)}…`);
  });

  it("cuts a long format", async () => {
    const format = `text/csv; note=${"f".repeat(LONG_TEXT)}`;
    const files = folderFiles({ "data/s.csv.gcmeta.json": await describe1(uuidFrom(seededRandom(SEED)), { format }) });
    const [entry] = (await listDescriptions(files, DIR)).entries;
    assert.ok(entry !== undefined && "format" in entry);
    assert.equal(entry.format, `${format.slice(0, SHOWN_CHARS)}…`);
  });
});

describe("listDescriptions: paging and budget", () => {
  it("pages through every description once, in order, within the budget", async () => {
    const random = seededRandom(SEED);
    const store = Object.fromEntries(
      await Promise.all(
        Array.from({ length: MAX_FILES }, async (_, at) => [
          `data/f${String(at).padStart(2, "0")}.csv.gcmeta.json`,
          await describe1(uuidFrom(random), { title: "x".repeat(LONG_TEXT) }),
        ]),
      ),
    );
    const pages = await allPages(folderFiles(store), { limit: MAX_LIMIT });
    const paths = pages.flatMap((page) => page.entries.map(pathOf));
    assert.equal(paths.length, MAX_FILES);
    assert.deepEqual(paths, [...paths].sort());
    assert.ok(pages.length > 1, "the budget splits the folder");
    pages.forEach((page) => assert.ok(pageChars(page) <= MAX_PAGE_CHARS, String(pageChars(page))));
  });

  it("for generated folders and limits, the pages hold exactly the descriptions, each once", async () => {
    const random = seededRandom(SEED);
    const trial = async (): Promise<void> => {
      const items = await Promise.all(Array.from({ length: Math.floor(random() * MAX_FILES) }, (_, at) => generatedFile(random, at)));
      const listed = items.filter((item) => LISTED_KINDS.includes(item.kind)).map((item) => item.path);
      const limit = 1 + Math.floor(random() * MAX_LIMIT);
      const pages = await allPages(folderFiles(Object.fromEntries(items.map((item) => item.file))), { limit });
      assert.deepEqual(
        pages.flatMap((page) => page.entries.map(pathOf)),
        [...listed].sort(),
        `limit ${limit}`,
      );
      pages.forEach((page) => assert.ok(page.entries.length <= limit && fitsBudget(page)));
    };
    await Array.from({ length: TRIALS }).reduce<Promise<void>>((done) => done.then(trial), Promise.resolve());
  });

  it("counts the JSON around the entries and next against the budget", async () => {
    const store = Object.fromEntries(
      await Promise.all(
        Array.from({ length: CLOSE_COUNT }, async (_, at) => [
          `data/f${at + CLOSE_FIRST}.csv.gcmeta.json`,
          await describe1(uuidFrom(seededRandom(at)), { title: "t".repeat(CLOSE_TITLE) }),
        ]),
      ),
    );
    const pages = await allPages(folderFiles(store), { limit: CLOSE_COUNT });
    assert.equal(pages.flatMap((page) => page.entries).length, CLOSE_COUNT);
    pages.forEach((page) => assert.ok(pageChars(page) <= MAX_PAGE_CHARS, String(pageChars(page))));
  });

  it("reads its options once, so changing them during the call changes nothing", async () => {
    const random = seededRandom(SEED);
    const files = folderFiles({ "data/a.csv.gcmeta.json": await describe1(uuidFrom(random)), "data/b.csv.gcmeta.json": await describe1(uuidFrom(random)) });
    const options: ListOptions = { limit: 1 };
    const pending = listDescriptions(files, DIR, options);
    options.limit = 0;
    options.cursor = "artifacts/data/z";
    const page = await pending;
    assert.deepEqual([page.entries.map(pathOf), page.next], [["artifacts/data/a.csv"], "artifacts/data/a.csv"]);
  });
});

describe("listDescriptions: names", () => {
  it("passes over a name that is not a data path, and lists a name the host repeats once", async () => {
    const id = uuidFrom(seededRandom(SEED));
    const files = folderFiles({
      "data/a.csv.gcmeta.json": await describe1(id),
      "data/r.gcmeta.json.gcmeta.json": "{",
      "data/w\\x.csv.gcmeta.json": "{",
    });
    const repeating: FileOps = { ...files, readDir: async (rel) => [...(await files.readDir(rel)), ...(await files.readDir(rel))] };
    assert.deepEqual((await listDescriptions(repeating, DIR)).entries.map(pathOf), ["artifacts/data/a.csv"]);
  });
});

describe("listDescriptions: one entry over the budget", () => {
  it("is still given, alone, so paging moves on", async () => {
    const random = seededRandom(SEED);
    const long = `data/${"n".repeat(MAX_PAGE_CHARS)}.csv`;
    const files = folderFiles({ [`${long}.gcmeta.json`]: await describe1(uuidFrom(random)), "data/z.csv.gcmeta.json": await describe1(uuidFrom(random)) });
    const pages = await allPages(files);
    assert.deepEqual(
      pages.map((page) => page.entries.map(pathOf)),
      [[`artifacts/${long}`], ["artifacts/data/z.csv"]],
    );
  });
});

describe("listDescriptions: review round 2", () => {
  it("never makes a passed-over path the next of a page with an entry, so a page stays small", async () => {
    const files = folderFiles({ [`data/${"n".repeat(MAX_PAGE_CHARS)}.gcmeta.json`]: "{}", "data/z.gcmeta.json": "{", "data/zz.gcmeta.json": "{" });
    const pages = await allPages(files, { limit: 1 });
    pages.forEach((page) => assert.ok(fitsBudget(page), String(pageChars(page))));
    assert.deepEqual(
      pages.map((page) => [page.entries.map(pathOf), page.next]),
      [
        [["artifacts/data/z"], "artifacts/data/z"],
        [["artifacts/data/zz"], null],
      ],
    );
  });

  it("ends with one empty page when the folder's files giving no entry run out exactly at the bound", async () => {
    const { pages, reads } = await countedPages(folderFiles(foreignFiles(MAX_READS_PER_PAGE)), ODD_LIMIT);
    assert.deepEqual(pages, [{ entries: [], next: null }]);
    assert.deepEqual(reads, [MAX_READS_PER_PAGE]);
  });

  it("reads a bounded number of descriptions a page, so many files giving no entry take empty pages that go on", async () => {
    const files = folderFiles({ ...foreignFiles(FOREIGN_COUNT), "data/z.csv.gcmeta.json": await describe1(uuidFrom(seededRandom(SEED))) });
    const { pages, reads } = await countedPages(files, ODD_LIMIT);
    reads.forEach((count) => assert.ok(count <= MAX_READS_PER_PAGE, String(count)));
    assert.deepEqual(
      pages.map((page) => [page.entries.map(pathOf), page.next]),
      [
        [[], foreignPath(MAX_READS_PER_PAGE - 1)],
        [[], foreignPath(MAX_READS_PER_PAGE * 2 - 1)],
        [["artifacts/data/z.csv"], null],
      ],
    );
  });

  it("goes on from the latest path read that keeps an empty page within the budget", async () => {
    const long = `data/f${"9".repeat(MAX_PAGE_CHARS)}.csv.gcmeta.json`;
    const files = folderFiles({
      ...foreignFiles(MAX_READS_PER_PAGE - 1),
      [long]: "{}",
      "data/z.csv.gcmeta.json": await describe1(uuidFrom(seededRandom(SEED))),
    });
    const { pages } = await countedPages(files, ODD_LIMIT);
    pages.forEach((page) => assert.ok(fitsBudget(page), String(pageChars(page))));
    assert.equal(pages[0]?.next, foreignPath(MAX_READS_PER_PAGE - 2));
    assert.deepEqual(
      pages.flatMap((page) => page.entries.map(pathOf)),
      ["artifacts/data/z.csv"],
    );
  });

  it("lists a description in the window the bound cuts short on its page, and one past the bound on a later page", async () => {
    const random = seededRandom(SEED);
    const files = folderFiles({
      ...foreignFiles(AROUND_BOUND_COUNT),
      [`data/${foreignName(LAST_READ_AT)}.gcmeta.json`]: await describe1(uuidFrom(random)),
      [`data/${foreignName(FIRST_UNREAD_AT)}.gcmeta.json`]: await describe1(uuidFrom(random)),
    });
    const { pages, reads } = await countedPages(files, ODD_LIMIT);
    reads.forEach((count) => assert.ok(count <= MAX_READS_PER_PAGE, String(count)));
    assert.deepEqual(
      pages.map((page) => [page.entries.map(pathOf), page.next]),
      [
        [[foreignPath(LAST_READ_AT)], foreignPath(LAST_READ_AT)],
        [[foreignPath(FIRST_UNREAD_AT)], foreignPath(FIRST_UNREAD_AT)],
        [[], null],
      ],
    );
  });

  it("goes on from the last path read when every path read is too long for an empty page's budget", async () => {
    const longName = (at: number): string => `f${String(at).padStart(FOREIGN_NAME_DIGITS, "0")}${"9".repeat(MAX_PAGE_CHARS)}.csv`;
    const longFiles = Object.fromEntries(Array.from({ length: MAX_READS_PER_PAGE }, (_, at) => [`data/${longName(at)}.gcmeta.json`, "{}"]));
    const files = folderFiles({ ...longFiles, "data/z.csv.gcmeta.json": await describe1(uuidFrom(seededRandom(SEED))) });
    const { pages, reads } = await countedPages(files, ODD_LIMIT);
    assert.deepEqual(reads, [MAX_READS_PER_PAGE, 1]);
    assert.ok(pages[0] !== undefined && pageChars(pages[0]) > MAX_PAGE_CHARS, "no path read fits the budget");
    assert.deepEqual(
      pages.map((page) => [page.entries.map(pathOf), page.next]),
      [
        [[], `artifacts/data/${longName(LAST_READ_AT)}`],
        [["artifacts/data/z.csv"], null],
      ],
    );
  });

  it("reads only description files, never the data", async () => {
    const files = folderFiles({ "data/sales.csv": SALES_CSV, "data/sales.csv.gcmeta.json": await describe1(uuidFrom(seededRandom(SEED))) });
    const touched: string[] = [];
    const record =
      <T>(read: (rel: string) => Promise<T>) =>
      (rel: string): Promise<T> => {
        touched.push(rel);
        return read(rel);
      };
    const watched: FileOps = { ...files, read: record(files.read), readBytes: record(files.readBytes), stat: record(files.stat), exists: record(files.exists) };
    assert.equal((await listDescriptions(watched, DIR)).entries.length, 1);
    assert.ok(touched.length > 0 && touched.every((rel) => rel.endsWith(".gcmeta.json")), touched.join(", "));
  });
});

describe("listDescriptions: arguments", () => {
  it("refuses a folder outside the artifacts root, a bad limit or cursor, and names a folder it cannot list", async () => {
    const files = folderFiles();
    await Promise.all(
      ["data", "artifacts/../x", "/artifacts/data", "artifacts/data/"].map((dir) => assert.rejects(listDescriptions(files, dir), TypeError, dir)),
    );
    await Promise.all([0, -1, 1.5, MAX_LIMIT + 1].map((limit) => assert.rejects(listDescriptions(files, DIR, { limit }), TypeError, String(limit))));
    const numberCursor: ListOptions = JSON.parse('{"cursor":1}');
    await assert.rejects(listDescriptions(files, DIR, numberCursor), TypeError);
    const failing: FileOps = { ...files, readDir: async () => Promise.reject(new Error("gone")) };
    await assert.rejects(listDescriptions(failing, DIR), /Cannot list the folder artifacts\/data/);
  });

  it("lists the artifacts root itself", async () => {
    const files = folderFiles({ "top.csv.gcmeta.json": "{" });
    assert.deepEqual((await listDescriptions(files, "artifacts")).entries, [{ path: "artifacts/top.csv", state: "unusable" }]);
  });
});

describe("listDescriptions: descriptions it cannot read", () => {
  it("lists one it cannot read, or one too large to verify, as unusable", async () => {
    const files = folderFiles({
      "data/a.csv.gcmeta.json": await describe1(uuidFrom(seededRandom(SEED))),
      "data/b.csv.gcmeta.json": await describe1(uuidFrom(seededRandom(SEED + 1))),
    });
    const host: FileOps = {
      ...files,
      read: async (rel) => (rel === "data/a.csv.gcmeta.json" ? Promise.reject(new Error("EIO")) : files.read(rel)),
      readBytes: async (rel) => (rel === "data/a.csv.gcmeta.json" ? Promise.reject(new Error("EIO")) : files.readBytes(rel)),
      stat: async (rel) => (rel === "data/b.csv.gcmeta.json" ? { mtimeMs: 0, size: VERIFY_MAX_BYTES + 1 } : files.stat(rel)),
    };
    assert.deepEqual((await listDescriptions(host, DIR)).entries, [
      { path: "artifacts/data/a.csv", state: "unusable" },
      { path: "artifacts/data/b.csv", state: "unusable" },
    ]);
  });
});
