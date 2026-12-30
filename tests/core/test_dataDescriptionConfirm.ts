// `confirm` (Revision 25, §5): the user's answers about the existing reading, on a fresh dataset and the
// description the question was asked with. Trial invariants 1 (no lost decisions), 2 (never wrongly fresh),
// 3 (confirmed means confirmed about these cells; corrections keep provenance) and 4 (unknown meaning blocks).

import type { DataRef, FileOps } from "gui-chat-protocol";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { confirm } from "../../src/core/dataDescription/confirm.js";
import { applyConfirm, changeProblem, type ConfirmChange, type FieldAnswer, type PartAnswer } from "../../src/core/dataDescription/confirmEdit.js";
import { DataChangedError, DescriptionConflictError, DescriptionsReadOnlyError, InvalidDescriptionError } from "../../src/core/dataDescription/errors.js";
import { isRandomUuid } from "../../src/core/dataDescription/guards.js";
import { readsUncheckedCells } from "../../src/core/dataDescription/table1.js";
import { importData } from "../../src/core/dataDescription/importData.js";
import { readVerified } from "../../src/core/dataDescription/readVerified.js";
import { VERIFY_MAX_BYTES, type DataDescription } from "../../src/core/dataDescription/types.js";
import {
  PART_ID,
  SALES_CSV,
  draft,
  imported,
  importedWithOverflow,
  refusedAsNonFinite,
  refusesUnchanged,
  snapshotOf,
  stored,
  writableFiles,
} from "./dataDescriptions.js";

const KEY = "data/sales.csv.gcmeta.json";
const REPORT_CSV = "total\n250\n";

const answer = (part: ConfirmChange["parts"][number]): ConfirmChange => ({ parts: [part] });
const confirmUnit: ConfirmChange = answer({ part: PART_ID, fields: [{ column: "B", confirm: ["unit"] }] });
const correctUnit: ConfirmChange = answer({ part: PART_ID, fields: [{ column: "B", set: { unit: "USD" } }] });

type Field = Record<string, unknown>;

function tableOf(description: DataDescription): Record<string, unknown> & { fields: Field[] } {
  const table = description.parts?.[0]?.extensions["table@1"];
  assert.ok(typeof table === "object" && table !== null && !Array.isArray(table) && "fields" in table && Array.isArray(table.fields));
  return { ...table, fields: table.fields };
}

/** The stored sales description with a second copy of its part; returns it and the token to answer it with. */
async function withTwoParts(files: ReturnType<typeof writableFiles>, ref: DataRef): Promise<{ description: DataDescription; token: string }> {
  const description = await stored(files, ref);
  const first = description.parts?.[0];
  assert.ok(first !== undefined);
  files.store.set(KEY, JSON.stringify({ ...description, parts: [first, { ...structuredClone(first), id: SECOND_PART_ID }] }));
  return { description, token: (await readVerified(files, ref)).token ?? "" };
}

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** A rejection check: `DataChangedError` with the given state, and whatever else `check` asserts. */
const refusedAs =
  (state: string, check: (error: DataChangedError) => void = () => undefined) =>
  (error: unknown): boolean => {
    assert.ok(error instanceof DataChangedError);
    assert.equal(error.result.state, state);
    check(error);
    return true;
  };

/** Sales, and a report derived from its current reading. */
async function salesAndReport(): Promise<{ files: ReturnType<typeof writableFiles>; token: string; ref: DataRef; report: DataRef }> {
  const { files, token, ref } = await imported();
  const sales = await stored(files, ref);
  const inputs = [{ ref, describes: sales.describes, interpretation: sales.interpretation }];
  const report = await importData(files, "artifacts/data", "report.csv", new TextEncoder().encode(REPORT_CSV), await draft({ inputs }));
  return { files, token, ref, report: report.ref };
}

