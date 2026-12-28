// readVerified and the freshness rules: what is fresh, what turns stale or unverified, and one look per file.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FileOps } from "gui-chat-protocol";
import { inputVerdict, worstState } from "../../src/core/dataDescription/freshness.js";
import { readVerified } from "../../src/core/dataDescription/readVerified.js";
import { sha256Hex } from "../../src/core/contentVersion.js";
import { DataMovedError, VERIFY_MAX_BYTES } from "../../src/core/dataDescription/types.js";
import { addReport, csvDescription, REPORT_REF, SALES_CSV, SALES_ID, SALES_REF, salesHost, snapshotOf } from "./dataDescriptions.js";

const REPORT_CSV = "month,total\nJan,100\n";
const OTHER_ID = "3e9c5e1b-af4d-4088-823b-5d6e7f8091a2";

const oversizing = (files: FileOps, key: string): FileOps => ({
  ...files,
  stat: async (rel) => (rel === key ? { mtimeMs: 0, size: VERIFY_MAX_BYTES + 1 } : files.stat(rel)),
});

describe("readVerified on a dataset alone", () => {
  it("is fresh when the files match, and returns the bytes it checked and a token", async () => {
    const verified = await readVerified(await salesHost(), SALES_REF);
    assert.equal(verified.result.state, "fresh");
    assert.equal(new TextDecoder().decode(verified.bytes.get("artifacts/data/sales.csv")), SALES_CSV);
    assert.match(verified.token ?? "", /^[0-9a-f]{64}$/);
    assert.equal(verified.description?.id, SALES_ID);
  });

  it("is stale when the primary changed, and missing when it is gone", async () => {
    const files = await salesHost();
    files.store.set("data/sales.csv", SALES_CSV + "Mar,90\n");
    assert.deepEqual((await readVerified(files, SALES_REF)).result, {
      state: "stale",
      primaryMissing: false,
      changedLocal: ["artifacts/data/sales.csv"],
      unverifiedLocal: [],
      changedInputs: [],
      unverifiedInputs: [],
    });
    files.store.delete("data/sales.csv");
    const gone = (await readVerified(files, SALES_REF)).result;
    assert.equal(gone.state, "missing");
    assert.equal(gone.primaryMissing, true);
  });

  it("tells a missing member from a missing primary", async () => {
    const files = await salesHost({ "data/notes.txt": "n" });
    const description = await csvDescription(SALES_ID, SALES_CSV, { members: [{ name: "notes.txt", role: "notes", describes: await snapshotOf("n") }] });
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(description));
    assert.equal((await readVerified(files, SALES_REF)).result.state, "fresh");
    files.store.delete("data/notes.txt");
    const result = (await readVerified(files, SALES_REF)).result;
    assert.equal(result.state, "missing");
    assert.equal(result.primaryMissing, false);
    assert.deepEqual(result.changedLocal, ["artifacts/data/notes.txt"]);
  });

  it("counts an oversized file as unverified without reading it", async () => {
    const files = await salesHost();
    const reads: string[] = [];
    const watched: FileOps = { ...oversizing(files, "data/sales.csv"), readBytes: async (rel) => (reads.push(rel), files.readBytes(rel)) };
    const result = (await readVerified(watched, SALES_REF)).result;
    assert.equal(result.state, "unverified");
    assert.deepEqual(result.unverifiedLocal, ["artifacts/data/sales.csv"]);
    assert.equal(reads.includes("data/sales.csv"), false);
  });

  it("throws DataMoved when the description is gone, has another id, or is not a description", async () => {
    const files = await salesHost();
    await assert.rejects(readVerified(files, { ...SALES_REF, id: OTHER_ID }), DataMovedError);
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify({ schema: "something-else", id: SALES_ID }));
    await assert.rejects(readVerified(files, SALES_REF), DataMovedError);
    files.store.delete("data/sales.csv.gcmeta.json");
    await assert.rejects(readVerified(files, SALES_REF), DataMovedError);
  });

  it("reports an invalid description as invalid, never as absent", async () => {
    const files = await salesHost();
    const broken = { ...(await csvDescription(SALES_ID, SALES_CSV)), parts: [{ id: "p", kind: "table", extensions: {} }] };
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(broken));
    const verified = await readVerified(files, SALES_REF);
    assert.equal(verified.result.state, "invalid");
    assert.equal(verified.description, null);
    assert.match(verified.problem ?? "", /parts\[0\]\.id/);
  });
});

