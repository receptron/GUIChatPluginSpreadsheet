// The description write path (Revision 25, §3 and §5): conditional writes, imports that never collide or adopt,
// and edits that never overwrite a decision made on another description.

import { WriteConflictError, isWriteConflictError, type DataRef, type FileOps } from "gui-chat-protocol";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { describe, it } from "node:test";
import { isRecord } from "../../src/core/dataDescription/checks.js";
import type { DescriptionEdit } from "../../src/core/dataDescription/descriptionEdit.js";
import { applyEdit } from "../../src/core/dataDescription/descriptionEdit.js";
import { DescriptionConflictError, DescriptionsReadOnlyError, IncompleteImportError, InvalidDescriptionError } from "../../src/core/dataDescription/errors.js";
import { descriptionProblem, isRandomUuid } from "../../src/core/dataDescription/guards.js";
import { artifactKey, isDataRefPath } from "../../src/core/dataDescription/paths.js";
import { importData, type ImportDraft } from "../../src/core/dataDescription/importData.js";
import {
  candidateNames,
  IMPORT_NAME_ATTEMPTS,
  isNameTooLongToStore,
  longestStoredName,
  MAX_STORED_NAME_BYTES,
  unreservedName,
} from "../../src/core/dataDescription/importNames.js";
import { readVerified } from "../../src/core/dataDescription/readVerified.js";
import { sha256Hex } from "../../src/core/contentVersion.js";
import { DataMovedError, VERIFY_MAX_BYTES, type DataDescription, type Note } from "../../src/core/dataDescription/types.js";
import { updateDescription } from "../../src/core/dataDescription/updateDescription.js";
import {
  BYTES,
  NO_CALLS,
  PART_ID,
  SALES_CSV,
  SALES_ID,
  countingCalls,
  csvDescription,
  draft,
  imported,
  refusedAsNonFinite,
  writableFiles,
  type HostCalls,
} from "./dataDescriptions.js";
import { memoryFiles } from "./memoryFiles.js";

async function storedDescription(files: FileOps, key: string): Promise<Record<string, unknown>> {
  const parsed: unknown = JSON.parse(await files.read(key));
  assert.ok(typeof parsed === "object" && parsed !== null && !Array.isArray(parsed));
  return { ...parsed };
}

/** A Number object, as `structuredClone` keeps one; `JSON.stringify` writes it as its value. */
const boxed = (value: number): object => new Object(value);
const KEY = "data/sales.csv.gcmeta.json";
const FINITE_BOXED = 2.5;

const NAME_SEED = 1830;
// MINSTD: the product stays below 2^53, so the arithmetic is exact.
const LCG_MULTIPLIER = 48271;
const LCG_MODULUS = 2147483647;
const GENERATED_NAMES = 5000;
const MAX_NAME_LENGTH = 6;
const MIN_CANONICAL_SHARE = 50;

describe("import names", () => {
  it("number the stem and keep the extension; a leading dot belongs to the stem", () => {
    assert.deepEqual(candidateNames("results.csv", 3), ["results.csv", "results (2).csv", "results (3).csv"]);
    assert.deepEqual(candidateNames(".env", 2), [".env", ".env (2)"]);
    assert.deepEqual(candidateNames("README", 2), ["README", "README (2)"]);
    assert.deepEqual(candidateNames("a.tar.gz", 2), ["a.tar.gz", "a.tar (2).gz"]);
  });

  it("rename a name ending in the reserved suffix, and give nothing for no attempts", () => {
    assert.equal(unreservedName("x.gcmeta.json"), "x.gcmeta.json.data");
    assert.equal(unreservedName("x.json"), "x.json");
    assert.deepEqual(candidateNames("x.gcmeta.json", 2), ["x.gcmeta.json.data", "x.gcmeta.json (2).data"]);
    assert.deepEqual(candidateNames("a.csv", 0), []);
  });

  it("treat the reserved suffix in any case as reserved", async () => {
    assert.deepEqual([unreservedName("s.csv.GCMETA.JSON"), unreservedName("s.Gcmeta.Json")], ["s.csv.GCMETA.JSON.data", "s.Gcmeta.Json.data"]);
    assert.equal(isDataRefPath("artifacts/data/sales.csv.GCMETA.JSON"), false);
    const { members, ...rest } = await csvDescription(SALES_ID, SALES_CSV);
    assert.equal(members, undefined);
    assert.match(
      descriptionProblem({ ...rest, members: [{ name: "x.GcMeta.json", role: "r", describes: { sha256: "a".repeat(64), bytes: 1 } }] }) ?? "",
      /reserved/,
    );
    const { ref } = await importData(writableFiles(), "artifacts/data", "sales.csv.GCMETA.JSON", BYTES, await draft());
    assert.equal(ref.path, "artifacts/data/sales.csv.GCMETA.JSON.data");
  });

  it("treat Unicode case aliases of the suffix as reserved", () => {
    ["s.csv.gcmeta.j\u017Fon", "s.csv.GCMETA.J\u017FON"].forEach((name) => assert.equal(unreservedName(name), `${name}.data`, name));
    assert.equal(isDataRefPath("artifacts/data/s.csv.gcmeta.j\u017Fon"), false);
  });

  it("treat names a file system normalises onto the suffix as reserved", () => {
    ["s.csv.gcmeta\uFF0Ejson", "s.csv.gcmeta.j\uFF53on", "s.csv.GCMETA\uFF0EJSON"].forEach((name) => assert.equal(unreservedName(name), `${name}.data`, name));
    ["s.csv.gcmeta.json.data", "s.gcmeta.jsonx", "gcmeta.json"].forEach((name) => assert.equal(unreservedName(name), name, name));
  });

  it("refuse a segment a normalising host would split from its description or into two segments", () => {
    [
      "artifacts/data/x.",
      "artifacts/data/x ",
      "artifacts/data./x",
      "artifacts/data/x.csv.gcmeta.json.",
      "artifacts/data/x\uFF0E",
      "artifacts/data/x\u3000",
      "artifacts/data/x\u00A0",
      "artifacts/data/x\u0085",
      "artifacts/data/\u039F\u03A3",
      "artifacts/sub\uFF0Fx",
      "artifacts/data/A\u03F9",
      "artifacts/data/\u3383\u03A3",
    ].forEach((path) => assert.equal(isDataRefPath(path), false, path));
    assert.equal(isDataRefPath("artifacts/data/.x"), true);
  });

  it("keep a canonical name and its description a pair, and one segment, on every normalising host", () => {
    const dropTail = (key: string): string => key.replace(/[.\p{White_Space}]+$/u, "");
    const hosts: ((key: string) => string)[] = [
      (key) => dropTail(key.normalize("NFKC")),
      (key) => dropTail(key.normalize("NFKC").toLowerCase()),
      (key) => key.normalize("NFKC").toUpperCase(),
      (key) => key.toLowerCase(),
      (key) => dropTail(key.toUpperCase()),
    ];
    const alphabet = ["a", ".", " ", "\uFF0E", "\u3000", "\u00A0", "\u0085", "\u2024", "\uFE52", "\u017F", "\u0301", "\u2002"].concat([
      "\u03A3",
      "\u03C2",
      "\u03C3",
      "\u039F",
      "\u0130",
      "\u00DF",
      "\uFF0F",
      "\uFF3C",
      "\u03F9",
      "\u3383",
    ]);
    const seed = { state: NAME_SEED };
    const next = (bound: number): number => {
      seed.state = (seed.state * LCG_MULTIPLIER) % LCG_MODULUS;
      return seed.state % bound;
    };
    const names = Array.from({ length: GENERATED_NAMES }, () =>
      Array.from({ length: 1 + next(MAX_NAME_LENGTH) }, () => alphabet[next(alphabet.length)]).join(""),
    );
    alphabet.forEach((char) =>
      assert.ok(
        names.some((name) => name.includes(char)),
        `seed ${NAME_SEED} never draws ${JSON.stringify(char)}`,
      ),
    );
    const canonical = names.filter((name) => isDataRefPath(`artifacts/${name}`));
    assert.ok(canonical.length > GENERATED_NAMES / MIN_CANONICAL_SHARE, `seed ${NAME_SEED}`);
    hosts.forEach((host, index) =>
      canonical.forEach((name) => {
        const where = `host ${index} ${JSON.stringify(name)} seed ${NAME_SEED}`;
        assert.ok(!/[/\\]/u.test(host(name)), where);
        assert.equal(host(name + ".gcmeta.json"), host(name) + host(".gcmeta.json"), where);
      }),
    );
  });
});

