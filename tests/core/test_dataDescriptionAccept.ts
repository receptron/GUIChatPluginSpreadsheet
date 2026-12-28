// `readFiles` and `accept` (Revision 25, §5 lines 71–74 and 85): a reading rebuilt from the bytes replaces the
// stored one, only against the files it was derived from and the description it was decided on. Trial invariants
// 1 (no lost decisions), 2 (never wrongly fresh, never silently detached), 3 (confirmed means confirmed about these
// cells) and 4 (unknown data survives, unknown meaning blocks).

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accept, type AcceptOptions } from "../../src/core/dataDescription/accept.js";
import { keepsUnknownTable, type DerivedFrom, type Rebuilt } from "../../src/core/dataDescription/acceptEdit.js";
import { confirm } from "../../src/core/dataDescription/confirm.js";
import {
  AcceptRefusedError,
  DataChangedError,
  DescriptionConflictError,
  DescriptionsReadOnlyError,
  FilesChangedError,
  FilesUnavailableError,
  InvalidDescriptionError,
} from "../../src/core/dataDescription/errors.js";
import { isRandomUuid } from "../../src/core/dataDescription/guards.js";
import { importData } from "../../src/core/dataDescription/importData.js";
import { readFiles } from "../../src/core/dataDescription/readFiles.js";
import { readVerified } from "../../src/core/dataDescription/readVerified.js";
import { VERIFY_MAX_BYTES, type DataDescription, type DataPart, type DataRef } from "../../src/core/dataDescription/types.js";
import type { WriteIf } from "../../src/core/dataDescription/writeIf.js";
import { PART_ID, SALES_CSV, draft, imported, refusesUnchanged, stored, writableFiles } from "./dataDescriptions.js";

type Files = ReturnType<typeof writableFiles>;

const KEY = "data/sales.csv.gcmeta.json";
const PRIMARY = "data/sales.csv";
const RATES = "data/rates.csv";
const NEW_CSV = `${SALES_CSV}Mar,200\n`;
const REPORT_CSV = "total\n250\n";

/** The rebuilt reading a caller would derive from `description` unchanged: what `accept` sets, copied from it. */
function rebuiltOf(description: DataDescription): Rebuilt {
  const members = (description.members ?? []).map(({ describes, ...member }) => (assert.ok(describes), member));
  return structuredClone({
    format: description.format,
    ...(members.length > 0 ? { members } : {}),
    ...(description.parts === undefined ? {} : { parts: description.parts }),
    ...(description.extensions === undefined ? {} : { extensions: description.extensions }),
    ...(description.requires === undefined ? {} : { requires: description.requires }),
  });
}

/** The snapshots `readFiles` gives for the primary and `names`, as `accept` wants them. */
async function derivedOf(files: Files, ref: DataRef, names: string[] = []): Promise<DerivedFrom> {
  const read = await readFiles(files, ref, names);
  return { describes: read.primary.snapshot, members: [...read.members].map(([name, file]) => ({ name, describes: file.snapshot })) };
}

const firstPart = (description: DataDescription): DataPart => {
  const part = description.parts?.[0];
  assert.ok(part !== undefined);
  return part;
};

const tableOf = (part: DataPart): Record<string, unknown> => {
  const table = part.extensions["table@1"];
  assert.ok(typeof table === "object" && table !== null && !Array.isArray(table));
  return { ...table };
};

/** `description` with its first part replaced by `change(part)`. */
const withFirstPart = (description: DataDescription, change: (part: DataPart) => DataPart): DataDescription => ({
  ...description,
  parts: [change(firstPart(description)), ...(description.parts ?? []).slice(1)],
});

/** Stores `description` at the sales key; returns the token to accept against. */
async function storeDescription(files: Files, ref: DataRef, description: unknown): Promise<string> {
  files.store.set(KEY, JSON.stringify(description));
  return (await readVerified(files, ref)).token ?? "";
}

