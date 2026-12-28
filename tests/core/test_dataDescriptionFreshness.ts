// readVerified and the freshness rules: what is fresh, what turns stale or unverified, and one look per file.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FileOps } from "gui-chat-protocol";
import { inputVerdict, worstState } from "../../src/core/dataDescription/freshness.js";
import { readVerified } from "../../src/core/dataDescription/readVerified.js";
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
    assert.match(verified.token, /^[0-9a-f]{64}$/);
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
    assert.equal(inputVerdict([{ path: "p", verdict: "oversized" }], description, recorded), "unverified");
    assert.equal(inputVerdict([{ path: "p", verdict: "match" }], { ...description, interpretation: "other" }, recorded), "changed");
  });
});