describe("importData: never collide, never adopt", () => {
  it("refuses a name ending in a dot, so it cannot alias a leftover description", async () => {
    const files = writableFiles();
    const { ref } = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft());
    files.store.delete(artifactKey(ref.path));
    const given = await draft();
    await Promise.all(
      ["sales.csv.", "sales.csv ", "sales.csv\uFF0E", "sales.csv\u3000"].map((name) =>
        assert.rejects(importData(files, "artifacts/data", name, BYTES, given), TypeError, name),
      ),
    );
    assert.deepEqual([...files.store.keys()], [KEY]);
  });

  it("creates the primary and its description, and the ref resolves fresh", async () => {
    const files = writableFiles();
    const { ref, token } = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft());
    assert.equal(ref.path, "artifacts/data/sales.csv");
    assert.ok(isRandomUuid(ref.id));
    const verified = await readVerified(files, ref);
    assert.deepEqual([verified.result.state, verified.token], ["fresh", token]);
    assert.ok(isRandomUuid(verified.description?.interpretation));
  });

  it("gives the same name imported twice two datasets", async () => {
    const files = writableFiles();
    const first = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft());
    const second = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft());
    assert.deepEqual([first.ref.path, second.ref.path], ["artifacts/data/sales.csv", "artifacts/data/sales (2).csv"]);
    assert.notEqual(first.ref.id, second.ref.id);
  });

  it("takes a fresh name whenever either file exists, whatever it holds, and leaves both untouched", async () => {
    const description = JSON.stringify(await csvDescription(SALES_ID, SALES_CSV));
    const primaries: (string | undefined)[] = [undefined, SALES_CSV, "other"];
    const descriptions: (string | undefined)[] = [undefined, description, "{}"];
    const states = primaries.flatMap((primary) => descriptions.map((existing) => ({ primary, existing })));
    const taken = states.filter(({ primary, existing }) => primary !== undefined || existing !== undefined);
    await Promise.all(
      taken.map(async ({ primary, existing }) => {
        const initial = Object.fromEntries(
          [
            ["data/sales.csv", primary],
            [KEY, existing],
          ].filter((entry): entry is [string, string] => entry[1] !== undefined),
        );
        const files = writableFiles(initial);
        const { ref } = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft());
        const where = JSON.stringify({ primary, existing });
        assert.deepEqual([ref.path, files.store.get("data/sales.csv"), files.store.get(KEY)], ["artifacts/data/sales (2).csv", primary, existing], where);
        assert.equal((await readVerified(files, ref)).result.state, "fresh", where);
      }),
    );
  });

  it("never adopts a description left behind by a deleted file", async () => {
    const files = writableFiles({ "data/sales.csv.gcmeta.json": JSON.stringify(await csvDescription(SALES_ID, SALES_CSV)) });
    const { ref } = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft());
    assert.equal(ref.path, "artifacts/data/sales (2).csv");
    assert.equal(files.store.has("data/sales.csv"), false);
  });

  it("treats any file at the description path as taken, not only a description", async () => {
    const files = writableFiles({ "data/x.gcmeta.json": "{}" });
    const { ref } = await importData(files, "artifacts/data", "x", new Uint8Array([65]), await draft({ format: "text/plain", parts: [] }));
    assert.deepEqual([ref.path, files.store.get("data/x.gcmeta.json"), files.store.has("data/x")], ["artifacts/data/x (2)", "{}", false]);
  });

  it("never adopts a leftover description on a numbered candidate either", async () => {
    const files = writableFiles();
    await importData(files, "artifacts/data", "sales.csv", BYTES, await draft());
    await importData(files, "artifacts/data", "sales.csv", BYTES, await draft());
    files.store.delete("data/sales (2).csv");
    const { ref } = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft());
    assert.deepEqual([ref.path, files.store.has("data/sales (2).csv")], ["artifacts/data/sales (3).csv", false]);
  });

  it("renames a reserved name", async () => {
    const { ref } = await importData(writableFiles(), "artifacts", "odd.gcmeta.json", BYTES, await draft());
    assert.equal(ref.path, "artifacts/odd.gcmeta.json.data");
  });

  it("moves on when another writer creates the primary first", async () => {
    const files = writableFiles();
    const racing: FileOps = {
      ...files,
      writeIf: async (rel, content, expect) => {
        if (rel === "data/sales.csv") files.store.set(rel, "theirs");
        return files.writeIf(rel, content, expect);
      },
    };
    const { ref } = await importData(racing, "artifacts/data", "sales.csv", BYTES, await draft());
    assert.deepEqual([ref.path, files.store.get("data/sales.csv")], ["artifacts/data/sales (2).csv", "theirs"]);
  });

  it("never writes a description beside a primary it lost, even one holding the same bytes", async () => {
    const given = await draft();
    await Promise.all(
      ["theirs", SALES_CSV].map(async (theirs) => {
        const files = writableFiles();
        const writes: string[] = [];
        const racing: FileOps = {
          ...files,
          writeIf: async (rel, content, expect) => {
            writes.push(rel);
            if (rel === "data/sales.csv") files.store.set(rel, theirs);
            return files.writeIf(rel, content, expect);
          },
        };
        const { ref } = await importData(racing, "artifacts/data", "sales.csv", BYTES, given);
        assert.deepEqual([ref.path, files.store.has(KEY), writes.includes(KEY)], ["artifacts/data/sales (2).csv", false, false], theirs);
      }),
    );
  });

  it("retries with intact bytes when the host clears the buffer of a lost create", async () => {
    const files = writableFiles({ "data/x.csv": "theirs" });
    const clearing: FileOps = {
      ...files,
      exists: async () => false,
      writeIf: async (rel, content, expect) => {
        try {
          return await files.writeIf(rel, content, expect);
        } finally {
          if (typeof content !== "string") content.fill(0);
        }
      },
    };
    const { ref } = await importData(clearing, "artifacts/data", "x.csv", BYTES, await draft());
    assert.deepEqual([ref.path, (await readVerified(files, ref)).result.state], ["artifacts/data/x (2).csv", "fresh"]);
  });

  it("keeps the primary and fails with IncompleteImport naming the chosen candidate, whatever the winner wrote", async () => {
    const valid = JSON.stringify(await csvDescription(SALES_ID, SALES_CSV, { title: "Other" }));
    const given = await draft({ title: "mine" });
    const cases = ["{}", valid].flatMap((theirs) => [false, true].map((numbered) => ({ theirs, numbered })));
    await Promise.all(
      cases.map(async ({ theirs, numbered }) => {
        const files = writableFiles();
        if (numbered) await importData(files, "artifacts/data", "sales.csv", BYTES, given);
        const existing = new Map(files.store);
        const chosen = numbered ? "data/sales (2).csv" : "data/sales.csv";
        const racing: FileOps = {
          ...files,
          writeIf: async (rel, content, expect) => {
            if (rel === `${chosen}.gcmeta.json`) files.store.set(rel, theirs);
            return files.writeIf(rel, content, expect);
          },
        };
        await assert.rejects(importData(racing, "artifacts/data", "sales.csv", BYTES, given), (error: unknown) => {
          assert.ok(error instanceof IncompleteImportError);
          assert.equal(error.path, `artifacts/${chosen}`);
          assert.ok(isWriteConflictError(error.cause));
          return true;
        });
        assert.deepEqual(files.store, new Map([...existing, [chosen, SALES_CSV], [`${chosen}.gcmeta.json`, theirs]]), JSON.stringify({ theirs, numbered }));
      }),
    );
  });

  it("leaves a competing description untouched and wraps any description failure in IncompleteImport", async () => {
    const files = writableFiles();
    const theirs = '{"theirs":true}';
    const competing: FileOps = {
      ...files,
      writeIf: async (rel, content, expect) => {
        if (rel === KEY) files.store.set(rel, theirs);
        return files.writeIf(rel, content, expect);
      },
    };
    await assert.rejects(importData(competing, "artifacts/data", "sales.csv", BYTES, await draft()), IncompleteImportError);
    assert.equal(files.store.get(KEY), theirs);
    const failingFiles = writableFiles();
    const failing: FileOps = {
      ...failingFiles,
      writeIf: async (rel, content, expect) => {
        if (rel !== KEY) return failingFiles.writeIf(rel, content, expect);
        failingFiles.store.set("data/sales.csv", "replaced by another writer");
        throw new Error("EIO");
      },
    };
    await assert.rejects(importData(failing, "artifacts/data", "sales.csv", BYTES, await draft()), (error: unknown) => {
      assert.ok(error instanceof IncompleteImportError && error.cause instanceof Error && error.cause.message === "EIO");
      return true;
    });
    assert.deepEqual([...failingFiles.store.entries()], [["data/sales.csv", "replaced by another writer"]]);
  });
});