describe("confirm: answers about the reading, on fresh data and the description they were asked about", () => {
  it("confirming as it is records the answer and keeps the interpretation, so a derived report stays fresh", async () => {
    const { files, token, ref, report } = await salesAndReport();
    const before = await stored(files, ref);
    const change = answer({ part: PART_ID, settings: ["headerRows", "exclude"], fields: [{ column: "B", confirm: ["unit", "role"] }] });
    const result = await confirm(files, ref, token, change);
    const after = await stored(files, ref);
    assert.equal(result.readingChanged, false);
    assert.equal(after.interpretation, before.interpretation);
    assert.deepEqual(tableOf(after)["confirmed"], ["headerRows", "exclude"]);
    assert.deepEqual(tableOf(after).fields[1], { column: "B", role: "value", unit: "JPY", confirmed: ["unit", "role"] });
    assert.deepEqual(tableOf(after).fields[0], { column: "A", role: "label" });
    assert.equal((await readVerified(files, report)).result.state, "fresh");
    assert.equal(result.token, (await readVerified(files, ref)).token);
  });

  const corrections: [string, ConfirmChange, Field[]][] = [
    [
      "a unit",
      correctUnit,
      [
        { column: "A", role: "label" },
        { column: "B", role: "value", unit: "USD", confirmed: ["unit"] },
      ],
    ],
    [
      "a role",
      answer({ part: PART_ID, fields: [{ column: "B", set: { role: "ignored" } }] }),
      [
        { column: "A", role: "label" },
        { column: "B", role: "ignored", unit: "JPY", confirmed: ["role"] },
      ],
    ],
    [
      "a type",
      answer({ part: PART_ID, fields: [{ column: "B", set: { type: "text" } }] }),
      [
        { column: "A", role: "label" },
        { column: "B", role: "value", unit: "JPY", type: "text", confirmed: ["type"] },
      ],
    ],
  ];

  corrections.forEach(([name, change, fields]) => {
    it(`a correction of ${name} gives a new interpretation and records it as confirmed, so a derived report goes stale`, async () => {
      const { files, token, ref, report } = await salesAndReport();
      const before = await stored(files, ref);
      const result = await confirm(files, ref, token, change);
      const after = await stored(files, ref);
      assert.equal(result.readingChanged, true);
      assert.notEqual(after.interpretation, before.interpretation);
      assert.ok(isRandomUuid(after.interpretation));
      assert.deepEqual(tableOf(after).fields, fields);
      const derived = (await readVerified(files, report)).result;
      assert.equal(derived.state, "stale");
      assert.deepEqual(derived.changedInputs, [ref.path]);
    });
  });

  it("setting a value equal to the stored one is a confirmation, not a correction", async () => {
    const { files, token, ref, report } = await salesAndReport();
    const before = await stored(files, ref);
    const result = await confirm(files, ref, token, answer({ part: PART_ID, fields: [{ column: "b", set: { role: "value", unit: "JPY" } }] }));
    assert.equal(result.readingChanged, false);
    assert.equal((await stored(files, ref)).interpretation, before.interpretation);
    assert.deepEqual(tableOf(await stored(files, ref)).fields[1]?.["confirmed"], ["role", "unit"]);
    assert.equal((await readVerified(files, report)).result.state, "fresh");
  });

  it("null removes a type or unit and records that the user confirmed its absence", async () => {
    const { files, token, ref } = await imported();
    const result = await confirm(files, ref, token, answer({ part: PART_ID, fields: [{ column: "B", set: { unit: null, type: null } }] }));
    assert.equal(result.readingChanged, true);
    assert.deepEqual(tableOf(await stored(files, ref)).fields[1], { column: "B", role: "value", confirmed: ["unit", "type"] });
  });

  it("a correction on a fresh derived dataset keeps its inputs, so it still goes stale when its source changes", async () => {
    const { files, ref, report } = await salesAndReport();
    const before = await stored(files, report);
    const { token } = await readVerified(files, report);
    await confirm(files, report, token ?? "", correctUnit);
    assert.deepEqual((await stored(files, report)).inputs, before.inputs);
    await confirm(files, ref, (await readVerified(files, ref)).token ?? "", correctUnit);
    assert.equal((await readVerified(files, report)).result.state, "stale");
  });

  it("answers to several parts, given in another order, are all recorded where they belong", async () => {
    const { files, ref, report } = await salesAndReport();
    const { description, token } = await withTwoParts(files, ref);
    const change: ConfirmChange = {
      parts: [
        { part: SECOND_PART_ID, fields: [{ column: "B", set: { unit: "USD" } }] },
        { part: PART_ID, settings: ["headerRows"] },
      ],
    };
    const result = await confirm(files, ref, token, change);
    const after = await stored(files, ref);
    assert.equal(result.readingChanged, true);
    assert.notEqual(after.interpretation, description.interpretation);
    const tables = (after.parts ?? []).map((part) => tableOf({ ...after, parts: [part] }));
    assert.deepEqual([tables[0]?.["confirmed"], tables[0]?.fields[1]?.["unit"]], [["headerRows"], "JPY"]);
    assert.deepEqual(tables[1]?.fields[1], { column: "B", role: "value", unit: "USD", confirmed: ["unit"] });
    assert.equal((await readVerified(files, report)).result.state, "stale");
  });

  it("each correction draws its own interpretation, so a report made from the first goes stale on the second", async () => {
    const { files, token, ref } = await imported();
    const first = await confirm(files, ref, token, correctUnit);
    const sales = await stored(files, ref);
    const inputs = [{ ref, describes: sales.describes, interpretation: sales.interpretation }];
    const report = await importData(files, "artifacts/data", "report.csv", new TextEncoder().encode(REPORT_CSV), await draft({ inputs }));
    await confirm(files, ref, first.token, answer({ part: PART_ID, fields: [{ column: "B", set: { unit: "EUR" } }] }));
    assert.notEqual((await stored(files, ref)).interpretation, sales.interpretation);
    assert.equal((await readVerified(files, report.ref)).result.state, "stale");
  });

  it("a part requiring an unknown extension refuses the whole answer, wherever it comes among the parts", async () => {
    const { files, ref } = await imported();
    const { description } = await withTwoParts(files, ref);
    const parts = (await stored(files, ref)).parts ?? [];
    files.store.set(KEY, JSON.stringify({ ...description, parts: [parts[0], { ...parts[1], requires: ["table@1", "@a/x:p@1"] }] }));
    const { token } = await readVerified(files, ref);
    const change: ConfirmChange = {
      parts: [
        { part: PART_ID, settings: ["headerRows"] },
        { part: SECOND_PART_ID, fields: [{ column: "B", set: { unit: "USD" } }] },
      ],
    };
    await refusesUnchanged(files, () => confirm(files, ref, token ?? "", change), /requires @a\/x:p@1/);
  });

  it("a member too large to verify is refused as unverified, though the description reads", async () => {
    const { files, ref } = await imported();
    const description = await stored(files, ref);
    const members = [{ name: "big.bin", role: "attachment", describes: description.describes }];
    files.store.set("data/big.bin", SALES_CSV);
    files.store.set(KEY, JSON.stringify({ ...description, members }));
    const host: FileOps = { ...files, stat: async (rel) => (rel === "data/big.bin" ? { mtimeMs: 0, size: VERIFY_MAX_BYTES + 1 } : files.stat(rel)) };
    const { token, result } = await readVerified(host, ref);
    assert.deepEqual([result.state, result.unverifiedLocal], ["unverified", ["artifacts/data/big.bin"]]);
    const before = new Map(files.store);
    await assert.rejects(confirm(host, ref, token ?? "", correctUnit), DataChangedError);
    assert.deepEqual(files.store, before);
  });

  it("sets, keeps or removes the missing-value texts, and records them as confirmed", async () => {
    const base = (await draft()).parts?.[0];
    assert.ok(base !== undefined);
    const reading = base.extensions["table@1"];
    assert.ok(typeof reading === "object" && reading !== null);
    const part = { ...base, extensions: { "table@1": { ...reading, missingValues: ["NA"] } } };
    const { files, token, ref } = await imported({ parts: [part] });
    const set = await confirm(files, ref, token, answer({ part: PART_ID, set: { missingValues: ["NA", "N/A"] } }));
    assert.equal(set.readingChanged, true);
    assert.deepEqual(tableOf(await stored(files, ref))["missingValues"], ["NA", "N/A"]);
    const same = await confirm(files, ref, set.token, answer({ part: PART_ID, set: { missingValues: ["NA", "N/A"] } }));
    assert.equal(same.readingChanged, false);
    const removed = await confirm(files, ref, same.token, answer({ part: PART_ID, set: { missingValues: null } }));
    assert.equal(removed.readingChanged, true);
    const table = tableOf(await stored(files, ref));
    assert.equal("missingValues" in table, false);
    assert.deepEqual(table["confirmed"], ["missingValues"]);
  });

  it("adds to what was confirmed before, once each", async () => {
    const { files, token, ref } = await imported();
    const first = await confirm(files, ref, token, answer({ part: PART_ID, settings: ["range"], fields: [{ column: "B", confirm: ["unit"] }] }));
    const second = await confirm(files, ref, first.token, answer({ part: PART_ID, settings: ["csv"], fields: [{ column: "B", confirm: ["role"] }] }));
    await confirm(files, ref, second.token, answer({ part: PART_ID, settings: ["range"], fields: [{ column: "B", confirm: ["unit"] }] }));
    const table = tableOf(await stored(files, ref));
    assert.deepEqual(table["confirmed"], ["range", "csv"]);
    assert.deepEqual(table.fields[1]?.["confirmed"], ["unit", "role"]);
  });

  it("keeps every property it does not answer, unknown ones and stored nulls included", async () => {
    const { files, ref } = await imported();
    const description = await stored(files, ref);
    const table = { ...tableOf(description), future: { a: 1 }, fields: tableOf(description).fields.map((field) => ({ ...field, future: null, note: "x" })) };
    const part = { ...description.parts?.[0], id: PART_ID, kind: "table", future: [1], extensions: { "table@1": table, "@a/x:k@1": { b: 2 } } };
    files.store.set(KEY, JSON.stringify({ ...description, parts: [part], future: "kept" }));
    const current = await readVerified(files, ref);
    await confirm(files, ref, current.token ?? "", correctUnit);
    const after = JSON.parse(files.store.get(KEY) ?? "");
    assert.equal(after.future, "kept");
    assert.deepEqual(after.parts[0].future, [1]);
    assert.deepEqual(after.parts[0].extensions["@a/x:k@1"], { b: 2 });
    assert.deepEqual(after.parts[0].extensions["table@1"].future, { a: 1 });
    assert.deepEqual(after.parts[0].extensions["table@1"].fields[0], { column: "A", role: "label", future: null, note: "x" });
    assert.deepEqual(after.parts[0].extensions["table@1"].fields[1], { column: "B", role: "value", unit: "USD", future: null, note: "x", confirmed: ["unit"] });
  });

  it("saves the answer as submitted, whatever the caller changes afterwards", async () => {
    const { files, token, ref } = await imported();
    const change: ConfirmChange = answer({ part: PART_ID, fields: [{ column: "B", set: { unit: "USD" } }] });
    const pending = confirm(files, ref, token, change);
    const field = change.parts[0]?.fields?.[0];
    assert.ok(field?.set !== undefined);
    field.set.unit = "EUR";
    field.column = "A";
    await pending;
    assert.equal(tableOf(await stored(files, ref)).fields[1]?.["unit"], "USD");
  });
});