describe("readVerified on derived data, one level", () => {
  it("is fresh while the input is fresh and still has the recorded reading", async () => {
    const files = await salesHost();
    await addReport(files, REPORT_CSV);
    assert.equal((await readVerified(files, REPORT_REF)).result.state, "fresh");
  });

  it("is stale when an input's bytes or reading changed", async () => {
    const files = await salesHost();
    await addReport(files, REPORT_CSV);
    files.store.set("data/sales.csv", SALES_CSV + "Mar,90\n");
    const changed = (await readVerified(files, REPORT_REF)).result;
    assert.equal(changed.state, "stale");
    assert.deepEqual(changed.changedInputs, ["artifacts/data/sales.csv"]);
    files.store.set("data/sales.csv", SALES_CSV);
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(await csvDescription(SALES_ID, SALES_CSV, { interpretation: "reading-2" })));
    assert.deepEqual((await readVerified(files, REPORT_REF)).result.changedInputs, ["artifacts/data/sales.csv"]);
  });

  it("does not turn stale for a new title on the input", async () => {
    const files = await salesHost();
    await addReport(files, REPORT_CSV);
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(await csvDescription(SALES_ID, SALES_CSV, { title: "Sales 2026" })));
    assert.equal((await readVerified(files, REPORT_REF)).result.state, "fresh");
  });

  it("puts an input with a missing primary, description or member, or an oversized file, in unverifiedInputs", async () => {
    const cases: ((files: Awaited<ReturnType<typeof salesHost>>) => FileOps)[] = [
      (files) => (files.store.delete("data/sales.csv"), files),
      (files) => (files.store.delete("data/sales.csv.gcmeta.json"), files),
      (files) => oversizing(files, "data/sales.csv"),
    ];
    for (const breakInput of cases) {
      const files = await salesHost();
      await addReport(files, REPORT_CSV);
      const result = (await readVerified(breakInput(files), REPORT_REF)).result;
      assert.deepEqual([result.state, result.changedInputs, result.unverifiedInputs], ["unverified", [], ["artifacts/data/sales.csv"]]);
    }
  });

  it("keeps a missing input member in unverifiedInputs even when the input is also stale", async () => {
    const files = await salesHost({ "data/notes.txt": "n" });
    const withMember = await csvDescription(SALES_ID, SALES_CSV, { members: [{ name: "notes.txt", role: "notes", describes: await snapshotOf("n") }] });
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(withMember));
    await addReport(files, REPORT_CSV);
    files.store.delete("data/notes.txt");
    files.store.set("data/sales.csv", SALES_CSV + "Mar,90\n");
    const result = (await readVerified(files, REPORT_REF)).result;
    assert.deepEqual([result.changedInputs, result.unverifiedInputs], [[], ["artifacts/data/sales.csv"]]);
  });

  it("combines a changed own file with a changed input, the worst state winning", async () => {
    const files = await salesHost();
    await addReport(files, REPORT_CSV);
    files.store.set("data/report.csv", REPORT_CSV + "Feb,150\n");
    files.store.delete("data/sales.csv");
    const result = (await readVerified(files, REPORT_REF)).result;
    assert.deepEqual([result.state, result.changedLocal, result.unverifiedInputs], ["stale", ["artifacts/data/report.csv"], ["artifacts/data/sales.csv"]]);
  });
});