/** Sales and a report derived from its current reading, each with the token to accept it against. */
async function salesAndReport(): Promise<{ files: Files; token: string; ref: DataRef; report: { ref: DataRef; token: string } }> {
  const { files, token, ref } = await imported();
  const sales = await stored(files, ref);
  const inputs = [{ ref, describes: sales.describes, interpretation: sales.interpretation }];
  const report = await importData(files, "artifacts/data", "report.csv", new TextEncoder().encode(REPORT_CSV), await draft({ inputs }));
  return { files, token, ref, report };
}

/** Imported sales whose primary then changed to `NEW_CSV`: the usual case for `accept`. */
async function changedSales(): Promise<{ files: Files; token: string; ref: DataRef; description: DataDescription }> {
  const { files, token, ref } = await imported();
  const description = await stored(files, ref);
  files.store.set(PRIMARY, NEW_CSV);
  return { files, token, ref, description };
}

const refusedFor =
  (pattern: RegExp) =>
  (error: unknown): boolean => {
    assert.ok(error instanceof AcceptRefusedError);
    assert.match(error.reason, pattern);
    return true;
  };

/** Asserts that accepting `rebuilt` on the changed sales is refused for `pattern`, writing nothing. */
async function refusesRebuilt(change: (description: DataDescription) => unknown, pattern: RegExp, options?: AcceptOptions): Promise<void> {
  const { files, ref, description } = await changedSales();
  const token = await storeDescription(files, ref, change(description));
  const rebuilt = rebuiltOf(description);
  await refusesUnchanged(files, async () => accept(files, ref, token, rebuilt, await derivedOf(files, ref), options), refusedFor(pattern));
}

/** Asserts that removing the first part, after `change` gave it unknown content, is refused. */
const refusesRemovedPart = async (change: (description: DataDescription) => unknown): Promise<void> => {
  const { files, ref, description } = await changedSales();
  const token = await storeDescription(files, ref, change(description));
  await refusesUnchanged(
    files,
    async () => accept(files, ref, token, { ...rebuiltOf(description), parts: [] }, await derivedOf(files, ref)),
    refusedFor(/would be removed/),
  );
};

describe("readFiles: the bytes a rebuilt reading is derived from", () => {
  it("returns the primary and each named member with their snapshots, reading each file once", async () => {
    const { files, ref } = await imported();
    files.store.set(RATES, "rate\n1\n");
    const reads: string[] = [];
    const counting = { ...files, readBytes: async (key: string) => (reads.push(key), files.readBytes(key)) };
    const read = await readFiles(counting, ref, ["rates.csv"]);
    assert.deepEqual([read.primary.path, read.primary.snapshot], [ref.path, (await stored(files, ref)).describes]);
    assert.deepEqual([...read.members.keys()], ["rates.csv"]);
    assert.equal(new TextDecoder().decode(read.members.get("rates.csv")?.bytes), "rate\n1\n");
    assert.deepEqual(reads.sort(), [RATES, PRIMARY]);
  });

  it("names every file it could not read: absent, too large to verify, or unreadable", async () => {
    const { files, ref } = await imported();
    files.store.set("data/big.bin", "x");
    files.store.set("data/broken.bin", "x");
    const host = {
      ...files,
      stat: async (key: string) => (key === "data/big.bin" ? { mtimeMs: 0, size: VERIFY_MAX_BYTES + 1 } : files.stat(key)),
      readBytes: async (key: string) => (key === "data/broken.bin" ? Promise.reject(new Error("EIO")) : files.readBytes(key)),
    };
    await assert.rejects(readFiles(host, ref, ["gone.csv", "big.bin", "broken.bin"]), (error: unknown) => {
      assert.ok(error instanceof FilesUnavailableError);
      assert.deepEqual(error.paths, ["artifacts/data/gone.csv", "artifacts/data/big.bin", "artifacts/data/broken.bin"]);
      return true;
    });
  });

  it("refuses a name that is not a member name, or one given twice, and a malformed ref", async () => {
    const { files, ref } = await imported();
    const names = [["../x.csv"], ["sales.csv"], ["x.csv.gcmeta.json"], ["a.csv", "a.csv"], ["/abs.csv"]];
    await Promise.all(names.map((list) => assert.rejects(readFiles(files, ref, list), TypeError, JSON.stringify(list))));
    await assert.rejects(readFiles(files, { id: ref.id, path: "data/sales.csv" }, []), TypeError);
  });
});

