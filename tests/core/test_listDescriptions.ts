// `listDescriptions` (Revision 25, §9 and §8): one folder's descriptions by page, without reading the data; titles and
// formats cut, a budget per page, only `ref` and `state` for a restricted description.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FileOps } from "gui-chat-protocol";
import { listDescriptions, type DescriptionPage, type ListedDescription, type ListOptions } from "../../src/core/dataDescription/listDescriptions.js";
import { csvDescription, SALES_CSV } from "./dataDescriptions.js";
import { memoryFiles } from "./memoryFiles.js";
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
/** More pages than any folder here needs: one entry a page at the least. */
const MAX_PAGES = MAX_FILES + 1;

/** A random (version 4) UUID drawn from `random`, so generated folders replay from the seed. */
function uuidFrom(random: Random): string {
  const groups = UUID_SHAPE.map((length) => Array.from({ length }, () => pick(random, [...HEX])).join(""));
  groups[2] = `4${groups[2].slice(1)}`;
  groups[3] = `${pick(random, [...VARIANTS])}${groups[3].slice(1)}`;
  return groups.join("-");
}

/** In-memory files whose `readDir` lists the base names directly in a folder. */
function folderFiles(initial: Record<string, string> = {}): FileOps & { store: Map<string, string> } {
  const files = memoryFiles(initial);
  const readDir = async (rel: string): Promise<string[]> => {
    const prefix = rel === "" ? "" : `${rel}/`;
    return [...files.store.keys()].filter((key) => key.startsWith(prefix) && !key.slice(prefix.length).includes("/")).map((key) => key.slice(prefix.length));
  };
  return { ...files, readDir };
}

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

/** The page's entries as the budget counts them: each entry's JSON, added up. */
const pageChars = (page: DescriptionPage): number => page.entries.reduce((sum, entry) => sum + JSON.stringify(entry).length, 0);

const pathOf = (entry: ListedDescription): string => ("ref" in entry ? entry.ref.path : entry.path);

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
    pages.forEach((page) => assert.ok(pageChars(page) <= MAX_PAGE_CHARS));
  });

  it("for generated folders and limits, the pages hold exactly the descriptions, each once", async () => {
    const random = seededRandom(SEED);
    const trial = async (): Promise<void> => {
      const count = Math.floor(random() * MAX_FILES);
      const kinds = await Promise.all(
        Array.from({ length: count }, async (_, at) => {
          const kind = pick(random, ["valid", "restricted", "broken", "foreign", "data"] as const);
          const name = `data/n${at}-${uuidFrom(random).slice(0, 4)}.csv`;
          const id = uuidFrom(random);
          const title = "y".repeat(Math.floor(random() * LONG_TEXT));
          const text: Record<typeof kind, () => Promise<[string, string]>> = {
            valid: async () => [`${name}.gcmeta.json`, await describe1(id, { title })],
            restricted: async () => [`${name}.gcmeta.json`, await describe1(id, { access: { modelMayReadValues: false } })],
            broken: async () => [`${name}.gcmeta.json`, "{"],
            foreign: async () => [`${name}.gcmeta.json`, "{}"],
            data: async () => [name, SALES_CSV],
          };
          return { kind, entry: await text[kind](), path: `artifacts/${name}` };
        }),
      );
      const listed = kinds.filter((item) => item.kind === "valid" || item.kind === "restricted" || item.kind === "broken").map((item) => item.path);
      const limit = 1 + Math.floor(random() * MAX_LIMIT);
      const pages = await allPages(folderFiles(Object.fromEntries(kinds.map((item) => item.entry))), { limit });
      const paths = pages.flatMap((page) => page.entries.map(pathOf));
      assert.deepEqual(paths, [...listed].sort(), `limit ${limit}`);
      pages.forEach((page) => assert.ok(page.entries.length <= limit && (page.entries.length <= 1 || pageChars(page) <= MAX_PAGE_CHARS)));
    };
    await Array.from({ length: TRIALS }).reduce<Promise<void>>((done) => done.then(trial), Promise.resolve());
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