describe("confirm: a field's column can be confirmed", () => {
  it("records the column as confirmed and keeps the interpretation", async () => {
    const { files, token, ref } = await imported();
    const before = await stored(files, ref);
    const result = await confirm(files, ref, token, answer({ part: PART_ID, fields: [{ column: "b", confirm: ["column"] }] }));
    const after = await stored(files, ref);
    assert.equal(result.readingChanged, false);
    assert.equal(after.interpretation, before.interpretation);
    assert.deepEqual(tableOf(after).fields[1], { column: "B", role: "value", unit: "JPY", confirmed: ["column"] });
  });
});

/** Registers the refusals of `change` on data changed or gone since the description was read. */
function refusedOnChangedData(change: ConfirmChange, kind: string): void {
  it(`${kind} on changed data is refused as stale`, async () => {
    const { files, token, ref } = await imported();
    files.store.set("data/sales.csv", `${SALES_CSV}Mar,1\n`);
    await refusesUnchanged(files, () => confirm(files, ref, token, change), refusedAs("stale"));
  });

  it(`${kind} with a missing primary is refused as missing`, async () => {
    const { files, token, ref } = await imported();
    files.store.delete("data/sales.csv");
    await refusesUnchanged(files, () => confirm(files, ref, token, change), refusedAs("missing"));
  });
}

/** Registers the refusals of `change` on a description too large to verify. */
function refusedOnUnverifiableDescription(change: ConfirmChange, kind: string): void {
  it(`${kind} on a description too large to verify is refused as unverified, not as invalid`, async () => {
    const { files, token, ref } = await imported();
    files.store.set(KEY, `${files.store.get(KEY) ?? ""}${" ".repeat(VERIFY_MAX_BYTES)}`);
    await refusesUnchanged(files, () => confirm(files, ref, token, change), refusedAs("unverified"));
  });

  it(`${kind} on a description too large to verify, with its primary gone, is refused as missing`, async () => {
    const { files, token, ref } = await imported();
    files.store.set(KEY, `${files.store.get(KEY) ?? ""}${" ".repeat(VERIFY_MAX_BYTES)}`);
    files.store.delete("data/sales.csv");
    await refusesUnchanged(files, () => confirm(files, ref, token, change), refusedAs("missing"));
  });
}