describe("accept: a rebuilt reading replaces the stored one", () => {
  it("sets the new snapshot and a new interpretation, after which the dataset is fresh", async () => {
    const { files, token, ref, description } = await changedSales();
    assert.equal((await readVerified(files, ref)).result.state, "stale");
    const result = await accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref));
    const after = await readVerified(files, ref);
    assert.deepEqual([after.result.state, after.token], ["fresh", result.token]);
    assert.ok(after.description !== null && isRandomUuid(after.description.interpretation));
    assert.notEqual(after.description.interpretation, description.interpretation);
    assert.deepEqual(after.description.describes, (await derivedOf(files, ref)).describes);
  });

  it("gives a new interpretation even when nothing changed, so a report made from the old one goes stale", async () => {
    const { files, token, ref } = await imported();
    const sales = await stored(files, ref);
    const inputs = [{ ref, describes: sales.describes, interpretation: sales.interpretation }];
    const report = await importData(files, "artifacts/data", "report.csv", new TextEncoder().encode(REPORT_CSV), await draft({ inputs }));
    await accept(files, ref, token, rebuiltOf(sales), await derivedOf(files, ref));
    assert.equal((await readVerified(files, ref)).result.state, "fresh");
    assert.deepEqual((await readVerified(files, report.ref)).result.changedInputs, [ref.path]);
  });

  it("adds, replaces and removes members, each verified", async () => {
    const { files, token, ref, description } = await changedSales();
    files.store.set(RATES, "rate\n1\n");
    const rebuilt = { ...rebuiltOf(description), members: [{ name: "rates.csv", role: "rates" }] };
    const added = await accept(files, ref, token, rebuilt, await derivedOf(files, ref, ["rates.csv"]));
    assert.deepEqual(
      (await stored(files, ref)).members?.map((member) => member.name),
      ["rates.csv"],
    );
    files.store.delete(RATES);
    assert.equal((await readVerified(files, ref)).result.state, "missing");
    await accept(files, ref, added.token, rebuiltOf(description), await derivedOf(files, ref));
    const after = await readVerified(files, ref);
    assert.deepEqual([after.result.state, after.description?.members], ["fresh", undefined]);
  });

  it("clears every confirmation it writes, on the table and its fields", async () => {
    const { files, token, ref } = await imported();
    const confirmed = await confirm(files, ref, token, { parts: [{ part: PART_ID, settings: ["headerRows"], fields: [{ column: "B", confirm: ["unit"] }] }] });
    const description = await stored(files, ref);
    files.store.set(PRIMARY, NEW_CSV);
    await accept(files, ref, confirmed.token, rebuiltOf(description), await derivedOf(files, ref));
    const table = tableOf(firstPart(await stored(files, ref)));
    assert.equal(table["confirmed"], undefined);
    assert.ok(Array.isArray(table["fields"]) && table["fields"].every((field) => !("confirmed" in field)));
  });

  it("keeps inputs on a fresh derived dataset whose files are unchanged, as for a header-row correction", async () => {
    const { files, report } = await salesAndReport();
    const description = await stored(files, report.ref);
    const rebuilt = rebuiltOf(withFirstPart(description, (part) => ({ ...part, extensions: { "table@1": { ...tableOf(part), headerRows: 0 } } })));
    await accept(files, report.ref, report.token, rebuilt, await derivedOf(files, report.ref), { answer: true });
    const after = await readVerified(files, report.ref);
    assert.deepEqual([after.result.state, after.description?.inputs], ["fresh", description.inputs]);
  });

  it("refuses a derived dataset whose bytes changed unless the user detaches it, which removes its inputs", async () => {
    const { files, report } = await salesAndReport();
    const description = await stored(files, report.ref);
    files.store.set("data/report.csv", "total\n300\n");
    const derivedFrom = await derivedOf(files, report.ref);
    await refusesUnchanged(files, () => accept(files, report.ref, report.token, rebuiltOf(description), derivedFrom), refusedFor(/detachInputs/));
    await accept(files, report.ref, report.token, rebuiltOf(description), derivedFrom, { detachInputs: true });
    const after = await readVerified(files, report.ref);
    assert.deepEqual([after.result.state, after.description?.inputs], ["fresh", undefined]);
  });

  it("refuses a derived dataset whose input changed unless detached, though its own files are unchanged", async () => {
    const { files, ref, token, report } = await salesAndReport();
    await confirm(files, ref, token, { parts: [{ part: PART_ID, fields: [{ column: "B", set: { unit: "USD" } }] }] });
    const description = await stored(files, report.ref);
    assert.equal((await readVerified(files, report.ref)).result.state, "stale");
    const run = async (): Promise<unknown> => accept(files, report.ref, report.token, rebuiltOf(description), await derivedOf(files, report.ref));
    await refusesUnchanged(files, run, refusedFor(/detachInputs/));
  });
});