describe("importData: what is written", () => {
  it("never writes a description except by one conditional create of the final content", async () => {
    const files = writableFiles();
    const plainWrites: string[] = [];
    const created: string[] = [];
    const watched: FileOps = {
      ...files,
      write: async (rel, content) => (plainWrites.push(rel), files.write(rel, content)),
      writeIf: async (rel, content, expect) => {
        if (rel === KEY && typeof content === "string") created.push(content);
        return files.writeIf(rel, content, expect);
      },
    };
    await importData(watched, "artifacts/data", "sales.csv", BYTES, await draft());
    assert.deepEqual([plainWrites, created], [[], [files.store.get(KEY)]]);
  });

  it("keeps the name's case in every key, so a renamed file on a case-sensitive host is moved, not edited", async () => {
    const files = writableFiles();
    const { ref, token } = await importData(files, "artifacts/Data", "Sales.csv", BYTES, await draft());
    assert.deepEqual([ref.path, [...files.store.keys()]], ["artifacts/Data/Sales.csv", ["Data/Sales.csv", "Data/Sales.csv.gcmeta.json"]]);
    const moved = [...files.store.entries()].map(([key, value]): [string, string] => [key.toLowerCase(), value]);
    files.store.clear();
    moved.forEach(([key, value]) => files.store.set(key, value));
    await assert.rejects(updateDescription(files, ref, token, { title: "A" }), DataMovedError);
    assert.deepEqual(new Map(moved), files.store);
  });

  it("keeps every name byte for byte in its keys, whatever spellings a host could fold", async () => {
    const names = [
      "Sales.csv",
      " Sales.csv",
      "\tSales.csv",
      "\u00E9.csv",
      "e\u0301.csv",
      "\uFF33ales.csv",
      "\u017Fales.csv",
      "sales.csv%2Egcmeta.json",
      "a%20b.csv",
    ];
    const files = writableFiles();
    const given = await draft();
    const refs = await names.reduce<Promise<DataRef[]>>(
      async (done, name) => [...(await done), (await importData(files, "artifacts", name, BYTES, given)).ref],
      Promise.resolve([]),
    );
    assert.deepEqual(
      refs.map((ref) => ref.path),
      names.map((name) => `artifacts/${name}`),
    );
    assert.deepEqual([...files.store.keys()].sort(), names.flatMap((name) => [name, `${name}.gcmeta.json`]).sort());
    await refs.reduce(async (done, ref, index) => {
      await done;
      const { token } = await readVerified(files, ref);
      await updateDescription(files, ref, token ?? "", { title: names[index] });
    }, Promise.resolve());
    const titles = await Promise.all(refs.map(async (ref) => (await readVerified(files, ref)).description?.title));
    assert.deepEqual(titles, names);
  });

  it("changes the store only by the expected conditional writes, and on any write failure by nothing more", async () => {
    const traced = (files: ReturnType<typeof writableFiles>, failing: string | null): { host: FileOps; calls: string[] } => {
      const calls: string[] = [];
      const host: FileOps = {
        ...files,
        write: async (rel, content) => (calls.push(`write ${rel}`), files.write(rel, content)),
        unlink: async (rel) => (calls.push(`unlink ${rel}`), files.unlink(rel)),
        writeIf: async (rel, content, expect) => {
          calls.push(`writeIf ${rel} ${expect === "absent" ? "absent" : "sha256"}`);
          if (rel === failing) throw new Error("ENOSYS");
          return files.writeIf(rel, content, expect);
        },
      };
      return { host, calls };
    };
    const importCase = async (failing: string | null): Promise<string[]> => {
      const { host, calls } = traced(writableFiles(), failing);
      await importData(host, "artifacts/data", "sales.csv", BYTES, await draft()).catch(() => undefined);
      return calls;
    };
    const updateCase = async (failing: string | null): Promise<string[]> => {
      const { files, token, ref } = await imported();
      const { host, calls } = traced(files, failing);
      await updateDescription(host, ref, token, { title: "A" }).catch(() => undefined);
      return calls;
    };
    const both = ["writeIf data/sales.csv absent", `writeIf ${KEY} absent`];
    assert.deepEqual(await Promise.all([importCase(null), importCase("data/sales.csv"), importCase(KEY), updateCase(null), updateCase(KEY)]), [
      both,
      both.slice(0, 1),
      both,
      [`writeIf ${KEY} sha256`],
      [`writeIf ${KEY} sha256`],
    ]);
  });

  it("imports the bytes and draft as passed, whatever the caller changes afterwards", async () => {
    const files = writableFiles();
    const bytes = Buffer.from(SALES_CSV);
    const members: NonNullable<ImportDraft["members"]> = [];
    const pending = importData(files, "artifacts/data", "sales.csv", bytes, await draft({ members }));
    bytes[0] = "X".charCodeAt(0);
    members.push({ name: "n.txt", role: "r", describes: { sha256: "a".repeat(64), bytes: 1 } });
    const { ref } = await pending;
    const verified = await readVerified(files, ref);
    assert.deepEqual([verified.result.state, files.store.get("data/sales.csv"), verified.description?.members], ["fresh", SALES_CSV, []]);
  });

  it("regenerates identity and snapshot even when the draft is a whole existing description", async () => {
    const files = writableFiles();
    const existing: ImportDraft = await csvDescription(SALES_ID, SALES_CSV);
    const other = new TextEncoder().encode("x,y\n1,2\n");
    const { ref } = await importData(files, "artifacts/data", "new.csv", other, existing);
    const verified = await readVerified(files, ref);
    assert.notEqual(ref.id, SALES_ID);
    assert.deepEqual([verified.result.state, verified.description?.describes], ["fresh", { sha256: await sha256Hex(other), bytes: other.length }]);
    assert.notEqual(verified.description?.interpretation, "reading-1");
  });

  it("writes the primary's bytes as given, binary included", async () => {
    const files = writableFiles();
    const binary = Uint8Array.of(0xff, 0x00, 0x80);
    const written: Uint8Array[] = [];
    const capturing: FileOps = {
      ...files,
      writeIf: async (rel, content, expect) => {
        if (typeof content !== "string") written.push(content);
        return files.writeIf(rel, content, expect);
      },
    };
    await importData(capturing, "artifacts/data", "blob.bin", binary, await draft({ format: "application/octet-stream", parts: [] }));
    assert.deepEqual(
      written.map((bytes) => [...bytes]),
      [[0xff, 0x00, 0x80]],
    );
  });

  it("records the snapshot of the binary bytes themselves", async () => {
    const binary = Uint8Array.of(0xff, 0x00, 0x80);
    const files = writableFiles();
    await importData(files, "artifacts/data", "blob.bin", binary, await draft({ format: "application/octet-stream", parts: [] }));
    const stored = await storedDescription(files, "data/blob.bin.gcmeta.json");
    assert.deepEqual(stored["describes"], { sha256: await sha256Hex(binary), bytes: 3 });
  });

  it("writes nothing on a host without writeIf, or for a bad folder, name or draft", async () => {
    const plain = memoryFiles();
    await assert.rejects(importData(plain, "artifacts/data", "sales.csv", BYTES, await draft()), DescriptionsReadOnlyError);
    const files = writableFiles();
    const bad: [string, string, Partial<ImportDraft>][] = [
      ["data", "sales.csv", {}],
      ["artifacts/../x", "sales.csv", {}],
      ["artifacts/data", "a/b.csv", {}],
      ["artifacts/data", "..", {}],
      ["artifacts/data", "sales.csv", { format: "csv" }],
      ["artifacts/data", "sales.csv", { members: [{ name: "n.txt", role: "r", describes: { sha256: "a".repeat(64), bytes: 1 } }] }],
    ];
    await Promise.all(bad.map(async ([dir, name, extra]) => assert.rejects(importData(files, dir, name, BYTES, await draft(extra)), TypeError)));
    assert.deepEqual([plain.store.size, files.store.size], [0, 0]);
  });

  it("propagates a failing exists check instead of guessing a name is free", async () => {
    const files = writableFiles();
    const failing: FileOps = { ...files, exists: async () => Promise.reject(new Error("EACCES")) };
    await assert.rejects(importData(failing, "artifacts/data", "sales.csv", BYTES, await draft()), /EACCES/);
    assert.equal(files.store.size, 0);
  });

  it("propagates a primary write failure that is not a lost race, trying no other name", async () => {
    const files = writableFiles();
    const failing: FileOps = { ...files, writeIf: async (rel) => Promise.reject(new Error(`EIO ${rel}`)) };
    await assert.rejects(importData(failing, "artifacts/data", "sales.csv", BYTES, await draft()), /EIO data\/sales\.csv/);
    assert.equal(files.store.size, 0);
  });
});