describe("confirm: refusals write nothing", () => {
  it("an old token is refused, even for a confirmation that changes nothing", async () => {
    const { files, token, ref } = await imported();
    await confirm(files, ref, token, confirmUnit);
    await refusesUnchanged(files, () => confirm(files, ref, token, confirmUnit), DescriptionConflictError);
    await refusesUnchanged(files, () => confirm(files, ref, token, correctUnit), DescriptionConflictError);
  });

  it("two answers with one token: one wins, the other gets a conflict", async () => {
    const { files, token, ref } = await imported();
    const outcomes = await Promise.allSettled([confirm(files, ref, token, correctUnit), confirm(files, ref, token, confirmUnit)]);
    assert.deepEqual(outcomes.map((outcome) => outcome.status).sort(), ["fulfilled", "rejected"]);
    const lost = outcomes.find((outcome) => outcome.status === "rejected");
    assert.ok(lost?.status === "rejected" && lost.reason instanceof DescriptionConflictError);
  });

  it("a description changed between the read and the write is a conflict", async () => {
    const { files, token, ref } = await imported();
    const racing: FileOps = {
      ...files,
      writeIf: async (rel, content, expect) => {
        files.store.set(KEY, `${files.store.get(KEY) ?? ""} `);
        return files.writeIf(rel, content, expect);
      },
    };
    const before = files.store.get(KEY);
    await assert.rejects(confirm(racing, ref, token, correctUnit), DescriptionConflictError);
    assert.equal(files.store.get(KEY), `${before ?? ""} `);
  });

  [confirmUnit, correctUnit].forEach((change, index) => {
    const kind = index === 0 ? "a confirmation" : "a correction";
    refusedOnChangedData(change, kind);
    refusedOnUnverifiableDescription(change, kind);
  });

  it("a derived dataset whose input has a new reading is refused as stale", async () => {
    const { files, ref, report } = await salesAndReport();
    await confirm(files, ref, (await readVerified(files, ref)).token ?? "", correctUnit);
    const { token } = await readVerified(files, report);
    const check = (error: DataChangedError): void => assert.deepEqual(error.result.changedInputs, [ref.path]);
    await refusesUnchanged(files, () => confirm(files, report, token ?? "", correctUnit), refusedAs("stale", check));
  });

  it("a derived dataset whose input cannot be verified is refused as unverified", async () => {
    const { files, report } = await salesAndReport();
    files.store.delete(KEY);
    const { token } = await readVerified(files, report);
    await refusesUnchanged(files, () => confirm(files, report, token ?? "", correctUnit), refusedAs("unverified"));
  });

  it("the token is checked before freshness, so a late answer is a conflict even on changed data", async () => {
    const { files, token, ref } = await imported();
    await confirm(files, ref, token, confirmUnit);
    files.store.set("data/sales.csv", `${SALES_CSV}Mar,1\n`);
    await refusesUnchanged(files, () => confirm(files, ref, token, confirmUnit), DescriptionConflictError);
  });

  it("a stored number JSON cannot hold is refused with a RangeError, for a confirmation and a correction", async () => {
    const { files, token, ref } = await importedWithOverflow();
    const refused = refusedAsNonFinite(/holds Infinity at "big"/);
    await refusesUnchanged(files, () => confirm(files, ref, token, confirmUnit), refused);
    await refusesUnchanged(files, () => confirm(files, ref, token, correctUnit), refused);
  });

  it("a host without writeIf is refused and nothing is written", async () => {
    const { files, token, ref } = await imported();
    const { writeIf, ...readOnly } = files;
    assert.ok(writeIf);
    await refusesUnchanged(files, () => confirm(readOnly, ref, token, confirmUnit), DescriptionsReadOnlyError);
  });

  it("an invalid description is refused", async () => {
    const { files, ref } = await imported();
    const description = await stored(files, ref);
    files.store.set(KEY, JSON.stringify({ ...description, describes: "broken" }));
    const { token } = await readVerified(files, ref);
    await refusesUnchanged(files, () => confirm(files, ref, token ?? "", confirmUnit), InvalidDescriptionError);
  });

  it("refuses a correction or a confirmation on a part that requires an extension it does not know", async () => {
    await [confirmUnit, correctUnit].reduce(async (done, change) => {
      await done;
      const { files, ref } = await imported();
      const description = await stored(files, ref);
      const part = description.parts?.[0];
      assert.ok(part !== undefined);
      files.store.set(KEY, JSON.stringify({ ...description, parts: [{ ...part, requires: ["table@1", "@a/x:p@1"] }] }));
      const { token } = await readVerified(files, ref);
      await refusesUnchanged(files, () => confirm(files, ref, token ?? "", change), /requires @a\/x:p@1/);
    }, Promise.resolve());
  });

  it("refuses a correction or a confirmation on a dataset that requires an extension it does not know", async () => {
    await [confirmUnit, correctUnit].reduce(async (done, change) => {
      await done;
      const { files, token, ref } = await imported({ requires: ["table@1", "@a/x:d@1"] });
      await refusesUnchanged(files, () => confirm(files, ref, token, change), /requires @a\/x:d@1/);
    }, Promise.resolve());
  });

  /** Rewrites the stored sales description as a workbook reading naming `sheet` (none when undefined), with the same matching bytes. */
  async function asWorkbook(files: ReturnType<typeof writableFiles>, ref: DataRef, sheet: string | undefined, format = XLSX): Promise<DataDescription> {
    const description = await stored(files, ref);
    const part = description.parts?.[0];
    assert.ok(part !== undefined);
    const { csv, ...workbookTable } = tableOf(description);
    assert.ok(csv);
    const workbook = {
      ...description,
      format,
      parts: [{ ...part, extensions: { "table@1": { ...workbookTable, ...(sheet === undefined ? {} : { sheet }) } } }],
    };
    files.store.set(KEY, JSON.stringify(workbook));
    return workbook;
  }

  it("refuses an answer about a workbook reading as unverified, since its sheet is not checked yet", async () => {
    const { files, ref } = await imported();
    await asWorkbook(files, ref, "Missing");
    const { token, result } = await readVerified(files, ref);
    assert.deepEqual([result.state, result.unverifiedLocal], ["unverified", [ref.path]]);
    await refusesUnchanged(files, () => confirm(files, ref, token ?? "", answer({ part: PART_ID, settings: ["sheet"] })), refusedAs("unverified"));
  });

  it("refuses an answer about a report made from a workbook, since the workbook's sheet is not checked yet", async () => {
    const { files, ref } = await imported();
    const workbook = await asWorkbook(files, ref, "Missing");
    const inputs = [{ ref, describes: workbook.describes, interpretation: workbook.interpretation }];
    const report = await importData(files, "artifacts/data", "report.csv", new TextEncoder().encode(REPORT_CSV), await draft({ inputs }));
    const { result } = await readVerified(files, report.ref);
    assert.deepEqual([result.state, result.unverifiedInputs], ["unverified", [ref.path]]);
    await refusesUnchanged(files, () => confirm(files, report.ref, report.token, correctUnit), refusedAs("unverified"));
  });

  it("a table reading on any file but CSV is unverified, an Excel template naming no sheet included", async () => {
    const { files, ref } = await imported();
    await asWorkbook(files, ref, undefined, "application/vnd.openxmlformats-officedocument.spreadsheetml.template");
    const { token, result } = await readVerified(files, ref);
    assert.equal(result.state, "unverified");
    await refusesUnchanged(files, () => confirm(files, ref, token ?? "", answer({ part: PART_ID, settings: ["sheet"] })), refusedAs("unverified"));
  });

  it("a workbook with no table reading is verified by its bytes, so a report made from it goes stale on a new reading", async () => {
    const { files, ref } = await imported();
    const workbook = { ...(await stored(files, ref)), format: XLSX, parts: [] };
    files.store.set(KEY, JSON.stringify(workbook));
    assert.equal((await readVerified(files, ref)).result.state, "fresh");
    const inputs = [{ ref, describes: workbook.describes, interpretation: "an older reading" }];
    const report = await importData(files, "artifacts/data", "report.csv", new TextEncoder().encode(REPORT_CSV), await draft({ inputs }));
    const { result } = await readVerified(files, report.ref);
    assert.deepEqual([result.state, result.changedInputs, result.unverifiedInputs], ["stale", [ref.path], []]);
  });

  it("a report made from a workbook reading whose interpretation changed is stale, the change found though the sheet is unchecked", async () => {
    const { files, ref } = await imported();
    const workbook = await asWorkbook(files, ref, "Sales");
    const inputs = [{ ref, describes: workbook.describes, interpretation: "an older reading" }];
    const report = await importData(files, "artifacts/data", "report.csv", new TextEncoder().encode(REPORT_CSV), await draft({ inputs }));
    const { result } = await readVerified(files, report.ref);
    assert.deepEqual([result.state, result.changedInputs, result.unverifiedInputs], ["stale", [ref.path], []]);
  });

  it("a CSV reading naming a sheet is unverified, since a CSV has no sheet and none is checked yet", async () => {
    const { files, ref } = await imported();
    const description = await stored(files, ref);
    const part = description.parts?.[0];
    assert.ok(part !== undefined);
    const named = { ...part, extensions: { "table@1": { ...tableOf(description), sheet: "Missing" } } };
    files.store.set(KEY, JSON.stringify({ ...description, parts: [named] }));
    const { token, result } = await readVerified(files, ref);
    assert.equal(result.state, "unverified");
    await refusesUnchanged(files, () => confirm(files, ref, token ?? "", answer({ part: PART_ID, settings: ["sheet"] })), refusedAs("unverified"));
  });

  it("keeps the bytes of a workbook reading it read, though the reading is unverified", async () => {
    const { files, ref } = await imported();
    await asWorkbook(files, ref, "Sales");
    assert.deepEqual([...(await readVerified(files, ref)).bytes.keys()], [ref.path]);
  });

  it("a workbook naming a sheet whose bytes changed is stale, and one whose file is gone is missing, as for any file", async () => {
    const changed = await imported();
    await asWorkbook(changed.files, changed.ref, "Sales");
    changed.files.store.set("data/sales.csv", `${SALES_CSV}Mar,1\n`);
    assert.equal((await readVerified(changed.files, changed.ref)).result.state, "stale");
    const missing = await imported();
    await asWorkbook(missing.files, missing.ref, "Sales");
    missing.files.store.delete("data/sales.csv");
    const { result } = await readVerified(missing.files, missing.ref);
    assert.deepEqual([result.state, result.primaryMissing], ["missing", true]);
  });

  it("accepts a CSV or TSV reading whatever the case or parameters of its media type", async () => {
    await ["Text/CSV; charset=utf-8", "text/tab-separated-values"].reduce(async (done, format) => {
      await done;
      const { files, ref } = await imported();
      files.store.set(KEY, JSON.stringify({ ...(await stored(files, ref)), format }));
      const { token } = await readVerified(files, ref);
      assert.equal((await confirm(files, ref, token ?? "", confirmUnit)).readingChanged, false, format);
    }, Promise.resolve());
  });

  it("refuses a part without a table@1 reading", async () => {
    const { files, token, ref } = await imported({ parts: [{ id: PART_ID, kind: "structure", extensions: { "@a/x:s@1": {} } }] });
    await refusesUnchanged(files, () => confirm(files, ref, token, confirmUnit), /no table@1 reading/);
  });

  it("refuses an answer naming a part or field the reading lacks, before writing anything", async () => {
    const { files, token, ref } = await imported();
    const unknownPart = answer({ part: "8d0c7e1a-1b2c-4d3e-8f40-5a6b7c8d9e0f", settings: ["range"] });
    await refusesUnchanged(files, () => confirm(files, ref, token, unknownPart), /no part/);
    await refusesUnchanged(
      files,
      () => confirm(files, ref, token, answer({ part: PART_ID, fields: [{ column: "C", confirm: ["unit"] }] })),
      /no field in column C/,
    );
    await refusesUnchanged(files, () => confirm(files, ref, token, answer({ part: PART_ID })), /answers nothing/);
  });

  it("a field matched more than once in the stored reading is refused rather than guessed", async () => {
    const { files, ref } = await imported();
    const description = await stored(files, ref);
    const table = tableOf(description);
    const part = {
      ...description.parts?.[0],
      id: PART_ID,
      kind: "table",
      extensions: { "table@1": { ...table, fields: [...table.fields, { column: "b", role: "value" }] } },
    };
    files.store.set(KEY, JSON.stringify({ ...description, parts: [part] }));
    const { token } = await readVerified(files, ref);
    await refusesUnchanged(files, () => confirm(files, ref, token ?? "", confirmUnit), /more than one field in column B/);
  });
});