describe("accept: what the rebuilt reading does not own is kept", () => {
  it("keeps a kept part's other extensions, annotations and properties, and the rebuilt part's own win", async () => {
    const { files, ref, description } = await changedSales();
    const part = firstPart(description);
    const extra = { ...part, extensions: { ...part.extensions, "@a/x:k@1": { n: 1 } }, annotations: { "@a/x:note@1": "a" }, future: 1 };
    const token = await storeDescription(files, ref, { ...description, parts: [extra] });
    const rebuilt = rebuiltOf(withFirstPart(description, (part) => ({ ...part, annotations: { "@a/x:other@1": "b" } })));
    await accept(files, ref, token, rebuilt, await derivedOf(files, ref));
    const kept: Record<string, unknown> = { ...firstPart(await stored(files, ref)) };
    assert.deepEqual(Object.keys(firstPart(await stored(files, ref)).extensions).sort(), ["@a/x:k@1", "table@1"]);
    assert.deepEqual([kept["annotations"], kept["future"]], [{ "@a/x:note@1": "a", "@a/x:other@1": "b" }, 1]);
  });

  it("takes the table reading only from the rebuilt part, never carrying the stored one onto new bytes", async () => {
    const { files, token, ref, description } = await changedSales();
    const rebuilt = rebuiltOf(withFirstPart(description, (part) => ({ ...part, extensions: { "table@1": { ...tableOf(part), range: "A1:B4" } } })));
    await accept(files, ref, token, rebuilt, await derivedOf(files, ref));
    assert.equal(tableOf(firstPart(await stored(files, ref)))["range"], "A1:B4");
  });

  it("leaves a kept part without a table reading when the rebuilt part has none", async () => {
    const { files, token, ref, description } = await changedSales();
    await accept(files, ref, token, rebuiltOf(withFirstPart(description, (part) => ({ ...part, extensions: {} }))), await derivedOf(files, ref));
    assert.deepEqual(firstPart(await stored(files, ref)).extensions, {});
  });

  it("keeps the dataset's unknown properties, dataset-wide extensions and notes; a kept member keeps its own", async () => {
    const { files, ref, description } = await changedSales();
    files.store.set(RATES, "rate\n1\n");
    const rates = { name: "rates.csv", role: "rates", describes: (await derivedOf(files, ref, ["rates.csv"])).members[0]?.describes, future: 2 };
    const notes = [{ text: "n", source: "user", at: "2026-12-29T00:00:00Z" }];
    const token = await storeDescription(files, ref, { ...description, members: [rates], extensions: { "@a/x:k@1": 1 }, notes, future: 3 });
    await accept(files, ref, token, { ...rebuiltOf(description), members: [{ name: "rates.csv", role: "rates" }] }, await derivedOf(files, ref, ["rates.csv"]));
    const after: Record<string, unknown> = { ...(await stored(files, ref)) };
    assert.deepEqual([after["extensions"], after["notes"], after["future"]], [{ "@a/x:k@1": 1 }, notes, 3]);
    assert.deepEqual(after["members"], [rates]);
  });
});

