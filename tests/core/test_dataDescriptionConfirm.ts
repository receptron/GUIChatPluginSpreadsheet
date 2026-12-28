// `confirm` (Revision 25, §5): the user's answers about the existing reading, on a fresh dataset and the
// description the question was asked with. Trial invariants 1 (no lost decision), 3 (confirmed means confirmed
// about these cells) and 4 (one writer wins).

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { confirm } from "../../src/core/dataDescription/confirm.js";
import { applyConfirm, changeProblem, type ConfirmChange } from "../../src/core/dataDescription/confirmEdit.js";
import { DataChangedError, DescriptionConflictError, DescriptionsReadOnlyError, InvalidDescriptionError } from "../../src/core/dataDescription/errors.js";
import { isRandomUuid } from "../../src/core/dataDescription/guards.js";
import { importData } from "../../src/core/dataDescription/importData.js";
import { readVerified } from "../../src/core/dataDescription/readVerified.js";
import type { DataDescription, DataRef } from "../../src/core/dataDescription/types.js";
import type { DescriptionFiles } from "../../src/core/dataDescription/writeIf.js";
import { PART_ID, SALES_CSV, draft, imported, writableFiles } from "./dataDescriptions.js";

const KEY = "data/sales.csv.gcmeta.json";
const REPORT_CSV = "total\n250\n";

const answer = (part: ConfirmChange["parts"][number]): ConfirmChange => ({ parts: [part] });
const confirmUnit: ConfirmChange = answer({ part: PART_ID, fields: [{ column: "B", confirm: ["unit"] }] });
const correctUnit: ConfirmChange = answer({ part: PART_ID, fields: [{ column: "B", set: { unit: "USD" } }] });

async function stored(files: DescriptionFiles, ref: DataRef): Promise<DataDescription> {
  const { description } = await readVerified(files, ref);
  assert.ok(description !== null);
  return description;
}

type Field = Record<string, unknown>;

function tableOf(description: DataDescription): Record<string, unknown> & { fields: Field[] } {
  const table = description.parts?.[0]?.extensions["table@1"];
  assert.ok(typeof table === "object" && table !== null && !Array.isArray(table) && "fields" in table && Array.isArray(table.fields));
  return { ...table, fields: table.fields };
}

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

  it("a correction gives a new interpretation and records it as confirmed, so a derived report goes stale", async () => {
    const { files, token, ref, report } = await salesAndReport();
    const before = await stored(files, ref);
    const result = await confirm(files, ref, token, correctUnit);
    const after = await stored(files, ref);
    assert.equal(result.readingChanged, true);
    assert.notEqual(after.interpretation, before.interpretation);
    assert.ok(isRandomUuid(after.interpretation));
    assert.deepEqual(tableOf(after).fields[1], { column: "B", role: "value", unit: "USD", confirmed: ["unit"] });
    const derived = (await readVerified(files, report)).result;
    assert.equal(derived.state, "stale");
    assert.deepEqual(derived.changedInputs, [ref.path]);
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

  it("adds to what was confirmed before, once each", async () => {
    const { files, token, ref } = await imported();
    const first = await confirm(files, ref, token, answer({ part: PART_ID, settings: ["range"], fields: [{ column: "B", confirm: ["unit"] }] }));
    await confirm(files, ref, first.token, answer({ part: PART_ID, settings: ["range", "csv"], fields: [{ column: "B", confirm: ["unit", "role"] }] }));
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

describe("confirm: refusals write nothing", () => {
  async function refusesUnchanged(
    files: ReturnType<typeof writableFiles>,
    run: () => Promise<unknown>,
    error: Parameters<typeof assert.rejects>[1],
  ): Promise<void> {
    const before = new Map(files.store);
    await assert.rejects(run(), error);
    assert.deepEqual(files.store, before);
  }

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
    const racing: DescriptionFiles = {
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

  it("data that is not fresh is refused with what readVerified saw: changed, missing, or a changed input", async () => {
    const changed = await imported();
    changed.files.store.set("data/sales.csv", `${SALES_CSV}Mar,1\n`);
    await refusesUnchanged(
      changed.files,
      () => confirm(changed.files, changed.ref, changed.token, confirmUnit),
      (error: unknown) => {
        assert.ok(error instanceof DataChangedError);
        assert.equal(error.result.state, "stale");
        return true;
      },
    );
    const missing = await imported();
    missing.files.store.delete("data/sales.csv");
    await refusesUnchanged(missing.files, () => confirm(missing.files, missing.ref, missing.token, confirmUnit), DataChangedError);
    const derived = await salesAndReport();
    const salesNow = await readVerified(derived.files, derived.ref);
    await confirm(derived.files, derived.ref, salesNow.token ?? "", correctUnit);
    const report = await readVerified(derived.files, derived.report);
    await refusesUnchanged(
      derived.files,
      () => confirm(derived.files, derived.report, report.token ?? "", confirmUnit),
      (error: unknown) => {
        assert.ok(error instanceof DataChangedError);
        assert.deepEqual(error.result.changedInputs, [derived.ref.path]);
        return true;
      },
    );
  });

  it("the token is checked before freshness, so a late answer is a conflict even on changed data", async () => {
    const { files, token, ref } = await imported();
    await confirm(files, ref, token, confirmUnit);
    files.store.set("data/sales.csv", `${SALES_CSV}Mar,1\n`);
    await refusesUnchanged(files, () => confirm(files, ref, token, confirmUnit), DescriptionConflictError);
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

  it("refuses a part, a dataset or another extension it does not know how to read", async () => {
    const partRequires = await imported();
    const description = await stored(partRequires.files, partRequires.ref);
    const part = description.parts?.[0];
    assert.ok(part !== undefined);
    partRequires.files.store.set(KEY, JSON.stringify({ ...description, parts: [{ ...part, requires: ["@a/x:p@1"] }] }));
    const partToken = (await readVerified(partRequires.files, partRequires.ref)).token ?? "";
    await refusesUnchanged(partRequires.files, () => confirm(partRequires.files, partRequires.ref, partToken, confirmUnit), /requires @a\/x:p@1/);
    const datasetRequires = await imported({ requires: ["@a/x:d@1"] });
    await refusesUnchanged(
      datasetRequires.files,
      () => confirm(datasetRequires.files, datasetRequires.ref, datasetRequires.token, confirmUnit),
      /requires @a\/x:d@1/,
    );
    const noTable = await imported({ parts: [{ id: PART_ID, kind: "structure", extensions: { "@a/x:s@1": {} } }] });
    await refusesUnchanged(noTable.files, () => confirm(noTable.files, noTable.ref, noTable.token, confirmUnit), /no table@1 reading/);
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

  it("names what is wrong with a malformed answer", () => {
    const bad: [unknown, RegExp][] = [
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
      [{ parts: [{ part: PART_ID, fields: [{ column: "B", set: { role: null } }] }] }, /role must be/],
      [{ parts: [{ part: PART_ID, fields: [{ column: "B", set: { unit: "" } }] }] }, /unit must be/],
      [{ parts: [{ part: PART_ID, settings: ["fields"] }] }, /is not one of/],
      [{ parts: [{ part: PART_ID, fields: [{ column: "B", confirm: ["header"] }] }] }, /is not one of/],
      [{ parts: [{ part: PART_ID, fields: [{ column: "B1", confirm: ["unit"] }] }] }, /column letters/],
    ];
    bad.forEach(([change, message]) => assert.match(changeProblem(change) ?? "", message, JSON.stringify(change)));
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