const MALFORMED: [unknown, RegExp][] = [
  [{ parts: [] }, /non-empty/],
  [{}, /non-empty/],
  [answer({ part: PART_ID }), /answers nothing/],
  [answer({ part: PART_ID, fields: [{ column: "B" }] }), /answers nothing/],
  [answer({ part: PART_ID, fields: [{ column: "B", set: {} }] }), /answers nothing/],
  [
    answer({
      part: PART_ID,
      fields: [
        { column: "B", confirm: ["unit"] },
        { column: "b", confirm: ["role"] },
      ],
    }),
    /column B twice/,
  ],
  [{ parts: [answer({ part: PART_ID, settings: ["range"] }).parts[0], answer({ part: PART_ID.toUpperCase(), settings: ["csv"] }).parts[0]] }, /twice/],
  [{ parts: [{ part: PART_ID, fields: [{ column: "B", set: { header: "Revenue" } }] }] }, /header cannot be set/],
  [{ parts: [{ part: PART_ID, fields: [{ column: "B", set: { column: "C" } }] }] }, /column cannot be set/],
  [{ parts: [{ part: PART_ID, fields: [{ column: "B", set: { role: null } }] }] }, /role must be/],
  [{ parts: [{ part: PART_ID, fields: [{ column: "B", set: { unit: "" } }] }] }, /unit must be/],
  [{ parts: [{ part: PART_ID, settings: ["fields"] }] }, /is not one of/],
  [{ parts: [{ part: PART_ID, set: { range: "A1:B2" } }] }, /range cannot be set/],
  [{ parts: [{ part: PART_ID, set: { headerRows: 2 } }] }, /headerRows cannot be set/],
  [{ parts: [{ part: PART_ID, set: { missingValues: [1] } }] }, /must be a string/],
  [{ parts: [{ part: PART_ID, set: { missingValues: undefined } }] }, /answers nothing/],
  [{ parts: [{ part: PART_ID, fields: [{ column: "B", confirm: ["header"] }] }] }, /is not one of/],
  [{ parts: [{ part: PART_ID, fields: [{ column: "B1", confirm: ["unit"] }] }] }, /column letters/],
];

const ANSWER_SEED = 1833;
// MINSTD: the product stays below 2^53, so the arithmetic is exact.
const LCG_MULTIPLIER = 48271;
const LCG_MODULUS = 2147483647;
const GENERATED_ANSWERS = 400;
const HALF = 0.5;
const SECOND_PART_ID = "8d0c7e1a-1b2c-4d3e-8f40-5a6b7c8d9e0f";
const SETTINGS = ["sheet", "range", "headerRows", "exclude", "missingValues", "csv"] as const;
const PROPERTIES = ["role", "type", "unit"] as const;
const VALUES: Record<(typeof PROPERTIES)[number], (string | null)[]> = {
  role: ["label", "value", "ignored"],
  type: ["text", "number", null],
  unit: ["JPY", "USD", null],
};
const MISSING: (string[] | null)[] = [["NA"], ["N/A"], ["", "NA"], ["NA", "N/A"], null];

function lcg(seed: number): () => number {
  const state = { value: seed };
  return () => {
    state.value = (state.value * LCG_MULTIPLIER) % LCG_MODULUS;
    return state.value / LCG_MODULUS;
  };
}

/** One of `items`; a `null` among them is drawn like any other value. */
function pick<T>(random: () => number, items: readonly T[]): T {
  const item = items[Math.floor(random() * items.length)];
  assert.ok(item !== undefined);
  return item;
}
const someOf = <T>(random: () => number, items: readonly T[]): T[] => items.filter(() => random() < HALF);

/** Two parts with something already confirmed at both levels; the first has missing-value texts, the second none. */
function twoPartDescription(base: DataDescription): DataDescription {
  const part = base.parts?.[0];
  assert.ok(part !== undefined);
  const table = {
    ...tableOf(base),
    missingValues: ["NA"],
    confirmed: ["csv"],
    fields: [
      { column: "A", role: "label", confirmed: ["role"] },
      { column: "B", role: "value", unit: "JPY", type: "number", confirmed: ["type"] },
    ],
  };
  const reading = { ...part, extensions: { "table@1": table } };
  const { missingValues, ...withoutMissing } = table;
  assert.ok(missingValues);
  const second = { ...part, id: SECOND_PART_ID, extensions: { "table@1": structuredClone(withoutMissing) } };
  return { ...base, parts: [reading, second] };
}

function randomFieldAnswer(random: () => number, column: string): FieldAnswer {
  const set = Object.fromEntries(someOf(random, PROPERTIES).map((key) => [key, pick(random, VALUES[key])]));
  return { column: random() < HALF ? column : column.toLowerCase(), set, confirm: someOf(random, PROPERTIES) };
}