describe("updateDescription: only the decision it was given, on the description it read", () => {
  it("edits the title, keeps the interpretation, and returns the stored hash as the new token", async () => {
    const { files, token, ref } = await imported();
    const before = await readVerified(files, ref);
    const next = await updateDescription(files, ref, token, { title: "Sales" });
    const after = await readVerified(files, ref);
    assert.deepEqual([after.description?.title, after.token, after.result.state], ["Sales", next.token, "fresh"]);
    assert.equal(after.description?.interpretation, before.description?.interpretation);
  });

  it("takes the token as the hash of the stored bytes, not of the parsed JSON", async () => {
    const { files, ref, token: importToken } = await imported();
    const reformatted = `${JSON.stringify(JSON.parse(files.store.get(KEY) ?? ""), null, 2)}\n`;
    files.store.set(KEY, reformatted);
    await assert.rejects(updateDescription(files, ref, importToken, { title: "late" }), DescriptionConflictError);
    assert.equal(files.store.get(KEY), reformatted);
    const token = (await readVerified(files, ref)).token ?? "";
    await updateDescription(files, ref, token, { title: "T" });
    assert.equal((await readVerified(files, ref)).description?.title, "T");
  });

  it("returns the token of its own write, not of a write that landed after it", async () => {
    const { files, token, ref } = await imported();
    const interleaving: FileOps = {
      ...files,
      writeIf: async (rel, content, expect) => {
        const receipt = await files.writeIf(rel, content, expect);
        const current: unknown = JSON.parse(files.store.get(KEY) ?? "");
        assert.ok(isJsonObject(current));
        files.store.set(KEY, JSON.stringify({ ...current, title: "B" }));
        return receipt;
      },
    };
    const mine = await updateDescription(interleaving, ref, token, { title: "A" });
    await assert.rejects(updateDescription(files, ref, mine.token, { title: "A2" }), DescriptionConflictError);
    assert.equal((await readVerified(files, ref)).description?.title, "B");
  });

  it("returns from import the token of its own create, not of a write that landed after it", async () => {
    const files = writableFiles();
    const interleaving: FileOps = {
      ...files,
      writeIf: async (rel, content, expect) => {
        const receipt = await files.writeIf(rel, content, expect);
        if (rel === KEY) files.store.set(KEY, JSON.stringify({ ...JSON.parse(String(content)), title: "B" }));
        return receipt;
      },
    };
    const { ref, token } = await importData(interleaving, "artifacts/data", "sales.csv", BYTES, await draft({ title: "A" }));
    await assert.rejects(updateDescription(files, ref, token, { title: "A2" }), DescriptionConflictError);
    assert.equal((await readVerified(files, ref)).description?.title, "B");
  });

  it("lets one of two writers holding one token win; the other gets DescriptionConflict and the winner's bytes stay", async () => {
    const { files, token, ref } = await imported();
    const outcomes = await Promise.allSettled([updateDescription(files, ref, token, { title: "A" }), updateDescription(files, ref, token, { title: "B" })]);
    const rejected = outcomes.filter((outcome) => outcome.status === "rejected");
    assert.equal(rejected.length, 1);
    assert.ok(rejected[0]?.status === "rejected" && rejected[0].reason instanceof DescriptionConflictError);
    const winner = outcomes.findIndex((outcome) => outcome.status === "fulfilled");
    assert.equal((await readVerified(files, ref)).description?.title, ["A", "B"][winner]);
  });

  it("lets only one of two identical concurrent appends win, so no decision is silently merged", async () => {
    const { files, token, ref } = await imported();
    const edit: DescriptionEdit = { addNotes: [{ text: "Reviewed", source: "user", at: "2026-12-28T00:00:00Z" }] };
    const results = await Promise.allSettled([updateDescription(files, ref, token, edit), updateDescription(files, ref, token, edit)]);
    const rejected = results.filter((result) => result.status === "rejected");
    assert.deepEqual([results.length - rejected.length, rejected.length], [1, 1]);
    assert.ok(rejected.every((result) => result.reason instanceof DescriptionConflictError));
    assert.equal((await readVerified(files, ref)).description?.notes?.length, 1);
  });

  it("refuses an old token for every kind of edit, whatever happened to the description and when, and writes nothing", async () => {
    const note: Note = { text: "Reviewed", source: "user", at: "2026-12-28T00:00:00Z" };
    const edits: DescriptionEdit[] = [
      { title: "A" },
      { summary: "S" },
      { access: { modelMayReadValues: false } },
      { annotations: { "@a/x:k@1": 1 } },
      { addNotes: [note] },
    ];
    type Event = (files: ReturnType<typeof writableFiles>, ref: DataRef, token: string, edit: DescriptionEdit) => Promise<void>;
    const events: Record<string, Event> = {
      "the same edit": async (files, ref, token, edit) => void (await updateDescription(files, ref, token, edit)),
      "another edit": async (files, ref, token) => void (await updateDescription(files, ref, token, { title: "other" })),
      reformatting: async (files) => void files.store.set(KEY, `${JSON.stringify(JSON.parse(files.store.get(KEY) ?? ""), null, 2)}\n`),
      deletion: async (files) => void files.store.delete(KEY),
    };
    const cases = edits.flatMap((edit) =>
      Object.entries(events).flatMap(([name, event]) =>
        ["before the read", "right after the read", "during the write"].map((when) => ({ edit, name, event, when })),
      ),
    );
    await Promise.all(
      cases.map(async ({ edit, name, event, when }) => {
        const { files, token, ref } = await imported();
        const after: { snapshot: Map<string, string | Uint8Array> | null } = { snapshot: null };
        const happen = async (): Promise<void> => {
          await event(files, ref, token, edit);
          after.snapshot = new Map(files.store);
        };
        if (when === "before the read") await happen();
        const host: FileOps = {
          ...files,
          readBytes: async (rel) => {
            const bytes = await files.readBytes(rel);
            if (rel === KEY && when === "right after the read" && after.snapshot === null) await happen();
            return bytes;
          },
          writeIf: async (rel, content, expect) => {
            if (after.snapshot === null) await happen();
            return files.writeIf(rel, content, expect);
          },
        };
        const where = `${JSON.stringify(edit)} with ${name} ${when}`;
        await assert.rejects(
          updateDescription(host, ref, token, edit),
          (error: unknown) => [DescriptionConflictError, DataMovedError].some((refusal) => error instanceof refusal),
          where,
        );
        assert.deepEqual(files.store, after.snapshot, where);
      }),
    );
  });

  it("refuses a late edit made with an old token", async () => {
    const { files, token, ref } = await imported();
    await updateDescription(files, ref, token, { title: "A" });
    await assert.rejects(updateDescription(files, ref, token, { summary: "late" }), DescriptionConflictError);
    await assert.rejects(updateDescription(files, ref, token, { title: "A" }), DescriptionConflictError);
    assert.equal((await readVerified(files, ref)).description?.summary, undefined);
  });

  it("maps a lost writeIf to DescriptionConflict, with no retry", async () => {
    const { files, token, ref } = await imported();
    const attempts: string[] = [];
    const original = files.store.get(KEY) ?? "";
    const racing: FileOps = {
      ...files,
      writeIf: async (rel, content, expect) => {
        attempts.push(rel);
        files.store.set(rel, attempts.length === 1 ? `${original} ` : original);
        return files.writeIf(rel, content, expect);
      },
    };
    await assert.rejects(updateDescription(racing, ref, token, { title: "A" }), DescriptionConflictError);
    assert.equal(attempts.length, 1);
  });

  it("never merges a pending note into a title another writer changed first", async () => {
    const { files, token, ref } = await imported();
    const racing: FileOps = {
      ...files,
      writeIf: async (rel, content, expect) => {
        const current: unknown = JSON.parse(files.store.get(KEY) ?? "");
        assert.ok(isJsonObject(current));
        files.store.set(KEY, JSON.stringify({ ...current, title: "B" }));
        return files.writeIf(rel, content, expect);
      },
    };
    const note: Note = { text: "A's note", source: "user", at: "2026-12-28T00:00:00Z" };
    await assert.rejects(updateDescription(racing, ref, token, { addNotes: [note] }), DescriptionConflictError);
    const after = (await readVerified(files, ref)).description;
    assert.deepEqual([after?.title, after?.notes], ["B", undefined]);
  });

  it("still writes conditionally when the edit leaves the bytes as they are, so a decision made meanwhile is not lost", async () => {
    const { files, token: importToken, ref } = await imported();
    const { token } = await updateDescription(files, ref, importToken, { access: { modelMayReadValues: false } });
    const racing: FileOps = {
      ...files,
      writeIf: async (rel, content, expect) => {
        const current: unknown = JSON.parse(files.store.get(KEY) ?? "");
        assert.ok(isJsonObject(current));
        files.store.set(KEY, JSON.stringify({ ...current, access: { modelMayReadValues: true } }));
        return files.writeIf(rel, content, expect);
      },
    };
    await assert.rejects(updateDescription(racing, ref, token, { access: { modelMayReadValues: false } }), DescriptionConflictError);
    assert.equal((await readVerified(files, ref)).description?.access?.modelMayReadValues, true);
  });

  it("refuses when the description read is not the token's, even if the old bytes come back before the write", async () => {
    const files = writableFiles();
    const { ref, token } = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft());
    const original = files.store.get(KEY) ?? "";
    const newer = await updateDescription(files, ref, token, { title: "Newer" });
    assert.notEqual(newer.token, token);
    const newerBytes = files.store.get(KEY);
    const restoring: FileOps = {
      ...files,
      writeIf: async (rel, content, expect) => {
        files.store.set(rel, original);
        return files.writeIf(rel, content, expect);
      },
    };
    await assert.rejects(updateDescription(restoring, ref, token, { summary: "late" }), DescriptionConflictError);
    assert.equal(files.store.get(KEY), newerBytes);
  });

  it("writes the description it read, even if the caller's ref changes while pending", async () => {
    const files = writableFiles();
    const { ref, token } = await importData(files, "artifacts/data", "a.csv", BYTES, await draft());
    const twin = files.store.get("data/a.csv.gcmeta.json") ?? "";
    files.store.set("data/b.csv", SALES_CSV);
    files.store.set("data/b.csv.gcmeta.json", twin);
    const moving = { ...ref };
    const pending = updateDescription(files, moving, token, { title: "A" });
    moving.path = "artifacts/data/b.csv";
    await pending;
    assert.deepEqual([files.store.get("data/b.csv.gcmeta.json") === twin, files.store.get("data/a.csv.gcmeta.json") === twin], [true, false]);
  });

  it("saves the edit as submitted, whatever the caller changes while it is pending", async () => {
    const files = writableFiles();
    const { ref, token } = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft());
    const edit = { access: { modelMayReadValues: false } };
    const pending = updateDescription(files, ref, token, edit);
    edit.access.modelMayReadValues = true;
    await pending;
    assert.equal((await readVerified(files, ref)).description?.access?.modelMayReadValues, false);
  });

  it("refuses to write through a ref whose id is not the stored one, even with the stored token", async () => {
    const files = writableFiles();
    const { ref, token } = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft());
    const before = files.store.get(KEY);
    await assert.rejects(updateDescription(files, { ...ref, id: crypto.randomUUID() }, token, { title: "X" }), DataMovedError);
    assert.equal(files.store.get(KEY), before);
  });

  it("refuses an invalid description, a moved one, and a host without writeIf", async () => {
    const { files, token, ref } = await imported();
    files.store.set("data/sales.csv.gcmeta.json", "{");
    await assert.rejects(updateDescription(files, ref, token, { title: "A" }), InvalidDescriptionError);
    await assert.rejects(updateDescription(files, { ...ref, path: "artifacts/data/none.csv" }, token, { title: "A" }), DataMovedError);
    await assert.rejects(updateDescription(memoryFiles(), ref, token, { title: "A" }), DescriptionsReadOnlyError);
  });

  it("never falls back to a plain write on a host without writeIf", async () => {
    const { files, token, ref } = await imported();
    const before = files.store.get(KEY);
    const plainWrites: string[] = [];
    const { writeIf, ...readOnly } = files;
    assert.ok(writeIf);
    const watched = { ...readOnly, write: async (rel: string, content: string | Uint8Array) => (plainWrites.push(rel), files.write(rel, content)) };
    await assert.rejects(updateDescription(watched, ref, token, { title: "B" }), DescriptionsReadOnlyError);
    assert.deepEqual([files.store.get(KEY) === before, plainWrites], [true, []]);
  });

  it("calls the host's writeIf as a method, so a host relying on this works", async () => {
    const backing = writableFiles();
    class Host {
      readonly backing = backing;
      read = backing.read;
      readBytes = backing.readBytes;
      write = backing.write;
      readDir = backing.readDir;
      stat = backing.stat;
      exists = backing.exists;
      unlink = backing.unlink;
      async writeIf(rel: string, content: string | Uint8Array, expect: { sha256: string } | "absent"): Promise<{ sha256: string }> {
        return this.backing.writeIf(rel, content, expect);
      }
    }
    const host = new Host();
    const { ref, token } = await importData(host, "artifacts/data", "sales.csv", BYTES, await draft());
    await updateDescription(host, ref, token, { title: "T" });
    assert.equal((await readVerified(backing, ref)).description?.title, "T");
  });
});

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const isJsonObject = (value: unknown): value is { [key: string]: Json } => typeof value === "object" && value !== null && !Array.isArray(value);