describe("one look per file within a call", () => {
  it("compares every recorded snapshot of a shared file against one observation", async () => {
    const files = await salesHost();
    const shared = "x,y\n1,2\n";
    const older = "x,y\n0,0\n";
    files.store.set("data/shared.bin", shared);
    const salesWith = await csvDescription(SALES_ID, SALES_CSV, { members: [{ name: "shared.bin", role: "coords", describes: await snapshotOf(older) }] });
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(salesWith));
    await addReport(files, REPORT_CSV, { members: [{ name: "shared.bin", role: "coords", describes: await snapshotOf(shared) }] });
    const reads: string[] = [];
    const flipping: FileOps = {
      ...files,
      readBytes: async (rel) => {
        reads.push(rel);
        const bytes = await files.readBytes(rel);
        if (rel === "data/shared.bin") files.store.set(rel, older);
        return bytes;
      },
    };
    const result = (await readVerified(flipping, REPORT_REF)).result;
    assert.equal(reads.filter((rel) => rel === "data/shared.bin").length, 1);
    assert.notEqual(result.state, "fresh");
    assert.deepEqual(result.changedInputs, ["artifacts/data/sales.csv"]);
  });
});

describe("the pure rules", () => {
  it("rank states worst first", () => {
    assert.equal(worstState(["fresh", "unverified", "stale"]), "stale");
    assert.equal(worstState(["unverified", "missing", "invalid"]), "invalid");
    assert.equal(worstState([]), "fresh");
  });

  it("classify an input by one rule", async () => {
    const description = await csvDescription(SALES_ID, SALES_CSV);
    const recorded = { ref: SALES_REF, describes: description.describes, interpretation: description.interpretation };
    assert.equal(inputVerdict([{ path: "p", verdict: "match" }], description, recorded), "fresh");
    assert.equal(inputVerdict([{ path: "p", verdict: "changed" }], description, recorded), "changed");
    assert.equal(
      inputVerdict(
        [
          { path: "p", verdict: "changed" },
          { path: "m", verdict: "missing" },
        ],
        description,
        recorded,
      ),
      "unverified",
    );
    assert.equal(inputVerdict([{ path: "p", verdict: "unverifiable" }], description, recorded), "unverified");
    assert.equal(inputVerdict([{ path: "p", verdict: "match" }], { ...description, interpretation: "other" }, recorded), "changed");
  });
});

const failingRead = (files: FileOps, key: string): FileOps => ({
  ...files,
  readBytes: async (rel) => (rel === key ? Promise.reject(new Error("EIO")) : files.readBytes(rel)),
});
const withMember = async (files: Awaited<ReturnType<typeof salesHost>>): Promise<void> => {
  files.store.set("data/notes.txt", "n");
  const description = await csvDescription(SALES_ID, SALES_CSV, { members: [{ name: "notes.txt", role: "notes", describes: await snapshotOf("n") }] });
  files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(description));
};