describe("accept: unknown content is not lost without a decision", () => {
  it("refuses removing a part that carries an extension, an annotation or a property it does not know", async () => {
    const extended = (description: DataDescription): DataDescription =>
      withFirstPart(description, (part) => ({ ...part, extensions: { ...part.extensions, "@a/x:k@1": 1 } }));
    const annotated = (description: DataDescription): DataDescription => withFirstPart(description, (part) => ({ ...part, annotations: { "@a/x:k@1": 1 } }));
    await Promise.all([extended, annotated].map((change) => refusesRemovedPart(change)));
    await refusesRemovedPart((description) => ({ ...description, parts: [{ ...firstPart(description), future: 1 }] }));
  });

  it("removes a part that carries only what it knows", async () => {
    const { files, token, ref, description } = await changedSales();
    await accept(files, ref, token, { ...rebuiltOf(description), parts: [] }, await derivedOf(files, ref));
    assert.deepEqual((await stored(files, ref)).parts, []);
  });

  it("refuses losing an unknown property of the table, its CSV dialect, a field or an exclusion", async () => {
    const changes: ((table: Record<string, unknown>) => Record<string, unknown>)[] = [
      (table) => ({ ...table, future: 1 }),
      (table) => ({ ...table, csv: { delimiter: ",", future: 1 } }),
      (table) => ({
        ...table,
        fields: [
          { column: "A", role: "label", future: 1 },
          { column: "B", role: "value" },
        ],
      }),
      (table) => ({ ...table, exclude: [{ range: "A3:B3", reason: "total", source: "user", future: 1 }] }),
    ];
    await changes.reduce(async (done, change) => {
      await done;
      await refusesRebuilt(
        (description) => withFirstPart(description, (part) => ({ ...part, extensions: { "table@1": change(tableOf(part)) } })),
        /would lose table@1 content/,
      );
    }, Promise.resolve());
  });

  it("accepts a field's unknown properties carried onto a rebuilt field, whichever column it now reads", async () => {
    const { files, ref, description } = await changedSales();
    const fields = [
      { column: "A", role: "label", future: 1 },
      { column: "B", role: "value" },
    ];
    const token = await storeDescription(
      files,
      ref,
      withFirstPart(description, (part) => ({ ...part, extensions: { "table@1": { ...tableOf(part), fields } } })),
    );
    const moved = [{ column: "B", role: "label", future: 1 }];
    await accept(
      files,
      ref,
      token,
      rebuiltOf(withFirstPart(description, (part) => ({ ...part, extensions: { "table@1": { ...tableOf(part), fields: moved } } }))),
      await derivedOf(files, ref),
    );
    assert.deepEqual(tableOf(firstPart(await stored(files, ref)))["fields"], moved);
  });

  it("refuses removing a member with an unknown property, and losing unknown content of the dataset-wide table", async () => {
    const { files, ref, description } = await changedSales();
    files.store.set(RATES, "rate\n1\n");
    const rates = { name: "rates.csv", role: "rates", describes: (await derivedOf(files, ref, ["rates.csv"])).members[0]?.describes, future: 2 };
    const token = await storeDescription(files, ref, { ...description, members: [rates] });
    await refusesUnchanged(files, async () => accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref)), refusedFor(/member rates.csv/));
    const table = { range: "A1:B3", headerRows: 1, csv: { delimiter: "," }, fields: [], future: 1 };
    const wide = await storeDescription(files, ref, { ...description, extensions: { "table@1": table } });
    await refusesUnchanged(files, async () => accept(files, ref, wide, rebuiltOf(description), await derivedOf(files, ref)), refusedFor(/dataset-wide/));
  });
});