function randomParts(random: () => number): PartAnswer[] {
  const parts = someOf(random, [PART_ID, SECOND_PART_ID]).map((part) => randomPartAnswer(random, part));
  return random() < HALF ? parts : parts.reverse();
}

function randomPartAnswer(random: () => number, part: string): PartAnswer {
  const missing = random() < HALF ? { set: { missingValues: pick(random, MISSING) } } : {};
  const fields = someOf(random, ["A", "B"]).map((column) => randomFieldAnswer(random, column));
  return { part, settings: someOf(random, SETTINGS), ...missing, fields: random() < HALF ? fields : fields.reverse() };
}

const merged = (stored: unknown, added: string[]): string[] => {
  const list = Array.isArray(stored) ? stored.map(String) : [];
  added.forEach((name) => (list.includes(name) ? undefined : list.push(name)));
  return list;
};

/** What a field should become, worked out without the code under test. */
function expectedField(field: Field, answer: FieldAnswer | undefined): { field: Field; changed: boolean } {
  if (answer === undefined) return { field, changed: false };
  const next: Field = { ...field };
  const setKeys = PROPERTIES.filter((key) => answer.set?.[key] !== undefined);
  setKeys.forEach((key) => (answer.set?.[key] === null ? delete next[key] : (next[key] = answer.set?.[key])));
  next["confirmed"] = merged(field["confirmed"], [...setKeys, ...(answer.confirm ?? [])]);
  return { field: next, changed: setKeys.some((key) => (field[key] ?? null) !== answer.set?.[key]) };
}

function expectedTable(table: Record<string, unknown> & { fields: Field[] }, answer: PartAnswer | undefined): { table: unknown; changed: boolean } {
  if (answer === undefined) return { table, changed: false };
  const fields = table.fields.map((field) =>
    expectedField(
      field,
      answer.fields?.find((item) => item.column.toUpperCase() === field["column"]),
    ),
  );
  const next: Record<string, unknown> = { ...table, fields: fields.map((item) => item.field) };
  const missing = answer.set?.missingValues;
  if (missing === null) delete next["missingValues"];
  if (missing !== undefined && missing !== null) next["missingValues"] = missing;
  const answered = [...(missing === undefined ? [] : ["missingValues"]), ...(answer.settings ?? [])];
  if (answered.length > 0) next["confirmed"] = merged(table["confirmed"], answered);
  const missingChanged = missing !== undefined && JSON.stringify(table["missingValues"] ?? null) !== JSON.stringify(missing);
  return { table: next, changed: missingChanged || fields.some((item) => item.changed) };
}

const GENERATED = { removals: 0, reordered: 0, partsReordered: 0 };

function countDimensions(parts: PartAnswer[]): void {
  const fieldAnswers = parts.flatMap((part) => part.fields ?? []);
  const nulls = [...parts.map((part) => part.set?.missingValues), ...fieldAnswers.flatMap((field) => Object.values(field.set ?? {}))].filter(
    (item) => item === null,
  );
  GENERATED.removals += nulls.length;
  GENERATED.partsReordered += parts.length === 2 && parts[0]?.part === SECOND_PART_ID ? 1 : 0;
  GENERATED.reordered += parts.filter((part) => part.fields?.length === 2 && part.fields[0]?.column.toUpperCase() === "B").length;
}

/** Each stored part as the independent model expects it after `parts`, and whether its reading changed. */
const expectedParts = (description: DataDescription, parts: PartAnswer[]): { table: unknown; changed: boolean }[] =>
  (description.parts ?? []).map((part) =>
    expectedTable(
      tableOf({ ...description, parts: [part] }),
      parts.find((item) => item.part === part.id),
    ),
  );

/** Applies one generated answer and compares it with the independent model; says what happened. */
function checkGenerated(description: DataDescription, parts: PartAnswer[]): "refused" | "changed" | "kept" {
  const change: ConfirmChange = { parts };
  if (changeProblem(change) !== null) return "refused";
  countDimensions(parts);
  const result = applyConfirm(description, change, () => "new-reading");
  const where = JSON.stringify(change);
  assert.ok("edited" in result, where);
  const expected = expectedParts(description, parts);
  const changed = expected.some((item) => item.changed);
  const tables = (result.edited.parts ?? []).map((part) => part.extensions["table@1"]);
  assert.deepEqual(
    tables,
    expected.map((item) => item.table),
    where,
  );
  assert.equal(result.edited.interpretation, changed ? "new-reading" : description.interpretation, where);
  assert.equal(result.readingChanged, changed, where);
  return changed ? "changed" : "kept";
}

describe("applyConfirm and changeProblem (pure)", () => {
  it("draws a new interpretation only when a value changes", async () => {
    const { files, ref } = await imported();
    const description = await stored(files, ref);
    const drawn: string[] = [];
    const next = (): string => {
      drawn.push("drawn");
      return "8d0c7e1a-1b2c-4d3e-8f40-5a6b7c8d9e0f";
    };
    const kept = applyConfirm(description, confirmUnit, next);
    assert.ok("edited" in kept && kept.edited.interpretation === description.interpretation && !kept.readingChanged);
    const changed = applyConfirm(description, correctUnit, next);
    assert.ok("edited" in changed && changed.edited.interpretation === "8d0c7e1a-1b2c-4d3e-8f40-5a6b7c8d9e0f" && changed.readingChanged);
    assert.deepEqual(drawn, ["drawn"]);
  });

  it("leaves the stored description untouched", async () => {
    const { files, ref } = await imported();
    const description = await stored(files, ref);
    const copy = structuredClone(description);
    applyConfirm(description, correctUnit, () => "8d0c7e1a-1b2c-4d3e-8f40-5a6b7c8d9e0f");
    assert.deepEqual(description, copy);
  });

  it("over generated answers, records exactly what was answered, keeps the rest, and changes the interpretation exactly when a value changes", async () => {
    const { files, ref } = await imported();
    const description = twoPartDescription(await stored(files, ref));
    const random = lcg(ANSWER_SEED);
    const outcomes = Array.from({ length: GENERATED_ANSWERS }, () => checkGenerated(description, randomParts(random)));
    assert.deepEqual([...new Set(outcomes)].sort(), ["changed", "kept", "refused"]);
    assert.ok(GENERATED.removals > 0 && GENERATED.reordered > 0 && GENERATED.partsReordered > 0, JSON.stringify(GENERATED));
  });

  it("readsUncheckedCells finds a table reading, on a part or dataset-wide, on any file but CSV or TSV", () => {
    const table = { "table@1": { range: "A1:B2", headerRows: 1, fields: [] } };
    const template = "application/vnd.openxmlformats-officedocument.spreadsheetml.template";
    assert.equal(readsUncheckedCells({ format: template, parts: [{ extensions: {} }, { extensions: table }] }), true);
    assert.equal(readsUncheckedCells({ format: "chemical/x-pdb", extensions: table, parts: [] }), true);
    assert.equal(readsUncheckedCells({ format: "application/octet-stream", parts: [{ extensions: table }] }), true);
    assert.equal(readsUncheckedCells({ format: XLSX, parts: [{ extensions: { "@a/x:k@1": {} } }] }), false);
    assert.equal(readsUncheckedCells({ format: "Text/CSV; charset=utf-8", parts: [{ extensions: table }] }), false);
    assert.equal(readsUncheckedCells({ format: XLSX }), false);
    assert.equal(readsUncheckedCells({ format: "text/csv", parts: [{ extensions: { "table@1": { ...table["table@1"], sheet: "S" } } }] }), true);
  });

  it("names what is wrong with a malformed answer", () => {
    MALFORMED.forEach(([change, message]) => assert.match(changeProblem(change) ?? "", message, JSON.stringify(change)));
  });

  it("accepts well-formed answers and ignores properties left undefined", () => {
    assert.equal(changeProblem(confirmUnit), null);
    assert.equal(changeProblem(answer({ part: PART_ID, fields: [{ column: "B", set: { unit: "USD", type: undefined } }] })), null);
    assert.equal(
      changeProblem(answer({ part: PART_ID, fields: [{ column: "B", set: { type: undefined }, confirm: [] }] })),
      "change.parts[0].fields[0] answers nothing",
    );
  });

  it("an undefined property in an answer neither removes nor confirms it", async () => {
    const { files, token, ref } = await imported();
    await confirm(files, ref, token, answer({ part: PART_ID, fields: [{ column: "B", set: { unit: undefined, role: "value" } }] }));
    assert.deepEqual(tableOf(await stored(files, ref)).fields[1], { column: "B", role: "value", unit: "JPY", confirmed: ["role"] });
  });
});