describe("review findings on readVerified", () => {
  it("returns as token the hash of the exact stored description bytes", async () => {
    const files = await salesHost();
    const spaced = JSON.stringify(await csvDescription(SALES_ID, SALES_CSV), null, 2);
    files.store.set("data/sales.csv.gcmeta.json", spaced);
    const verified = await readVerified(files, SALES_REF);
    assert.equal(verified.token, await sha256Hex(new TextEncoder().encode(spaced)));
  });

  it("refuses a malformed ref before touching any file", async () => {
    const files = await salesHost();
    const touched: string[] = [];
    const watched: FileOps = { ...files, exists: async (rel) => (touched.push(rel), files.exists(rel)) };
    await assert.rejects(readVerified(watched, { id: SALES_ID, path: "artifacts/data/../sales.csv" }), TypeError);
    assert.deepEqual(touched, []);
  });

  it("calls a description invalid, not moved, when it cannot be read, is not JSON, has no valid id, or another version", async () => {
    const cases: [string, (files: Awaited<ReturnType<typeof salesHost>>) => FileOps][] = [
      ["could not be read", (files) => failingRead(files, "data/sales.csv.gcmeta.json")],
      ["not UTF-8 JSON", (files) => (files.store.set("data/sales.csv.gcmeta.json", "{"), files)],
      [
        "random UUID",
        (files) => (files.store.set("data/sales.csv.gcmeta.json", JSON.stringify({ schema: "gui-chat-protocol/data-description@1", id: null })), files),
      ],
      [
        "unsupported schema",
        (files) => (files.store.set("data/sales.csv.gcmeta.json", JSON.stringify({ schema: "gui-chat-protocol/data-description@2", id: SALES_ID })), files),
      ],
    ];
    for (const [problem, breakIt] of cases) {
      const verified = await readVerified(breakIt(await salesHost()), SALES_REF);
      assert.equal(verified.result.state, "invalid", problem);
      assert.match(verified.problem ?? "", new RegExp(problem));
    }
  });

  it("still reports a missing primary under an invalid description", async () => {
    const files = await salesHost();
    files.store.set(
      "data/sales.csv.gcmeta.json",
      JSON.stringify({ ...(await csvDescription(SALES_ID, SALES_CSV)), parts: [{ id: "p", kind: "t", extensions: {} }] }),
    );
    files.store.delete("data/sales.csv");
    const result = (await readVerified(files, SALES_REF)).result;
    assert.deepEqual([result.state, result.primaryMissing, result.changedLocal], ["invalid", true, ["artifacts/data/sales.csv"]]);
  });

  it("accepts a large valid description: no limit of its own beyond the verification size", async () => {
    const files = await salesHost();
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(await csvDescription(SALES_ID, SALES_CSV, { title: "t".repeat(1024 * 1024) })));
    assert.equal((await readVerified(files, SALES_REF)).result.state, "fresh");
  });

  it("counts a file that fails to read as unverified, never as missing", async () => {
    const files = await salesHost();
    const result = (await readVerified(failingRead(files, "data/sales.csv"), SALES_REF)).result;
    assert.deepEqual(
      [result.state, result.primaryMissing, result.changedLocal, result.unverifiedLocal],
      ["unverified", false, [], ["artifacts/data/sales.csv"]],
    );
  });

  it("counts a file that grew past the limit between stat and read as unverified", async () => {
    const files = await salesHost();
    const grown = new Uint8Array(VERIFY_MAX_BYTES + 1);
    const growing: FileOps = { ...files, readBytes: async (rel) => (rel === "data/sales.csv" ? grown : files.readBytes(rel)) };
    assert.deepEqual((await readVerified(growing, SALES_REF)).result.unverifiedLocal, ["artifacts/data/sales.csv"]);
  });

  it("reports an oversized member next to a matching primary, without reading it", async () => {
    const files = await salesHost();
    await withMember(files);
    const reads: string[] = [];
    const watched: FileOps = { ...oversizing(files, "data/notes.txt"), readBytes: async (rel) => (reads.push(rel), files.readBytes(rel)) };
    const result = (await readVerified(watched, SALES_REF)).result;
    assert.deepEqual([result.state, result.primaryMissing, result.unverifiedLocal], ["unverified", false, ["artifacts/data/notes.txt"]]);
    assert.equal(reads.includes("data/notes.txt"), false);
  });

  it("lets missing outrank stale and lists every local outcome", async () => {
    const files = await salesHost();
    await withMember(files);
    files.store.set("data/sales.csv", "changed");
    files.store.delete("data/notes.txt");
    const result = (await readVerified(files, SALES_REF)).result;
    assert.deepEqual([result.state, result.primaryMissing, result.changedLocal], ["missing", false, ["artifacts/data/sales.csv", "artifacts/data/notes.txt"]]);
  });

  it("is stale when the input's current snapshot differs from the recorded one, even with the same interpretation", async () => {
    const files = await salesHost();
    await addReport(files, REPORT_CSV);
    const replaced = SALES_CSV + "Mar,90\n";
    files.store.set("data/sales.csv", replaced);
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(await csvDescription(SALES_ID, replaced)));
    assert.deepEqual((await readVerified(files, REPORT_REF)).result.changedInputs, ["artifacts/data/sales.csv"]);
  });

  it("puts an input with an invalid description or another id in unverifiedInputs only", async () => {
    const cases = [async () => "{", async () => JSON.stringify(await csvDescription(OTHER_ID, SALES_CSV))];
    for (const storedDescription of cases) {
      const files = await salesHost();
      await addReport(files, REPORT_CSV);
      files.store.set("data/sales.csv.gcmeta.json", await storedDescription());
      const result = (await readVerified(files, REPORT_REF)).result;
      assert.deepEqual([result.changedInputs, result.unverifiedInputs], [[], ["artifacts/data/sales.csv"]]);
    }
  });

  it("reads a description two inputs share once, so two records of it cannot both pass", async () => {
    const files = await salesHost();
    const sales = await csvDescription(SALES_ID, SALES_CSV);
    const second = await csvDescription(SALES_ID, SALES_CSV, { interpretation: "reading-2" });
    const inputs = [sales, second].map((d) => ({ ref: SALES_REF, describes: d.describes, interpretation: d.interpretation }));
    files.store.set("data/report.csv", REPORT_CSV);
    files.store.set("data/report.csv.gcmeta.json", JSON.stringify(await csvDescription(REPORT_REF.id, REPORT_CSV, { inputs })));
    const reads: string[] = [];
    const alternating: FileOps = {
      ...files,
      readBytes: async (rel) => {
        reads.push(rel);
        const bytes = await files.readBytes(rel);
        if (rel === "data/sales.csv.gcmeta.json") files.store.set(rel, JSON.stringify(second));
        return bytes;
      },
    };
    const result = (await readVerified(alternating, REPORT_REF)).result;
    assert.equal(reads.filter((rel) => rel === "data/sales.csv.gcmeta.json").length, 1);
    assert.equal(result.state, "stale");
  });

  it("checks inputs one level only: an input's own missing input is not looked at", async () => {
    const files = await salesHost();
    const upstream = { ref: { id: OTHER_ID, path: "artifacts/data/upstream.csv" }, describes: await snapshotOf("u"), interpretation: "r" };
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(await csvDescription(SALES_ID, SALES_CSV, { inputs: [upstream] })));
    await addReport(files, REPORT_CSV);
    const touched: string[] = [];
    const watched: FileOps = { ...files, exists: async (rel) => (touched.push(rel), files.exists(rel)) };
    assert.equal((await readVerified(watched, REPORT_REF)).result.state, "fresh");
    assert.equal(
      touched.some((rel) => rel.startsWith("data/upstream")),
      false,
    );
  });
});