/** A draft holding every optional structure the description and `table@1` know, so generated tests reach each object. */
function completeDraftFields(): Partial<ImportDraft> {
  const table = {
    range: "A1:B3",
    headerRows: 1,
    csv: { delimiter: ";", quote: '"', encoding: "utf-8", decimal: ",", thousands: ".", comment: "#", skipRows: 0 },
    exclude: [{ range: "A3:B3", reason: "total", source: "user" }],
    missingValues: ["NA"],
    confirmed: ["range"],
    fields: [
      { column: "A", role: "label", header: "Name", type: "string", description: "who", confirmed: ["role"] },
      { column: "B", role: "value", unit: "JPY" },
    ],
  };
  const parts = [
    {
      id: PART_ID,
      kind: "table",
      requires: ["table@1", "@a/x:p@1"],
      extensions: { "table@1": table, "@a/x:p@1": { n: 1 } },
      annotations: { "@a/x:pa@1": { m: 1 } },
    },
  ];
  const ref = { id: "3e9c5e1b-af4d-4088-823b-5d6e7f8091a2", path: "artifacts/data/up.csv" };
  const inputs = [{ ref, describes: { sha256: "b".repeat(64), bytes: 2 }, interpretation: "r" }];
  const notes: Note[] = [{ text: "old", source: "user", at: "2026-12-01T00:00:00Z", part: PART_ID }];
  const datasetWide = { extensions: { "@a/x:d@1": { k: 1 } }, annotations: { "@a/x:old@1": 1 }, access: { modelMayReadValues: true } };
  return { format: "text/csv", title: "t", summary: "s", requires: ["table@1"], parts, inputs, notes, ...datasetWide };
}

// Maps whose keys follow an id grammar (`@ns/name:ext@1`): an arbitrary key there is invalid by construction.
const KEYED_MAPS = new Set(["extensions", "annotations"]);

/** Object nodes an unknown property may be added to: every object except the keyed maps. */
const openObjectPaths = (node: unknown): (string | number)[][] => objectPaths(node).filter((path) => !KEYED_MAPS.has(String(path.at(-1))));

/** Paths to every object node of a JSON tree, the root included. */
function objectPaths(node: unknown, path: (string | number)[] = []): (string | number)[][] {
  if (Array.isArray(node)) return node.flatMap((item, index) => objectPaths(item, [...path, index]));
  if (!isJsonObject(node)) return [];
  return [path, ...Object.entries(node).flatMap(([key, value]) => objectPaths(value, [...path, key]))];
}

/** A copy of `root` with an own `key` (even `__proto__`) added to the object at `path`. */
function withUnknown(root: Json, path: (string | number)[], key: string, value: Json): Json {
  const copy: Json = JSON.parse(JSON.stringify(root));
  const node: unknown = path.reduce<unknown>((at, step) => (isJsonObject(at) || Array.isArray(at) ? Reflect.get(at, step) : undefined), copy);
  assert.ok(isJsonObject(node));
  Object.defineProperty(node, key, { value, enumerable: true, writable: true, configurable: true });
  return copy;
}