describe("accept: refusals write nothing", () => {
  it("refuses an old token, and a writer that got there first", async () => {
    const { files, token, ref, description } = await changedSales();
    const derivedFrom = await derivedOf(files, ref);
    await refusesUnchanged(files, () => accept(files, ref, "0".repeat(64), rebuiltOf(description), derivedFrom), DescriptionConflictError);
    const writeIf: WriteIf = async (rel, content, expect) => (files.store.set(KEY, files.store.get(KEY) + " "), files.writeIf(rel, content, expect));
    await assert.rejects(accept({ ...files, writeIf }, ref, token, rebuiltOf(description), derivedFrom), DescriptionConflictError);
    assert.equal((await stored(files, ref)).interpretation, description.interpretation);
  });

  it("refuses files that changed since the reading was derived from them, or that cannot be read", async () => {
    const { files, token, ref, description } = await changedSales();
    const derivedFrom = await derivedOf(files, ref);
    files.store.set(PRIMARY, `${NEW_CSV}Apr,1\n`);
    await refusesUnchanged(
      files,
      () => accept(files, ref, token, rebuiltOf(description), derivedFrom),
      (error: unknown) => error instanceof FilesChangedError && error.paths[0] === ref.path,
    );
    const rebuilt = { ...rebuiltOf(description), members: [{ name: "gone.csv", role: "r" }] };
    const withGone = { ...derivedFrom, members: [{ name: "gone.csv", describes: derivedFrom.describes }] };
    await refusesUnchanged(files, () => accept(files, ref, token, rebuilt, withGone), FilesUnavailableError);
  });

  it("refuses an answer on data that is not fresh, or derived from other files than the description lists", async () => {
    const { files, token, ref, description } = await changedSales();
    const derivedFrom = await derivedOf(files, ref);
    await refusesUnchanged(files, () => accept(files, ref, token, rebuiltOf(description), derivedFrom, { answer: true }), DataChangedError);
    const fresh = await imported();
    files.store.set(RATES, "x");
    const rebuilt = { ...rebuiltOf(description), members: [{ name: "rates.csv", role: "r" }] };
    const run = async (): Promise<unknown> =>
      accept(fresh.files, fresh.ref, fresh.token, rebuilt, await derivedOf(files, ref, ["rates.csv"]), { answer: true });
    await refusesUnchanged(fresh.files, run, TypeError);
  });

  it("refuses an unknown required extension, stored or rebuilt, at the dataset or a part", async () => {
    const unknown = ["table@1", "@a/x:p@1"];
    await refusesRebuilt((description) => ({ ...description, requires: unknown }), /requires @a\/x:p@1/);
    await refusesRebuilt((description) => withFirstPart(description, (part) => ({ ...part, requires: unknown })), /requires @a\/x:p@1/);
    const { files, token, ref, description } = await changedSales();
    const run = async (): Promise<unknown> => accept(files, ref, token, { ...rebuiltOf(description), requires: unknown }, await derivedOf(files, ref));
    await refusesUnchanged(files, run, refusedFor(/requires @a\/x:p@1/));
  });

  it("refuses a reading whose cells cannot be checked yet: one naming a sheet, or on a file other than CSV", async () => {
    const { files, token, ref, description } = await changedSales();
    const derivedFrom = await derivedOf(files, ref);
    const named = rebuiltOf(withFirstPart(description, (part) => ({ ...part, extensions: { "table@1": { ...tableOf(part), sheet: "Sales" } } })));
    await refusesUnchanged(files, () => accept(files, ref, token, named, derivedFrom), refusedFor(/cannot be checked yet/));
    const { csv, ...workbook } = tableOf(firstPart(description));
    assert.ok(csv);
    const xlsx = rebuiltOf(
      withFirstPart({ ...description, format: "application/vnd.ms-excel" }, (part) => ({
        ...part,
        extensions: { "table@1": { ...workbook, sheet: "Sales" } },
      })),
    );
    await refusesUnchanged(files, () => accept(files, ref, token, xlsx, derivedFrom), refusedFor(/cannot be checked yet/));
  });

  it("refuses an invalid or oversized description, a read-only host, and a malformed rebuilt reading", async () => {
    const { files, token, ref, description } = await changedSales();
    const derivedFrom = await derivedOf(files, ref);
    await refusesUnchanged(files, () => accept({ ...files, writeIf: undefined }, ref, token, rebuiltOf(description), derivedFrom), DescriptionsReadOnlyError);
    const bad = rebuiltOf(withFirstPart(description, (part) => ({ ...part, extensions: { "table@1": { ...tableOf(part), headerRows: -1 } } })));
    await refusesUnchanged(files, () => accept(files, ref, token, bad, derivedFrom), /Invalid rebuilt reading/);
    await refusesUnchanged(
      files,
      () => accept(files, ref, token, rebuiltOf(description), { ...derivedFrom, members: [{ name: "x.csv", describes: derivedFrom.describes }] }),
      /exactly the members/,
    );
    const invalid = await storeDescription(files, ref, { ...description, format: "" });
    await refusesUnchanged(files, () => accept(files, ref, invalid, rebuiltOf(description), derivedFrom), InvalidDescriptionError);
    const huge = { ...files, stat: async (key: string) => (key === KEY ? { mtimeMs: 0, size: VERIFY_MAX_BYTES + 1 } : files.stat(key)) };
    await refusesUnchanged(files, () => accept(huge, ref, invalid, rebuiltOf(description), derivedFrom), DataChangedError);
  });

  it("works on copies of its arguments, taken before any await", async () => {
    const { files, token, ref, description } = await changedSales();
    const rebuilt = rebuiltOf(description);
    const derivedFrom = await derivedOf(files, ref);
    const pending = accept(files, ref, token, rebuilt, derivedFrom);
    rebuilt.format = "text/plain";
    derivedFrom.describes = { sha256: "0".repeat(64), bytes: 0 };
    await pending;
    assert.equal((await readVerified(files, ref)).result.state, "fresh");
  });
});