describe("review round 2 on readVerified", () => {
  it("uses its own copy of the ref: changing the caller's object mid-call changes nothing", async () => {
    const files = await salesHost({ "data/b.csv": SALES_CSV });
    const ref = { ...SALES_REF };
    const pending = readVerified(files, ref);
    ref.path = "artifacts/data/b.csv";
    const verified = await pending;
    assert.equal(verified.ref.path, SALES_REF.path);
    assert.deepEqual([...verified.bytes.keys()], ["artifacts/data/sales.csv"]);
  });

  it("returns the bytes it hashed even if the host reuses its buffer", async () => {
    const files = await salesHost();
    const shared = new TextEncoder().encode(SALES_CSV);
    const reusing: FileOps = { ...files, readBytes: async (rel) => (rel === "data/sales.csv" ? shared : files.readBytes(rel)) };
    const pending = readVerified(reusing, SALES_REF);
    await Promise.resolve();
    const verified = await pending;
    shared.fill("A".charCodeAt(0));
    assert.equal(verified.result.state, "fresh");
    assert.equal(new TextDecoder().decode(verified.bytes.get("artifacts/data/sales.csv")), SALES_CSV);
  });

  it("reports a description too large to verify as unverified, naming it", async () => {
    const files = await salesHost();
    const verified = await readVerified(oversizing(files, "data/sales.csv.gcmeta.json"), SALES_REF);
    assert.deepEqual(
      [verified.result.state, verified.result.unverifiedLocal, verified.token, verified.description],
      ["unverified", ["artifacts/data/sales.csv.gcmeta.json"], null, null],
    );
  });

  it("reports an oversized primary under an invalid description", async () => {
    const files = await salesHost();
    files.store.set("data/sales.csv.gcmeta.json", "{");
    const result = (await readVerified(oversizing(files, "data/sales.csv"), SALES_REF)).result;
    assert.deepEqual([result.state, result.primaryMissing, result.unverifiedLocal], ["invalid", false, ["artifacts/data/sales.csv"]]);
  });

  it("keeps the exact hash for readable broken JSON and none for an unreadable description", async () => {
    const files = await salesHost();
    files.store.set("data/sales.csv.gcmeta.json", "{");
    assert.equal((await readVerified(files, SALES_REF)).token, await sha256Hex(new TextEncoder().encode("{")));
    assert.equal((await readVerified(failingRead(files, "data/sales.csv.gcmeta.json"), SALES_REF)).token, null);
  });

  it("verifies a file exactly VERIFY_MAX_BYTES long", async () => {
    const files = await salesHost();
    const exact: FileOps = { ...files, stat: async (rel) => (rel === "data/sales.csv" ? { mtimeMs: 0, size: VERIFY_MAX_BYTES } : files.stat(rel)) };
    assert.equal((await readVerified(exact, SALES_REF)).result.state, "fresh");
  });

  it("returns a matching member's bytes beside the primary's", async () => {
    const files = await salesHost();
    await withMember(files);
    const verified = await readVerified(files, SALES_REF);
    assert.equal(new TextDecoder().decode(verified.bytes.get("artifacts/data/notes.txt")), "n");
  });

  it("puts an input with a changed primary and an oversized member in unverifiedInputs, without reading the member", async () => {
    const files = await salesHost();
    await withMember(files);
    await addReport(files, REPORT_CSV);
    files.store.set("data/sales.csv", SALES_CSV + "Mar,90\n");
    const reads: string[] = [];
    const watched: FileOps = { ...oversizing(files, "data/notes.txt"), readBytes: async (rel) => (reads.push(rel), files.readBytes(rel)) };
    const result = (await readVerified(watched, REPORT_REF)).result;
    assert.deepEqual([result.changedInputs, result.unverifiedInputs], [[], ["artifacts/data/sales.csv"]]);
    assert.equal(reads.includes("data/notes.txt"), false);
  });

  it("is stale when only the recorded byte count of an input differs", async () => {
    const files = await salesHost();
    const sales = await csvDescription(SALES_ID, SALES_CSV);
    const inputs = [{ ref: SALES_REF, describes: { ...sales.describes, bytes: sales.describes.bytes + 1 }, interpretation: sales.interpretation }];
    files.store.set("data/report.csv", REPORT_CSV);
    files.store.set("data/report.csv.gcmeta.json", JSON.stringify(await csvDescription(REPORT_REF.id, REPORT_CSV, { inputs })));
    assert.deepEqual((await readVerified(files, REPORT_REF)).result.changedInputs, ["artifacts/data/sales.csv"]);
  });
});