describe("updateDescription: unknown data survives", () => {
  it("keeps an unknown property added at any object of a description through an edit of every editable field", async () => {
    const files = writableFiles();
    await importData(files, "artifacts/data", "sales.csv", BYTES, await draft(completeDraftFields()));
    const member = { name: "notes.txt", role: "notes", describes: { sha256: "c".repeat(64), bytes: 1 } };
    const imported: Json = JSON.parse(files.store.get(KEY) ?? "");
    assert.ok(isJsonObject(imported));
    const base: Json = { ...imported, members: [member] };
    const ref = { id: String(imported["id"]), path: "artifacts/data/sales.csv" };
    const unknowns: [string, Json][] = [
      ["__proto__", { future: 1 }],
      ["future", { n: [1, { k: null }], s: "x" }],
    ];
    const newNote: Note & { future: number } = { text: "new", source: "user", at: "2026-12-28T00:00:00Z", part: PART_ID, future: 1 };
    const edit: DescriptionEdit = { title: "T", summary: "S", access: { modelMayReadValues: false }, annotations: { "@a/x:new@1": 2 }, addNotes: [newNote] };
    const outcomes = await Promise.all(
      openObjectPaths(base).flatMap((path) =>
        unknowns.map(async ([key, value]) => {
          const tree = withUnknown(base, path, key, value);
          const text = JSON.stringify(tree);
          const caseFiles = writableFiles({ [KEY]: text, "data/sales.csv": SALES_CSV });
          await updateDescription(caseFiles, ref, await sha256Hex(new TextEncoder().encode(text)), edit);
          assert.ok(isJsonObject(tree) && isJsonObject(tree["access"]) && isJsonObject(tree["annotations"]) && Array.isArray(tree["notes"]));
          const expected = {
            ...tree,
            title: "T",
            summary: "S",
            access: { ...tree["access"], modelMayReadValues: false },
            annotations: { ...tree["annotations"], "@a/x:new@1": 2 },
            notes: [...tree["notes"], newNote],
          };
          assert.deepStrictEqual(JSON.parse(caseFiles.store.get(KEY) ?? ""), JSON.parse(JSON.stringify(expected)), `${key} at ${JSON.stringify(path)}`);
          return "kept";
        }),
      ),
    );
    assert.ok(outcomes.length > 0 && outcomes.every((outcome) => outcome === "kept"));
  });

  it("keeps an unknown property added at any object of a draft through import", async () => {
    const generated = new Set(["schema", "id", "describes", "interpretation"]);
    const given: Json = JSON.parse(JSON.stringify(await draft(completeDraftFields())));
    assert.ok(isJsonObject(given));
    const base: Json = Object.fromEntries(Object.entries(given).filter(([key]) => !generated.has(key)));
    const unknowns: [string, Json][] = [
      ["__proto__", { future: 1 }],
      ["future", { n: [1, { k: null }], s: "x" }],
    ];
    const outcomes = await Promise.all(
      openObjectPaths(base).flatMap((path) =>
        unknowns.map(async ([key, value]) => {
          const tree = withUnknown(base, path, key, value);
          const files = writableFiles();
          await importData(files, "artifacts/data", "sales.csv", BYTES, JSON.parse(JSON.stringify(tree)));
          const stored: Json = JSON.parse(files.store.get(KEY) ?? "");
          assert.ok(isJsonObject(stored));
          const kept = Object.fromEntries(Object.entries(stored).filter(([name]) => !generated.has(name)));
          assert.deepStrictEqual(kept, JSON.parse(JSON.stringify(tree)), `${key} at ${JSON.stringify(path)}`);
          return "kept";
        }),
      ),
    );
    assert.ok(outcomes.length > 0 && outcomes.every((outcome) => outcome === "kept"));
  });

  it("keeps unknown properties, and removes a field set to null", async () => {
    const { files, token, ref } = await imported();
    const key = "data/sales.csv.gcmeta.json";
    const stored = await storedDescription(files, key);
    files.store.set(key, JSON.stringify({ ...stored, title: "Old", extra: { a: 1 } }));
    const current = (await readVerified(files, ref)).token ?? "";
    assert.notEqual(current, token);
    await updateDescription(files, ref, current, { title: null, addNotes: [{ text: "n", source: "user", at: "2026-12-28T00:00:00Z" }] });
    const after = await storedDescription(files, key);
    assert.deepEqual([after["title"], after["extra"], Array.isArray(after["notes"])], [undefined, { a: 1 }, true]);
  });

  it("keeps signed zero, as an exact double, through an edit", async () => {
    const { files, ref } = await imported();
    files.store.set(KEY, files.store.get(KEY)?.replace(/\}$/, ',"extra":{"x":-1,"y":-0,"z":0,"s":"-0"}}') ?? "");
    await updateDescription(files, ref, (await readVerified(files, ref)).token ?? "", { title: "T" });
    const extra = (await storedDescription(files, KEY))["extra"];
    assert.ok(typeof extra === "object" && extra !== null && "y" in extra && "z" in extra && "s" in extra);
    assert.deepEqual([Object.is(extra.y, -0), Object.is(extra.z, 0), extra.s], [true, true, "-0"]);
  });

  it("refuses an edit that would write a stored number JSON cannot hold, and writes nothing", async () => {
    await Promise.all(
      ["1e400", "-1e400", "[1,1e400]"].map(async (big) => {
        const { files, ref } = await imported();
        files.store.set(KEY, files.store.get(KEY)?.replace(/\}$/, `,"extra":{"big":${big}}}`) ?? "");
        const before = files.store.get(KEY);
        const { token } = await readVerified(files, ref);
        await assert.rejects(
          updateDescription(files, ref, token ?? "", { title: "T" }),
          refusedAsNonFinite(/holds -?Infinity at "(big|1)", which JSON would write as null/),
        );
        assert.equal(files.store.get(KEY), before);
      }),
    );
  });

  it("refuses NaN and infinities, boxed too, given in an edit or a draft, and writes nothing", async () => {
    const { files, ref, token } = await imported();
    const before = files.store.get(KEY);
    const values = [Number.NaN, Number.POSITIVE_INFINITY, boxed(Number.NEGATIVE_INFINITY)];
    await Promise.all(
      values.map((value) =>
        assert.rejects(updateDescription(files, ref, token, { annotations: { "@a/x:one@1": { value } } }), /which JSON would write as null/),
      ),
    );
    assert.equal(files.store.get(KEY), before);
    const fresh = writableFiles();
    const given = await draft({ extensions: { "@a/x:scale@1": { factor: Number.POSITIVE_INFINITY } } });
    await assert.rejects(importData(fresh, "artifacts/data", "sales.csv", BYTES, given), /Infinity at "factor"/);
    assert.equal(fresh.store.size, 0);
  });

  it("writes a boxed finite number as its value, as before", async () => {
    const { files, ref, token } = await imported();
    await updateDescription(files, ref, token, { annotations: { "@a/x:one@1": { value: boxed(FINITE_BOXED) } } });
    const annotations = (await storedDescription(files, KEY))["annotations"];
    assert.deepEqual(annotations, { "@a/x:one@1": { value: FINITE_BOXED } });
  });

  it("keeps signed zero given in a draft and in an edit", async () => {
    const files = writableFiles();
    const given = await draft({ extensions: { "@a/x:scale@1": { offset: -0 } } });
    const { ref, token } = await importData(files, "artifacts/data", "sales.csv", BYTES, given);
    await updateDescription(files, ref, token, { annotations: { "@a/x:one@1": { value: -0 } } });
    const text = files.store.get(KEY) ?? "";
    assert.deepEqual([text.includes('"offset":-0'), text.includes('"value":-0')], [true, true]);
  });

  it("keeps unknown access properties, other annotations, and stored notes", async () => {
    const files = writableFiles();
    const { ref } = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft());
    const note = { text: "old", source: "user", at: "2026-12-01T00:00:00Z", future: 1 };
    const stored = {
      ...(await storedDescription(files, KEY)),
      access: { modelMayReadValues: true, future: "keep" },
      annotations: { "@a/x:one@1": 1, "@a/x:two@1": 2 },
      notes: [note],
    };
    files.store.set(KEY, JSON.stringify(stored));
    const token = (await readVerified(files, ref)).token ?? "";
    const added: Note = { text: "new", source: "inferred", at: "2026-12-28T00:00:00Z" };
    await updateDescription(files, ref, token, {
      access: { modelMayReadValues: false },
      annotations: { "@a/x:one@1": null, "@a/x:three@1": 3 },
      addNotes: [added],
    });
    const after = await storedDescription(files, KEY);
    assert.deepEqual(after["access"], { modelMayReadValues: false, future: "keep" });
    assert.deepEqual(after["annotations"], { "@a/x:two@1": 2, "@a/x:three@1": 3 });
    assert.deepEqual(after["notes"], [note, added]);
  });

  it("replaces and removes only the annotations the edit names, keeping a stored null", async () => {
    const files = writableFiles();
    const { ref, token } = await importData(
      files,
      "artifacts/data",
      "sales.csv",
      BYTES,
      await draft({ annotations: { "@a/x:one@1": null, "@a/x:gone@1": 1, "@a/x:swap@1": 1 } }),
    );
    await updateDescription(files, ref, token, { annotations: { "@b/y:two@1": 2, "@a/x:gone@1": null, "@a/x:swap@1": 2 } });
    assert.deepEqual((await storedDescription(files, KEY))["annotations"], { "@a/x:one@1": null, "@a/x:swap@1": 2, "@b/y:two@1": 2 });
  });

  it("keeps access, notes and annotations through a title-only edit", async () => {
    const files = writableFiles();
    const note: Note & { future: number } = { text: "keep", source: "user", at: "2026-12-01T00:00:00Z", future: 1 };
    const kept = { access: { modelMayReadValues: false, future: "x" }, annotations: { "@a/x:one@1": { deep: [1] } }, notes: [note] };
    const { ref, token } = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft(kept));
    await updateDescription(files, ref, token, { title: "New" });
    const after = await storedDescription(files, KEY);
    assert.deepEqual([after["access"], after["annotations"], after["notes"]], [kept.access, kept.annotations, kept.notes]);
  });

  it("keeps title, summary, interpretation and unknown snapshot properties through an annotation or access edit", async () => {
    const { files, ref } = await imported();
    const stored = await storedDescription(files, KEY);
    const describes = stored["describes"];
    assert.ok(typeof describes === "object" && describes !== null);
    files.store.set(KEY, JSON.stringify({ ...stored, title: "T", summary: "S", describes: { ...describes, future: "keep" } }));
    const token = (await readVerified(files, ref)).token ?? "";
    const next = await updateDescription(files, ref, token, { annotations: { "@a/x:one@1": 1 } });
    await updateDescription(files, ref, next.token, { access: { modelMayReadValues: false } });
    const after = await storedDescription(files, KEY);
    assert.deepEqual(
      [after["title"], after["summary"], after["interpretation"], after["describes"]],
      ["T", "S", stored["interpretation"], { ...describes, future: "keep" }],
    );
  });

  it("keeps parts, inputs, requires and part metadata through import and edit", async () => {
    const files = writableFiles();
    const { parts } = await csvDescription(SALES_ID, SALES_CSV);
    const withFuture = (part: NonNullable<typeof parts>[number]): Record<string, unknown> => {
      const table = part.extensions["table@1"];
      assert.ok(typeof table === "object" && table !== null && "fields" in table && Array.isArray(table.fields));
      const fields: unknown[] = table.fields.map((field: unknown) => (typeof field === "object" ? { ...field, future: { precision: 2 } } : field));
      return { ...part.extensions, "table@1": { ...table, fields, future: 42 }, "@a/x:scale@1": { factor: 1000 } };
    };
    const richParts = (parts ?? []).map((part) => ({
      ...part,
      extensions: withFuture(part),
      requires: ["table@1"],
      annotations: { "@a/x:p@1": { n: 1 } },
      extra: [1],
    }));
    const inputs = [
      {
        ref: { id: "3e9c5e1b-af4d-4088-823b-5d6e7f8091a2", path: "artifacts/data/up.csv", future: 1 },
        describes: { sha256: "b".repeat(64), bytes: 2, future: 2 },
        interpretation: "r",
        extra: 3,
      },
    ];
    const given = { ...(await draft({ parts: richParts, inputs, requires: ["table@1"] })), future: { precision: 2 } };
    const { ref, token } = await importData(files, "artifacts/data", "sales.csv", BYTES, given);
    const before = await storedDescription(files, KEY);
    assert.deepEqual([before["parts"], before["inputs"], before["requires"], before["future"]], [richParts, inputs, ["table@1"], { precision: 2 }]);
    await updateDescription(files, ref, token, { title: "T" });
    const after = await storedDescription(files, KEY);
    assert.deepEqual({ ...after, title: undefined }, { ...before, title: undefined });
  });

  it("keeps dataset-wide extensions from the draft, and members, through an edit", async () => {
    const files = writableFiles();
    const extensions = { "@a/x:scale@1": { factor: 1000 } };
    const { ref } = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft({ requires: ["@a/x:scale@1"], extensions }));
    assert.deepEqual([(await storedDescription(files, KEY))["extensions"], (await storedDescription(files, KEY))["requires"]], [extensions, ["@a/x:scale@1"]]);
    files.store.set("data/notes.txt", "n");
    const members = [{ name: "notes.txt", role: "notes", describes: { sha256: await sha256Hex(new TextEncoder().encode("n")), bytes: 1 }, extra: 1 }];
    const stored = { ...(await storedDescription(files, KEY)), members };
    files.store.set(KEY, JSON.stringify(stored));
    await updateDescription(files, ref, (await readVerified(files, ref)).token ?? "", { title: "T" });
    const after = await storedDescription(files, KEY);
    assert.deepEqual([after["members"], after["extensions"], after["requires"]], [stored.members, extensions, ["@a/x:scale@1"]]);
  });
});