describe("keepsUnknownTable: nothing a table holds beyond table@1 is lost", () => {
  it("compares the table, its dialect, fields and exclusions, and ignores what table@1 defines", () => {
    const table = { range: "A1:B3", headerRows: 1, csv: { delimiter: "," }, fields: [{ column: "A", role: "label" }] };
    assert.equal(keepsUnknownTable(table, { ...table, range: "A1:B9", fields: [] }), true);
    assert.equal(keepsUnknownTable({ ...table, x: { a: 1 } }, { ...table, x: { a: 2 } }), false);
    assert.equal(keepsUnknownTable({ ...table, x: { a: 1 } }, { ...table, x: { a: 1 } }), true);
    assert.equal(keepsUnknownTable({ ...table, csv: { delimiter: ",", x: 1 } }, table), false);
    assert.equal(
      keepsUnknownTable(
        { ...table, fields: [{ column: "A", role: "l", x: 1, y: 2 }] },
        {
          ...table,
          fields: [
            { column: "C", role: "l", x: 1 },
            { column: "D", role: "l", y: 2 },
          ],
        },
      ),
      false,
    );
    assert.equal(keepsUnknownTable(undefined, undefined), true);
    assert.equal(keepsUnknownTable({ ...table, x: 1 }, undefined), false);
  });
});