const REPORT_KEY = "data/report.csv.gcmeta.json";
/** A host that records each operation asked of it and fails it, for a call that must use none. */
function recordingHost(): { host: FileOps; used: string[] } {
  const used: string[] = [];
  const refuse = (name: string) => async (): Promise<never> => {
    used.push(name);
    throw new Error(`${name} was used`);
  };
  const names = ["read", "readBytes", "write", "readDir", "stat", "exists", "unlink", "writeIf"] as const;
  const [read, readBytes, write, readDir, stat, exists, unlink, writeIf] = names.map(refuse);
  return { host: { read, readBytes, write, readDir, stat, exists, unlink, writeIf }, used };
}
const NOTES = "notes.txt";
const NOTES_KEY = "data/notes.txt";
const COPY_KEY = "data/copy.csv.gcmeta.json";

/** Rewrites the description stored under `key` with `edit`; returns the token to answer it with. */
async function rewritten(
  files: ReturnType<typeof writableFiles>,
  ref: DataRef,
  edit: (description: DataDescription) => DataDescription,
  key = KEY,
): Promise<string> {
  files.store.set(key, JSON.stringify(edit(await stored(files, ref))));
  return (await readVerified(files, ref)).token ?? "";
}

/** `description` with its first part's `table@1` reading passed through `edit` and the part given `extra`. */
function withTable(
  description: DataDescription,
  edit: (table: Record<string, unknown> & { fields: Field[] }) => Record<string, unknown>,
  extra: object = {},
): DataDescription {
  const part = description.parts?.[0];
  assert.ok(part !== undefined);
  return { ...description, parts: [{ ...part, ...extra, extensions: { ...part.extensions, "table@1": edit(tableOf(description)) } }] };
}

/** The same reading as a workbook's, naming `sheet`. */
const asSheet =
  (sheet: string) =>
  (description: DataDescription): DataDescription => {
    const { csv, ...table } = tableOf(description);
    assert.ok(csv);
    return withTable({ ...description, format: XLSX }, () => ({ ...table, sheet }));
  };

describe("confirm: what an answer keeps and how it compares", () => {
  it("refuses a dataset requiring a major of table it does not know, though a part holds table@1", async () => {
    const { files, token, ref } = await imported({ requires: ["table@2"] });
    await refusesUnchanged(files, () => confirm(files, ref, token, correctUnit), /requires table@2/);
  });

  it("refuses an unknown required extension even when its payload is present", async () => {
    const { files, ref } = await imported();
    const token = await rewritten(files, ref, (description) => ({
      ...description,
      requires: ["table@1", "@a/x:scale@1"],
      extensions: { "@a/x:scale@1": { factor: 1000 } },
    }));
    await refusesUnchanged(files, () => confirm(files, ref, token, correctUnit), /requires @a\/x:scale@1/);
  });

  it("keeps a part's annotations, dataset-wide optional extensions and members through a correction", async () => {
    const { files, ref } = await imported();
    files.store.set(NOTES_KEY, "n");
    const members = [{ name: NOTES, role: "attachment", describes: await snapshotOf("n") }];
    const annotations = { "@a/x:review@1": { approved: true } };
    const token = await rewritten(files, ref, (description) => ({
      ...withTable(description, (table) => table, { annotations }),
      members,
      extensions: { "@a/x:scale@1": { factor: 1000 } },
    }));
    await confirm(files, ref, token, correctUnit);
    const after = await stored(files, ref);
    assert.deepEqual([after.parts?.[0]?.annotations, after.members, after.extensions], [annotations, members, { "@a/x:scale@1": { factor: 1000 } }]);
    assert.equal(tableOf(after).fields[1]?.["unit"], "USD");
    files.store.set(NOTES_KEY, "changed");
    assert.equal((await readVerified(files, ref)).result.state, "stale");
  });

  it("keeps unknown names already confirmed, and an unknown setting inside csv when confirming csv", async () => {
    const { files, ref } = await imported();
    const future = { nested: { deep: [1] } };
    const token = await rewritten(files, ref, (description) =>
      withTable(description, (table) => ({
        ...table,
        csv: { delimiter: ",", future },
        fields: [table.fields[0], { ...table.fields[1], futureScale: 1000, confirmed: ["futureScale"] }],
      })),
    );
    await confirm(files, ref, token, answer({ part: PART_ID, settings: ["csv"], fields: [{ column: "B", set: { unit: "USD" } }] }));
    const table = tableOf(await stored(files, ref));
    assert.deepEqual(table["csv"], { delimiter: ",", future });
    assert.deepEqual(table.fields[1], { column: "B", role: "value", unit: "USD", futureScale: 1000, confirmed: ["futureScale", "unit"] });
  });

  it("compares answers exactly: a unit differing only in case, missing values split differently, and an empty list are changes", async () => {
    const changes: [Record<string, unknown>, ConfirmChange][] = [
      [{}, answer({ part: PART_ID, fields: [{ column: "B", set: { unit: "jpy" } }] })],
      [{ missingValues: ["NA,N/A"] }, answer({ part: PART_ID, set: { missingValues: ["NA", "N/A"] } })],
      [{ missingValues: ["NA"] }, answer({ part: PART_ID, set: { missingValues: [] } })],
    ];
    await changes.reduce(async (done, [extra, change]) => {
      await done;
      const { files, ref } = await imported();
      const token = await rewritten(files, ref, (description) => withTable(description, (table) => ({ ...table, ...extra })));
      assert.equal((await confirm(files, ref, token, change)).readingChanged, true, JSON.stringify(change));
      const table = tableOf(await stored(files, ref));
      const given = change.parts[0]?.set?.missingValues;
      if (given !== undefined) assert.deepEqual([table["missingValues"], table["confirmed"]], [given, ["missingValues"]]);
    }, Promise.resolve());
  });

  it("lands an answer for column AA on AA, beside A", async () => {
    const { files, ref } = await imported();
    const token = await rewritten(files, ref, (description) =>
      withTable(description, (table) => ({ ...table, fields: [table.fields[0], { column: "AA", role: "value", unit: "JPY" }] })),
    );
    await confirm(files, ref, token, answer({ part: PART_ID, fields: [{ column: "aa", set: { unit: "USD" } }] }));
    assert.deepEqual(tableOf(await stored(files, ref)).fields, [
      { column: "A", role: "label" },
      { column: "AA", role: "value", unit: "USD", confirmed: ["unit"] },
    ]);
  });

  it("writes to the description it verified, whatever the caller does to its ref afterwards", async () => {
    const { files, token, ref } = await imported();
    files.store.set("data/copy.csv", SALES_CSV);
    files.store.set(COPY_KEY, files.store.get(KEY) ?? "");
    const copy = files.store.get(COPY_KEY);
    const given = { ...ref };
    const pending = confirm(files, given, token, correctUnit);
    given.path = "artifacts/data/copy.csv";
    await pending;
    assert.equal(files.store.get(COPY_KEY), copy);
    assert.equal(tableOf(await stored(files, ref)).fields[1]?.["unit"], "USD");
  });

  it("returns the token of what it wrote, not of a description another writer stores right after", async () => {
    const { files, token, ref } = await imported();
    const writes: string[] = [];
    const racing: FileOps = {
      ...files,
      writeIf: async (rel, content, expect) => {
        const written = await files.writeIf(rel, content, expect);
        writes.push(written.sha256);
        files.store.set(KEY, `${files.store.get(KEY) ?? ""} `);
        return written;
      },
    };
    const result = await confirm(racing, ref, token, correctUnit);
    assert.deepEqual(writes, [result.token]);
    assert.notEqual(result.token, (await readVerified(files, ref)).token);
  });
});