describe("a write never makes a description unreadable", () => {
  it("refuses an edit that would make the description invalid, writing nothing", async () => {
    const { files, token, ref } = await imported();
    const before = files.store.get("data/sales.csv.gcmeta.json");
    await assert.rejects(updateDescription(files, ref, token, { summary: "x".repeat(5000) }), TypeError);
    assert.equal(files.store.get("data/sales.csv.gcmeta.json"), before);
  });

  it("refuses an edit or import whose stored form would be too large to verify, writing nothing", async () => {
    const files = writableFiles();
    const { ref } = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft());
    const stored = await storedDescription(files, KEY);
    const fits = JSON.stringify({ ...stored, title: "A", annotations: { "@a/x:pad@1": "" } });
    const padded = JSON.stringify({ ...stored, title: "A", annotations: { "@a/x:pad@1": "p".repeat(VERIFY_MAX_BYTES - fits.length) } });
    assert.equal(padded.length, VERIFY_MAX_BYTES);
    files.store.set(KEY, padded);
    const token = (await readVerified(files, ref)).token ?? "";
    await updateDescription(files, ref, token, { title: "B" });
    assert.equal(files.store.get(KEY)?.length, VERIFY_MAX_BYTES);
    const next = (await readVerified(files, ref)).token ?? "";
    await assert.rejects(updateDescription(files, ref, next, { title: "BB" }), RangeError);
    await assert.rejects(updateDescription(files, ref, next, { title: "円" }), RangeError);
    assert.equal(files.store.get(KEY)?.length, VERIFY_MAX_BYTES);
    const empty = writableFiles();
    await assert.rejects(importData(empty, "artifacts/data", "big.csv", BYTES, await draft({ title: "t".repeat(VERIFY_MAX_BYTES) })), RangeError);
    assert.equal(empty.store.size, 0);
  });
});

describe("applyEdit", () => {
  const base = (): Promise<DataDescription> => csvDescription(SALES_ID, SALES_CSV, { title: "T", summary: "S" });

  it("changes only the editable fields and copies everything else", async () => {
    const description = await base();
    const edit: DescriptionEdit = { title: "New", summary: null };
    const result = applyEdit(description, edit);
    assert.ok("edited" in result);
    const { title, summary, ...rest } = result.edited;
    const { title: oldTitle, summary: oldSummary, ...oldRest } = description;
    assert.deepEqual([title, summary, oldTitle, oldSummary], ["New", undefined, "T", "S"]);
    assert.deepEqual(rest, oldRest);
  });

  it("writes an empty string as a value, not as a removal", async () => {
    const result = applyEdit(await base(), { title: "", summary: "" });
    assert.ok("edited" in result);
    assert.deepEqual([result.edited.title, result.edited.summary], ["", ""]);
  });

  it("ignores keys that are not editable, and reports an edit that breaks the description", async () => {
    const description = await base();
    const sneaky: DescriptionEdit & Record<string, unknown> = { interpretation: "changed", format: "x", parts: [], extensions: { "x@1": {} }, describes: null };
    const result = applyEdit(description, sneaky);
    assert.ok("edited" in result);
    assert.deepEqual(result.edited, description);
    const broken = applyEdit(description, { summary: "x".repeat(5000) });
    assert.ok("problem" in broken);
  });
});

/** A host's own conflict class: not the protocol's, so only its name says what it is. */
class HostConflict extends Error {
  override name = "WriteConflictError";
}

/** Rethrows the host's lost writes as `replace(rel)`, as a host with its own error class would. With `raceOn`,
 *  another writer changes that file between the plugin's read and its conditional write. */
function rethrowingConflicts(files: ReturnType<typeof writableFiles>, replace: (rel: string) => Error, raceOn?: string): FileOps {
  return {
    ...files,
    writeIf: async (rel, content, expect) => {
      if (rel === raceOn) files.store.set(rel, `${files.store.get(rel) ?? ""} `);
      try {
        return await files.writeIf(rel, content, expect);
      } catch (error) {
        throw isWriteConflictError(error) ? replace(rel) : error;
      }
    },
  };
}

const hostConflict = (rel: string): Error => new HostConflict(rel);
const otherError = (rel: string): Error => new Error(`EEXIST ${rel}`);

describe("a host's own conflict error", () => {
  it("is recognised by name: an import takes the next free name", async () => {
    const files = writableFiles({ "data/sales.csv": "theirs" });
    const host: FileOps = { ...rethrowingConflicts(files, hostConflict), exists: async () => false };
    const { ref } = await importData(host, "artifacts/data", "sales.csv", BYTES, await draft());
    assert.deepEqual([ref.path, files.store.get("data/sales.csv")], ["artifacts/data/sales (2).csv", "theirs"]);
  });

  it("is recognised by name: an update that lost a race is a DescriptionConflict", async () => {
    const { files, ref, token } = await imported();
    const host = rethrowingConflicts(files, hostConflict, KEY);
    await assert.rejects(updateDescription(host, ref, token, { title: "late" }), DescriptionConflictError);
  });

  it("an error with another name still stops the import and the update", async () => {
    const files = writableFiles({ "data/sales.csv": "theirs" });
    const host: FileOps = { ...rethrowingConflicts(files, otherError), exists: async () => false };
    await assert.rejects(importData(host, "artifacts/data", "sales.csv", BYTES, await draft()), /EEXIST data\/sales\.csv/);
    assert.deepEqual([...files.store.keys()], ["data/sales.csv"]);
    const { files: racing, ref, token } = await imported();
    const failing = rethrowingConflicts(racing, otherError, KEY);
    await assert.rejects(updateDescription(failing, ref, token, { title: "late" }), /EEXIST data\/sales\.csv\.gcmeta\.json/);
  });
});

const BOM_CSV = [239, 187, 191, 65, 10];

async function writesBytesAsGiven(): Promise<void> {
  const files = writableFiles();
  const written = new Map<string, Uint8Array>();
  const capturing: FileOps = {
    ...files,
    writeIf: async (rel, content, expect) => {
      written.set(rel, typeof content === "string" ? new TextEncoder().encode(content) : new Uint8Array(content));
      return files.writeIf(rel, content, expect);
    },
  };
  const bytes = new Uint8Array(BOM_CSV);
  const { ref } = await importData(capturing, "artifacts/data", "bom.csv", bytes, await draft());
  assert.deepEqual([...(written.get(artifactKey(ref.path)) ?? [])], BOM_CSV);
  const description: unknown = JSON.parse(new TextDecoder().decode(written.get(`${artifactKey(ref.path)}.gcmeta.json`)));
  assert.ok(isRecord(description));
  assert.deepEqual(description["describes"], { sha256: await sha256Hex(bytes), bytes: BOM_CSV.length });
}