describe("review round 3 on readVerified", () => {
  it("lets a missing primary outrank an oversized description", async () => {
    const files = await salesHost();
    files.store.delete("data/sales.csv");
    const result = (await readVerified(oversizing(files, "data/sales.csv.gcmeta.json"), SALES_REF)).result;
    assert.deepEqual(
      [result.state, result.primaryMissing, result.changedLocal, result.unverifiedLocal],
      ["missing", true, ["artifacts/data/sales.csv"], ["artifacts/data/sales.csv.gcmeta.json"]],
    );
  });

  it("verifies returned bytes exactly VERIFY_MAX_BYTES long", async () => {
    const files = await salesHost();
    const big = new Uint8Array(VERIFY_MAX_BYTES);
    const description = { ...(await csvDescription(SALES_ID, SALES_CSV)), describes: { sha256: await sha256Hex(big), bytes: big.length } };
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(description));
    const exact: FileOps = {
      ...files,
      stat: async (rel) => (rel === "data/sales.csv" ? { mtimeMs: 0, size: big.length } : files.stat(rel)),
      readBytes: async (rel) => (rel === "data/sales.csv" ? big : files.readBytes(rel)),
    };
    assert.equal((await readVerified(exact, SALES_REF)).result.state, "fresh");
  });

  it("lists every local outcome: changed primary, missing member, oversized member", async () => {
    const files = await salesHost({ "data/notes.txt": "n", "data/big.bin": "b" });
    const members = [
      { name: "notes.txt", role: "notes", describes: await snapshotOf("n") },
      { name: "big.bin", role: "data", describes: await snapshotOf("b") },
    ];
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(await csvDescription(SALES_ID, SALES_CSV, { members })));
    files.store.set("data/sales.csv", "changed");
    files.store.delete("data/notes.txt");
    const result = (await readVerified(oversizing(files, "data/big.bin"), SALES_REF)).result;
    assert.deepEqual(
      [result.state, result.primaryMissing, result.changedLocal, result.unverifiedLocal],
      ["missing", false, ["artifacts/data/sales.csv", "artifacts/data/notes.txt"], ["artifacts/data/big.bin"]],
    );
  });

  it("counts a primary whose exists() or stat() fails as unverified, not missing", async () => {
    const files = await salesHost();
    const failing: FileOps[] = [
      { ...files, exists: async (rel) => (rel === "data/sales.csv" ? Promise.reject(new Error("EACCES")) : files.exists(rel)) },
      { ...files, stat: async (rel) => (rel === "data/sales.csv" ? Promise.reject(new Error("EACCES")) : files.stat(rel)) },
    ];
    const results = await Promise.all(failing.map(async (host) => (await readVerified(host, SALES_REF)).result));
    results.forEach((result) =>
      assert.deepEqual([result.state, result.primaryMissing, result.unverifiedLocal], ["unverified", false, ["artifacts/data/sales.csv"]]),
    );
  });

  it("carries the requested id in DataMovedError", async () => {
    const files = await salesHost();
    files.store.delete("data/sales.csv.gcmeta.json");
    await assert.rejects(
      readVerified(files, SALES_REF),
      (error: unknown) => error instanceof DataMovedError && error.id === SALES_ID && error.path === SALES_REF.path,
    );
  });

  it("observes a shared unavailable key once", async () => {
    const files = await salesHost({ "data/shared.bin": "s" });
    const shared = [{ name: "shared.bin", role: "r", describes: await snapshotOf("s") }];
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(await csvDescription(SALES_ID, SALES_CSV, { members: shared })));
    await addReport(files, REPORT_CSV, { members: shared });
    files.store.delete("data/shared.bin");
    const looks: string[] = [];
    const watched: FileOps = { ...files, exists: async (rel) => (looks.push(rel), files.exists(rel)) };
    await readVerified(watched, REPORT_REF);
    assert.equal(looks.filter((rel) => rel === "data/shared.bin").length, 1);
  });
});

