import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DescriptionsReadOnlyError } from "../../src/core/dataDescription/errors.js";
import { dataRequest } from "../../src/core/dataTool.js";
import { pluginCore } from "../../src/core/plugin.ts";
import { writableFiles } from "./dataDescriptions.js";
import { hostContext, listingFolders, memoryFiles } from "./memoryFiles.js";

const UPLOAD = "uploads/sales.csv";
const SALES = "month,revenue\nJan,100\nFeb,200\n";
const REF_LINE = /dataset "([^"]+)" at "([^"]+)"/;

const call = (files: Parameters<typeof hostContext>[0], data: unknown, extra: Record<string, unknown> = {}) =>
  pluginCore.execute(hostContext(files), { title: "Data", data, ...extra });

/** The dataset ref a reply names. */
function refIn(message: string | undefined): { id: string; path: string } {
  const [, id, path] = REF_LINE.exec(message ?? "") ?? [];
  assert.ok(id !== undefined && path !== undefined, message);
  return { id, path };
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
    assert.match(imported.message ?? "", /revenue/);
    const shown = await call(files, { show: ref });
    assert.deepEqual(refIn(shown.message), ref);
    assert.match(shown.message ?? "", /fresh/);
    const listed = await call(files, { list: "artifacts/data" });
    assert.match(listed.message ?? "", new RegExp(ref.id));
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
    await assert.rejects(call(files, { import: `artifacts/${UPLOAD}` }), DescriptionsReadOnlyError);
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
      [{ show: { id, path: "artifacts/data/a.csv", part: 2 } }, /data\.show\.part must be a string/],
    ];
    cases.forEach(([raw, message]) => assert.throws(() => dataRequest(raw), message, JSON.stringify(raw)));
  });
});