async function passesOverLeftoverAfterLostCreate(): Promise<void> {
  const files = writableFiles({ "data/sales (2).csv.gcmeta.json": "{}" });
  const racing: FileOps = {
    ...files,
    writeIf: async (rel, content, expect) => {
      if (rel === "data/sales.csv") files.store.set(rel, "theirs");
      return files.writeIf(rel, content, expect);
    },
  };
  const { ref } = await importData(racing, "artifacts/data", "sales.csv", BYTES, await draft());
  assert.deepEqual(
    [ref.path, files.store.get("data/sales.csv"), files.store.has("data/sales (2).csv"), files.store.get("data/sales (2).csv.gcmeta.json")],
    ["artifacts/data/sales (3).csv", "theirs", false, "{}"],
  );
}

const LEFT_FROM_REVIEW: [string, () => Promise<void>][] = [
  ["writes a CSV's bytes as given, a byte-order mark included, and describes those bytes", writesBytesAsGiven],
  ["after losing the primary's create, passes over a candidate holding only a leftover description", passesOverLeftoverAfterLostCreate],
];

describe("importData: cases left from the review of the write path", () => LEFT_FROM_REVIEW.forEach(([title, run]) => it(title, run)));

// The longest name an import writes: the stem numbered as the last attempt, the extension, then the description suffix.
const CSV_EXTENSION = ".csv";
const NUMBERED_ROOM = ` (${IMPORT_NAME_ATTEMPTS})`;
const DESCRIPTION_SUFFIX_TEXT = ".gcmeta.json";
const ASCII_STEM_AT_LIMIT = MAX_STORED_NAME_BYTES - NUMBERED_ROOM.length - CSV_EXTENSION.length - DESCRIPTION_SUFFIX_TEXT.length;
const THREE_BYTE_CHAR = "\u3042";
const UTF8_BYTES_OF_THREE_BYTE_CHAR = 3;
const MULTIBYTE_STEM_AT_LIMIT = Math.floor(ASCII_STEM_AT_LIMIT / UTF8_BYTES_OF_THREE_BYTE_CHAR);

/** Three UTF-8 bytes; under NFKC four three-byte letters. */
const SQUARE_KK = "\u337F";
const SQUARE_KK_COUNT = 70;
/** Two UTF-8 bytes, upper-cased to a three-byte letter. */
const SWASH_S = "\u023F";
const SWASH_S_COUNT = 116;

const csvNamed = (stem: string): string => `${stem}${CSV_EXTENSION}`;
const utf8Length = (text: string): number => new TextEncoder().encode(text).length;

/** Two UTF-8 bytes, and two in every spelling a host stores. */
const TWO_BYTE_CHAR = "\u0434";
const MIXED_TWO_BYTE_COUNT = 10;
const MIXED_THREE_BYTE_COUNT = 40;
const MIXED_MULTIBYTE = `${TWO_BYTE_CHAR.repeat(MIXED_TWO_BYTE_COUNT)}${THREE_BYTE_CHAR.repeat(MIXED_THREE_BYTE_COUNT)}`;
/** ASCII letters around multibyte ones, filling the longest stored name to exactly the limit. */
const MIXED_STEM_AT_LIMIT = `a${MIXED_MULTIBYTE}${"b".repeat(ASCII_STEM_AT_LIMIT - utf8Length(MIXED_MULTIBYTE) - 1)}`;
/** The data file, then its description. */
const WRITES_OF_AN_IMPORT = 2;

/** A host where every name importing `name` tries but the last is taken, and whose file system refuses a longer name. */
function onlyLastNameFree(name: string): { host: ReturnType<typeof writableFiles>; calls: HostCalls } {
  const files = writableFiles();
  const taken = new Set(
    candidateNames(name)
      .slice(0, -1)
      .map((candidate) => `data/${candidate}`),
  );
  return countingCalls({
    ...files,
    exists: async (rel) => taken.has(rel) || files.exists(rel),
    writeIf: async (rel, content, expect) => {
      if (utf8Length(rel.slice(rel.lastIndexOf("/") + 1)) > MAX_STORED_NAME_BYTES) throw new Error(`ENAMETOOLONG ${rel}`);
      if (taken.has(rel)) throw new WriteConflictError(rel);
      return files.writeIf(rel, content, expect);
    },
  });
}

/** Imports `name` with only its last name free: the data and a description of exactly the limit are written there. */
async function importsUnderLastName(name: string): Promise<void> {
  const { host, calls } = onlyLastNameFree(name);
  const { ref } = await importData(host, "artifacts/data", name, BYTES, await draft());
  const last = candidateNames(name).at(-1) ?? "";
  const descriptionName = `${last}${DESCRIPTION_SUFFIX_TEXT}`;
  assert.equal(ref.path, `artifacts/data/${last}`);
  assert.equal(utf8Length(descriptionName), MAX_STORED_NAME_BYTES);
  assert.deepEqual([...host.store.keys()], [`data/${last}`, `data/${descriptionName}`]);
  assert.equal((await storedDescription(host, `data/${descriptionName}`))["id"], ref.id);
  assert.ok(calls.writeIf >= WRITES_OF_AN_IMPORT);
}

describe("names too long to keep beside a description", () => {
  it("count the last numbered name with the description suffix", () => {
    assert.equal(longestStoredName("a.csv"), `a${NUMBERED_ROOM}${CSV_EXTENSION}${DESCRIPTION_SUFFIX_TEXT}`);
    assert.equal(longestStoredName("x.gcmeta.json"), `x.gcmeta.json${NUMBERED_ROOM}.data${DESCRIPTION_SUFFIX_TEXT}`);
  });

  it("take a name whose longest stored name is exactly at the limit, and refuse one byte more", () => {
    assert.equal(isNameTooLongToStore(csvNamed("a".repeat(ASCII_STEM_AT_LIMIT))), false);
    assert.equal(isNameTooLongToStore(csvNamed("a".repeat(ASCII_STEM_AT_LIMIT + 1))), true);
  });

  it("count UTF-8 bytes, not characters", () => {
    assert.equal(isNameTooLongToStore(csvNamed(THREE_BYTE_CHAR.repeat(MULTIBYTE_STEM_AT_LIMIT))), false);
    assert.equal(isNameTooLongToStore(csvNamed(THREE_BYTE_CHAR.repeat(MULTIBYTE_STEM_AT_LIMIT + 1))), true);
  });

  it("take a name mixing ASCII and multibyte letters at exactly the limit, and refuse one byte more", () => {
    const atLimit = csvNamed(MIXED_STEM_AT_LIMIT);
    const oneMore = csvNamed(`${MIXED_STEM_AT_LIMIT}c`);
    assert.deepEqual(
      [atLimit, oneMore].map((name) => [utf8Length(longestStoredName(name)), isNameTooLongToStore(name)]),
      [
        [MAX_STORED_NAME_BYTES, false],
        [MAX_STORED_NAME_BYTES + 1, true],
      ],
    );
  });

  it("count the bytes of every spelling a host may store: compatibility and case mapping lengthen a name", () => {
    const fitsAsGiven = csvNamed(SQUARE_KK.repeat(SQUARE_KK_COUNT));
    assert.ok(new TextEncoder().encode(longestStoredName(fitsAsGiven)).length <= MAX_STORED_NAME_BYTES);
    assert.equal(isNameTooLongToStore(fitsAsGiven), true);
    const swashS = csvNamed(SWASH_S.repeat(SWASH_S_COUNT));
    assert.ok(new TextEncoder().encode(longestStoredName(swashS)).length <= MAX_STORED_NAME_BYTES);
    assert.equal(isNameTooLongToStore(swashS), true);
  });

  it("refuse the import before looking at, reading or writing anything", async () => {
    const names = [csvNamed(THREE_BYTE_CHAR.repeat(MULTIBYTE_STEM_AT_LIMIT + 1)), csvNamed(`${MIXED_STEM_AT_LIMIT}c`)];
    await Promise.all(
      names.map(async (name) => {
        const { host, calls } = countingCalls(writableFiles());
        await assert.rejects(importData(host, "artifacts/data", name, BYTES, await draft()), (error: unknown) => {
          assert.ok(error instanceof RangeError);
          assert.match(error.message, /too long to keep beside its description/);
          return true;
        });
        assert.equal(host.store.size, 0);
        assert.deepEqual(calls, NO_CALLS, name);
      }),
    );
  });

  it("import a name at the limit with its description", async () => {
    const files = writableFiles();
    const { ref } = await importData(files, "artifacts/data", csvNamed("a".repeat(ASCII_STEM_AT_LIMIT)), BYTES, await draft());
    assert.ok(files.store.has(artifactKey(ref.path)) && files.store.has(`${artifactKey(ref.path)}${DESCRIPTION_SUFFIX_TEXT}`));
  });

  it("write a name at the limit and its description under the last name tried, when every other is taken", async () => {
    await Promise.all([csvNamed("a".repeat(ASCII_STEM_AT_LIMIT)), csvNamed(MIXED_STEM_AT_LIMIT)].map(importsUnderLastName));
  });
});