describe("review round 4 on readVerified", () => {
  it("reports two inputs separately: one changed, one with a missing primary", async () => {
    const files = await salesHost({ "data/other.csv": "x\n" });
    files.store.set("data/other.csv.gcmeta.json", JSON.stringify(await csvDescription(OTHER_ID, "x\n")));
    const sales = await csvDescription(SALES_ID, SALES_CSV);
    const other = await csvDescription(OTHER_ID, "x\n");
    const otherRef = { id: OTHER_ID, path: "artifacts/data/other.csv" };
    const inputs = [
      { ref: SALES_REF, describes: sales.describes, interpretation: sales.interpretation },
      { ref: otherRef, describes: other.describes, interpretation: other.interpretation },
    ];
    files.store.set("data/report.csv", REPORT_CSV);
    files.store.set("data/report.csv.gcmeta.json", JSON.stringify(await csvDescription(REPORT_REF.id, REPORT_CSV, { inputs })));
    files.store.set("data/sales.csv", SALES_CSV + "Mar,90\n");
    files.store.delete("data/other.csv");
    const result = (await readVerified(files, REPORT_REF)).result;
    assert.deepEqual([result.state, result.changedInputs, result.unverifiedInputs], ["stale", ["artifacts/data/sales.csv"], ["artifacts/data/other.csv"]]);
  });

  it("never reads an oversized description, its own or an input's", async () => {
    const files = await salesHost();
    await addReport(files, REPORT_CSV);
    const reads: string[] = [];
    const watch = (host: FileOps): FileOps => ({ ...host, readBytes: async (rel) => (reads.push(rel), host.readBytes(rel)) });
    await readVerified(watch(oversizing(files, "data/sales.csv.gcmeta.json")), SALES_REF);
    const result = (await readVerified(watch(oversizing(files, "data/sales.csv.gcmeta.json")), REPORT_REF)).result;
    assert.equal(reads.includes("data/sales.csv.gcmeta.json"), false);
    assert.deepEqual(result.unverifiedInputs, ["artifacts/data/sales.csv"]);
  });

  it("ranks missing above stale", () => {
    assert.equal(worstState(["stale", "missing"]), "missing");
    assert.equal(worstState(["missing", "stale"]), "missing");
  });

  it("reports a changed member alone", async () => {
    const files = await salesHost();
    await withMember(files);
    files.store.set("data/notes.txt", "x");
    const result = (await readVerified(files, SALES_REF)).result;
    assert.deepEqual([result.state, result.primaryMissing, result.changedLocal], ["stale", false, ["artifacts/data/notes.txt"]]);
  });
});