describe("confirm: refusals of answers that change nothing, and unchecked readings", () => {
  it("a repeated confirmation still writes conditionally, so another writer's change is a conflict", async () => {
    const { files, token, ref } = await imported();
    const first = await confirm(files, ref, token, confirmUnit);
    const expected: unknown[] = [];
    const racing: FileOps = {
      ...files,
      writeIf: async (rel, content, expect) => {
        expected.push(expect);
        files.store.set(KEY, `${files.store.get(KEY) ?? ""} `);
        return files.writeIf(rel, content, expect);
      },
    };
    const before = files.store.get(KEY);
    await assert.rejects(confirm(racing, ref, first.token, confirmUnit), DescriptionConflictError);
    assert.deepEqual(expected, [{ sha256: first.token }], "the race, not a wrong token, makes the conflict");
    assert.equal(files.store.get(KEY), `${before ?? ""} `);
  });

  it("a confirmation on a derived dataset whose input has a new reading is refused as stale", async () => {
    const { files, ref, report } = await salesAndReport();
    await confirm(files, ref, (await readVerified(files, ref)).token ?? "", correctUnit);
    const { token } = await readVerified(files, report);
    await refusesUnchanged(files, () => confirm(files, report, token ?? "", confirmUnit), refusedAs("stale"));
  });

  it("refuses a malformed answer itself, before reading or writing", async () => {
    const { files, token, ref } = await imported();
    const { host, used } = recordingHost();
    // Held in a variable, so the property the type leaves out reaches confirm as a caller's untyped value would.
    const set = { column: "C", role: undefined };
    const change = answer({ part: PART_ID, fields: [{ column: "B", set }] });
    await refusesUnchanged(files, () => confirm(host, ref, token, change), /column cannot be set/);
    assert.deepEqual(used, []);
  });

  it("a CSV reading naming an empty sheet, or a later part naming one, is unverified", async () => {
    const empty = (description: DataDescription): DataDescription => withTable(description, (table) => ({ ...table, sheet: "" }));
    const later = (description: DataDescription): DataDescription => {
      const part = description.parts?.[0];
      assert.ok(part !== undefined);
      const named = { ...part, id: SECOND_PART_ID, extensions: { "table@1": { ...tableOf(description), sheet: "S" } } };
      return { ...description, parts: [part, named] };
    };
    await [empty, later].reduce(async (done, edit) => {
      await done;
      const { files, ref } = await imported();
      const token = await rewritten(files, ref, edit);
      assert.equal((await readVerified(files, ref)).result.state, "unverified");
      await refusesUnchanged(files, () => confirm(files, ref, token, confirmUnit), refusedAs("unverified"));
    }, Promise.resolve());
  });

  it("a report made from a dataset-wide workbook reading is unverified", async () => {
    const { files, ref } = await imported();
    await rewritten(files, ref, (description) => {
      const { csv, ...table } = tableOf(description);
      assert.ok(csv);
      return { ...description, format: XLSX, parts: [], extensions: { "table@1": { ...table, sheet: "Sales" } } };
    });
    const workbook = await stored(files, ref);
    const inputs = [{ ref, describes: workbook.describes, interpretation: workbook.interpretation }];
    const report = await importData(files, "artifacts/data", "report.csv", new TextEncoder().encode(REPORT_CSV), await draft({ inputs }));
    const { result } = await readVerified(files, report.ref);
    assert.deepEqual([result.state, result.unverifiedInputs], ["unverified", [ref.path]]);
  });

  it("an unchecked reading whose member changed is stale, itself still unverified, and stale as an input", async () => {
    const { files, ref } = await imported();
    files.store.set(NOTES_KEY, "n");
    const members = [{ name: NOTES, role: "attachment", describes: await snapshotOf("n") }];
    await rewritten(files, ref, (description) => ({ ...asSheet("Sales")(description), members }));
    const workbook = await stored(files, ref);
    const inputs = [{ ref, describes: workbook.describes, interpretation: workbook.interpretation }];
    const report = await importData(files, "artifacts/data", "report.csv", new TextEncoder().encode(REPORT_CSV), await draft({ inputs }));
    files.store.set(NOTES_KEY, "changed");
    const local = (await readVerified(files, ref)).result;
    assert.deepEqual([local.state, local.unverifiedLocal], ["stale", [ref.path]]);
    const derived = (await readVerified(files, report.ref)).result;
    assert.deepEqual([derived.state, derived.changedInputs], ["stale", [ref.path]]);
  });

  it("an unchecked report whose input has a new reading is stale, and lists itself as unverified", async () => {
    const { files, ref, report } = await salesAndReport();
    await rewritten(files, report, asSheet("Report"), REPORT_KEY);
    await confirm(files, ref, (await readVerified(files, ref)).token ?? "", correctUnit);
    const { result } = await readVerified(files, report);
    assert.deepEqual([result.state, result.unverifiedLocal, result.changedInputs], ["stale", [report.path], [ref.path]]);
  });
});