describe("review round 5 on readVerified", () => {
  it("is stale, not missing, for a changed primary and an oversized member", async () => {
    const files = await salesHost();
    await withMember(files);
    files.store.set("data/sales.csv", "changed");
    const result = (await readVerified(oversizing(files, "data/notes.txt"), SALES_REF)).result;
    assert.deepEqual([result.state, result.changedLocal, result.unverifiedLocal], ["stale", ["artifacts/data/sales.csv"], ["artifacts/data/notes.txt"]]);
  });

  it("resolves a stored uppercase id through a lowercase ref", async () => {
    const files = await salesHost();
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(await csvDescription(SALES_ID.toUpperCase(), SALES_CSV)));
    assert.equal((await readVerified(files, { ...SALES_REF, id: SALES_ID.toLowerCase() })).result.state, "fresh");
  });

  it("is invalid, with the exact token, for malformed UTF-8 inside otherwise valid JSON", async () => {
    const files = await salesHost();
    const text = JSON.stringify(await csvDescription(SALES_ID, SALES_CSV, { title: "XX" }));
    const bytes = new TextEncoder().encode(text);
    const at = text.indexOf("XX");
    bytes[at] = 0xff;
    const broken: FileOps = { ...files, readBytes: async (rel) => (rel === "data/sales.csv.gcmeta.json" ? bytes : files.readBytes(rel)) };
    const verified = await readVerified(
      { ...broken, stat: async (rel) => (rel === "data/sales.csv.gcmeta.json" ? { mtimeMs: 0, size: bytes.length } : files.stat(rel)) },
      SALES_REF,
    );
    assert.deepEqual([verified.result.state, verified.token], ["invalid", await sha256Hex(bytes)]);
  });

  it("refuses a member that names the primary file itself", async () => {
    const files = await salesHost();
    const members = [{ name: "sales.csv", role: "other", describes: await snapshotOf(SALES_CSV) }];
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(await csvDescription(SALES_ID, SALES_CSV, { members })));
    const verified = await readVerified(files, SALES_REF);
    assert.deepEqual([verified.result.state, verified.problem], ["invalid", "a member names the primary file itself"]);
  });
});

describe("review gaps left by round 6", () => {
  it("is stale when an input changes at the same length and its description follows", async () => {
    const files = await salesHost();
    await addReport(files, REPORT_CSV);
    const changed = SALES_CSV.replace("Jan,100", "Jan,900");
    files.store.set("data/sales.csv", changed);
    files.store.set("data/sales.csv.gcmeta.json", JSON.stringify(await csvDescription(SALES_ID, changed)));
    const result = (await readVerified(files, REPORT_REF)).result;
    assert.deepEqual([result.state, result.changedInputs, result.unverifiedInputs], ["stale", ["artifacts/data/sales.csv"], []]);
  });

  it("is not fresh when only a direct input's member is missing", async () => {
    const files = await salesHost();
    await withMember(files);
    await addReport(files, REPORT_CSV);
    files.store.delete("data/notes.txt");
    const result = (await readVerified(files, REPORT_REF)).result;
    assert.deepEqual([result.state, result.changedInputs, result.unverifiedInputs], ["unverified", [], ["artifacts/data/sales.csv"]]);
  });
});
