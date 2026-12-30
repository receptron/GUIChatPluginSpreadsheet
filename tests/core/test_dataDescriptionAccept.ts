// `readFiles` and `accept` (Revision 25, §5 lines 71–74 and 85): a reading rebuilt from the bytes replaces the
// stored one, only against the files it was derived from and the description it was decided on. Trial invariants
// 1 (no lost decisions), 2 (never wrongly fresh, never silently detached), 3 (confirmed means confirmed about these
// cells) and 4 (unknown data survives, unknown meaning blocks).

import type { DataRef } from "gui-chat-protocol";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { accept, type AcceptOptions } from "../../src/core/dataDescription/accept.js";
import { keepsUnknownTable, type DerivedFrom, type Rebuilt } from "../../src/core/dataDescription/acceptEdit.js";
import { isRecord, MAX_JSON_DEPTH, sameValue } from "../../src/core/dataDescription/checks.js";
import { confirm } from "../../src/core/dataDescription/confirm.js";
import type { ConfirmChange, PartSetting } from "../../src/core/dataDescription/confirmEdit.js";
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
import { descriptionKey } from "../../src/core/dataDescription/paths.js";
import { importData } from "../../src/core/dataDescription/importData.js";
import { readFiles } from "../../src/core/dataDescription/readFiles.js";
import { readVerified } from "../../src/core/dataDescription/readVerified.js";
import { DataMovedError, VERIFY_MAX_BYTES, type DataDescription, type DataPart, type Input } from "../../src/core/dataDescription/types.js";
import type { WriteIf } from "../../src/core/dataDescription/writeIf.js";
import { PART_ID, SALES_CSV, draft, imported, importedWithOverflow, refusedAsNonFinite, refusesUnchanged, stored, writableFiles } from "./dataDescriptions.js";

type Files = ReturnType<typeof writableFiles>;

const KEY = "data/sales.csv.gcmeta.json";
const PRIMARY = "data/sales.csv";
const RATES = "data/rates.csv";
const NEW_CSV = `${SALES_CSV}Mar,200\n`;
const REPORT_CSV = "total\n250\n";
const WIDE_TABLE = { range: "A1:B3", headerRows: 1, csv: { delimiter: "\t" }, fields: [] };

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

/** The snapshots `readFiles` gives for the primary and `names`, as `accept` wants them, with the members dropped as seen. */
async function derivedOf(files: Files, ref: DataRef, names: string[] = [], discarded: DerivedFrom["discarded"] = []): Promise<DerivedFrom> {
  const read = await readFiles(files, ref, names);
  return { describes: read.primary.snapshot, members: [...read.members].map(([name, file]) => ({ name, describes: file.snapshot })), discarded };
}

const HEADER_ANSWER: AcceptOptions = { answer: { parts: [{ part: PART_ID, settings: ["headerRows"] }] } };
const SHA256_HEX_CHARS = 64;
const OTHER_SNAPSHOT = { sha256: "0".repeat(SHA256_HEX_CHARS), bytes: 0 };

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
  files.store.set(descriptionKey(ref.path), JSON.stringify(description));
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
async function refusesRebuilt(change: (description: DataDescription) => unknown, pattern: RegExp): Promise<void> {
  const { files, ref, description } = await changedSales();
  const token = await storeDescription(files, ref, change(description));
  const rebuilt = rebuiltOf(description);
  await refusesUnchanged(files, async () => accept(files, ref, token, rebuilt, await derivedOf(files, ref)), refusedFor(pattern));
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

/** A field reading `column`, with whatever else it holds. */
const field = (column: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ column, role: "l", ...extra });

const withTable = (part: DataPart, table: Record<string, unknown>): DataPart => ({ ...part, extensions: { "table@1": table } });

const LOSING_TABLES: ((table: Record<string, unknown>) => Record<string, unknown>)[] = [
  (table) => ({ ...table, future: 1 }),
  (table) => ({ ...table, csv: { delimiter: ",", future: 1 } }),
  (table) => ({ ...table, fields: [field("A", { future: 1 }), field("B")] }),
  (table) => ({ ...table, exclude: [{ range: "A3:B3", reason: "total", source: "user", future: 1 }] }),
];

const BASE_TABLE = { range: "A1:B3", headerRows: 1, csv: { delimiter: "," } };
const fieldsTable = (...fields: Record<string, unknown>[]): Record<string, unknown> => ({ ...BASE_TABLE, fields });

/** Stored table, rebuilt table, and whether nothing unknown is lost. */
const KEEPS_CASES: [unknown, unknown, boolean][] = [
  [fieldsTable(field("A")), { ...fieldsTable(), range: "A1:B9" }, true],
  [{ ...BASE_TABLE, x: { a: 1 } }, { ...BASE_TABLE, x: { a: 2 } }, false],
  [{ ...BASE_TABLE, x: { a: 1 } }, { ...BASE_TABLE, x: { a: 1 } }, true],
  [{ ...BASE_TABLE, csv: { delimiter: ",", x: 1 } }, BASE_TABLE, false],
  [fieldsTable(field("A", { x: 1, y: 2 })), fieldsTable(field("C", { x: 1 }), field("D", { y: 2 })), false],
  [fieldsTable(field("A", { x: 1 }), field("B", { x: 1 })), fieldsTable(field("B", { x: 1 })), false],
  [fieldsTable(field("A", { x: 1 }), field("B", { x: 1 })), fieldsTable(field("A", { x: 1 }), field("C", { x: 1 })), true],
  [fieldsTable(field("A", { x: 1 }), field("B", { x: 1, y: 2 })), fieldsTable(field("C", { x: 1, y: 2 }), field("D", { x: 1 })), true],
  [undefined, undefined, true],
  [{ ...BASE_TABLE, x: 1 }, undefined, false],
];

/** `description`'s reading rebuilt with no header row: a structural answer's change. */
const correctedHeader = (description: DataDescription): Rebuilt =>
  rebuiltOf(withFirstPart(description, (part) => withTable(part, { ...tableOf(part), headerRows: 0 })));

/** Asserts that accepting `rebuiltFor(description)` on the changed sales is refused for `pattern`, writing nothing. */
async function refusesRebuiltAs(rebuiltFor: (description: DataDescription) => Rebuilt, pattern: RegExp): Promise<void> {
  const { files, token, ref, description } = await changedSales();
  await refusesUnchanged(files, async () => accept(files, ref, token, rebuiltFor(description), await derivedOf(files, ref)), refusedFor(pattern));
}

type TestCase = [name: string, run: () => void | Promise<void>];

/** A suite as a list of cases, so no callback grows with the number of tests. */
const describeCases = (title: string, cases: TestCase[]): void => {
  describe(title, () => cases.forEach(([name, run]) => it(name, run)));
};

describeCases("readFiles: the bytes a rebuilt reading is derived from", [
  [
    "checks the description, then returns the primary and each named member with their snapshots, reading each file once",
    async () => {
      const { files, ref } = await imported();
      files.store.set(RATES, "rate\n1\n");
      const reads: string[] = [];
      const counting = { ...files, readBytes: async (key: string) => (reads.push(key), files.readBytes(key)) };
      const read = await readFiles(counting, ref, ["rates.csv"]);
      assert.equal(new TextDecoder().decode(read.primary.bytes), SALES_CSV);
      assert.deepEqual([read.primary.path, read.primary.snapshot], [ref.path, (await stored(files, ref)).describes]);
      assert.deepEqual([...read.members.keys()], ["rates.csv"]);
      assert.equal(new TextDecoder().decode(read.members.get("rates.csv")?.bytes), "rate\n1\n");
      assert.deepEqual(reads.sort(), [RATES, PRIMARY, KEY]);
    },
  ],

  [
    "names every file it could not read: absent, too large to verify, or unreadable",
    async () => {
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
    },
  ],

  [
    "refuses a name that is not a member name, or one given twice, and a malformed ref",
    async () => {
      const { files, ref } = await imported();
      const names = [["../x.csv"], ["sales.csv"], ["x.csv.gcmeta.json"], ["a.csv", "a.csv"], ["/abs.csv"]];
      await Promise.all(names.map((list) => assert.rejects(readFiles(files, ref, list), TypeError, JSON.stringify(list))));
      await assert.rejects(readFiles(files, { id: ref.id, path: "data/sales.csv" }, []), TypeError);
      const untyped = async (): Promise<unknown> => Reflect.apply(readFiles, undefined, [files, ref, [undefined]]);
      files.store.set("data/undefined", "x");
      await assert.rejects(untyped(), TypeError);
    },
  ],

  [
    "gives each member its own bytes and snapshot",
    async () => {
      const { files, ref } = await imported();
      files.store.set(RATES, "rate\n1\n");
      files.store.set("data/notes.csv", "n\n22\n");
      const read = await readFiles(files, ref, ["rates.csv", "notes.csv"]);
      const decoded = [...read.members].map(([name, file]) => [name, file.path, new TextDecoder().decode(file.bytes), file.snapshot.bytes]);
      assert.deepEqual(decoded, [
        ["rates.csv", "artifacts/data/rates.csv", "rate\n1\n", "rate\n1\n".length],
        ["notes.csv", "artifacts/data/notes.csv", "n\n22\n", "n\n22\n".length],
      ]);
    },
  ],
]);

describeCases("accept: a rebuilt reading replaces the stored one", [
  [
    "sets the new snapshot and a new interpretation, after which the dataset is fresh",
    async () => {
      const { files, token, ref, description } = await changedSales();
      assert.equal((await readVerified(files, ref)).result.state, "stale");
      const result = await accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref));
      const after = await readVerified(files, ref);
      assert.deepEqual([after.result.state, after.token], ["fresh", result.token]);
      assert.ok(after.description !== null && isRandomUuid(after.description.interpretation));
      assert.notEqual(after.description.interpretation, description.interpretation);
      assert.deepEqual(after.description.describes, (await derivedOf(files, ref)).describes);
    },
  ],

  [
    "gives a new interpretation even when nothing changed, so a report made from the old one goes stale",
    async () => {
      const { files, token, ref, report } = await salesAndReport();
      const sales = await stored(files, ref);
      await accept(files, ref, token, rebuiltOf(sales), await derivedOf(files, ref));
      assert.equal((await readVerified(files, ref)).result.state, "fresh");
      assert.deepEqual((await readVerified(files, report.ref)).result.changedInputs, [ref.path]);
    },
  ],

  [
    "adds and removes members, each verified",
    async () => {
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
      await accept(files, ref, added.token, rebuiltOf(description), await derivedOf(files, ref, [], [{ name: "rates.csv", describes: null }]));
      const after = await readVerified(files, ref);
      assert.deepEqual([after.result.state, after.description?.members], ["fresh", undefined]);
    },
  ],

  [
    "clears every confirmation it writes, on the table and its fields",
    async () => {
      const { files, token, ref } = await imported();
      const confirmed = await confirm(files, ref, token, {
        parts: [{ part: PART_ID, settings: ["headerRows"], fields: [{ column: "B", confirm: ["unit"] }] }],
      });
      const description = await stored(files, ref);
      files.store.set(PRIMARY, NEW_CSV);
      await accept(files, ref, confirmed.token, rebuiltOf(description), await derivedOf(files, ref));
      const table = tableOf(firstPart(await stored(files, ref)));
      assert.equal(table["confirmed"], undefined);
      assert.ok(Array.isArray(table["fields"]) && table["fields"].every((field) => !("confirmed" in field)));
    },
  ],

  [
    "keeps inputs on a fresh derived dataset whose files are unchanged, as for a header-row correction",
    async () => {
      const { files, report } = await salesAndReport();
      const description = await stored(files, report.ref);
      await accept(files, report.ref, report.token, correctedHeader(description), await derivedOf(files, report.ref), HEADER_ANSWER);
      const after = await readVerified(files, report.ref);
      assert.deepEqual([after.result.state, after.description?.inputs], ["fresh", description.inputs]);
      assert.ok(after.description !== null);
      assert.deepEqual(tableOf(firstPart(after.description))["confirmed"], ["headerRows"]);
    },
  ],

  [
    "refuses a derived dataset whose bytes changed unless the user detaches it, which removes its inputs",
    async () => {
      const { files, report } = await salesAndReport();
      const description = await stored(files, report.ref);
      files.store.set("data/report.csv", "total\n300\n");
      const derivedFrom = await derivedOf(files, report.ref);
      await refusesUnchanged(files, () => accept(files, report.ref, report.token, rebuiltOf(description), derivedFrom), refusedFor(/detachInputs/));
      await accept(files, report.ref, report.token, rebuiltOf(description), derivedFrom, { detachInputs: true });
      const after = await readVerified(files, report.ref);
      assert.deepEqual([after.result.state, after.description?.inputs], ["fresh", undefined]);
    },
  ],

  [
    "refuses a derived dataset whose inputs alone changed, even detached: it is recomputed, not accepted",
    async () => {
      const { files, ref, token, report } = await salesAndReport();
      await confirm(files, ref, token, { parts: [{ part: PART_ID, fields: [{ column: "B", set: { unit: "USD" } }] }] });
      const description = await stored(files, report.ref);
      assert.equal((await readVerified(files, report.ref)).result.state, "stale");
      const run = async (detachInputs: boolean): Promise<unknown> =>
        accept(files, report.ref, report.token, rebuiltOf(description), await derivedOf(files, report.ref), { detachInputs });
      await refusesUnchanged(files, () => run(false), refusedFor(/recomputed result/));
      await refusesUnchanged(files, () => run(true), refusedFor(/recomputed result/));
    },
  ],
]);

describeCases("accept: what the rebuilt reading does not own is kept", [
  [
    "keeps a kept part's other extensions, annotations and properties, and the rebuilt part's own win",
    async () => {
      const { files, ref, description } = await changedSales();
      const part = firstPart(description);
      const extra = { ...part, extensions: { ...part.extensions, "@a/x:k@1": { n: 1 } }, annotations: { "@a/x:note@1": "a" }, future: 1 };
      const token = await storeDescription(files, ref, { ...description, parts: [extra] });
      const rebuilt = rebuiltOf(withFirstPart(description, (part) => ({ ...part, annotations: { "@a/x:other@1": "b" } })));
      await accept(files, ref, token, rebuilt, await derivedOf(files, ref));
      const kept: Record<string, unknown> = { ...firstPart(await stored(files, ref)) };
      assert.deepEqual(Object.keys(firstPart(await stored(files, ref)).extensions).sort(), ["@a/x:k@1", "table@1"]);
      assert.deepEqual([kept["annotations"], kept["future"]], [{ "@a/x:note@1": "a", "@a/x:other@1": "b" }, 1]);
    },
  ],

  [
    "takes the table reading only from the rebuilt part, never carrying the stored one onto new bytes",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const rebuilt = rebuiltOf(withFirstPart(description, (part) => ({ ...part, extensions: { "table@1": { ...tableOf(part), range: "A1:B4" } } })));
      await accept(files, ref, token, rebuilt, await derivedOf(files, ref));
      assert.equal(tableOf(firstPart(await stored(files, ref)))["range"], "A1:B4");
    },
  ],

  [
    "leaves a kept part without a table reading when the rebuilt part has none",
    async () => {
      const { files, token, ref, description } = await changedSales();
      await accept(files, ref, token, rebuiltOf(withFirstPart(description, (part) => ({ ...part, extensions: {} }))), await derivedOf(files, ref));
      assert.deepEqual(firstPart(await stored(files, ref)).extensions, {});
    },
  ],

  [
    "keeps the dataset's unknown properties, dataset-wide extensions and notes; a kept member keeps its own",
    async () => {
      const { files, ref, description } = await changedSales();
      files.store.set(RATES, "rate\n1\n");
      const rates = { name: "rates.csv", role: "rates", describes: (await derivedOf(files, ref, ["rates.csv"])).members[0]?.describes, future: 2 };
      const notes = [{ text: "n", source: "user", at: "2026-12-29T00:00:00Z" }];
      const token = await storeDescription(files, ref, { ...description, members: [rates], extensions: { "@a/x:k@1": 1 }, notes, future: 3 });
      await accept(
        files,
        ref,
        token,
        { ...rebuiltOf(description), members: [{ name: "rates.csv", role: "rates" }] },
        await derivedOf(files, ref, ["rates.csv"]),
      );
      const after: Record<string, unknown> = { ...(await stored(files, ref)) };
      assert.deepEqual([after["extensions"], after["notes"], after["future"]], [{ "@a/x:k@1": 1 }, notes, 3]);
      assert.deepEqual(after["members"], [rates]);
    },
  ],
]);

describeCases("accept: unknown content is not lost without a decision", [
  [
    "refuses removing a part that carries an extension, an annotation or a property it does not know",
    async () => {
      const extended = (description: DataDescription): DataDescription =>
        withFirstPart(description, (part) => ({ ...part, extensions: { ...part.extensions, "@a/x:k@1": 1 } }));
      const annotated = (description: DataDescription): DataDescription => withFirstPart(description, (part) => ({ ...part, annotations: { "@a/x:k@1": 1 } }));
      await Promise.all([extended, annotated].map((change) => refusesRemovedPart(change)));
      await refusesRemovedPart((description) => ({ ...description, parts: [{ ...firstPart(description), future: 1 }] }));
      await refusesRemovedPart((description) =>
        withFirstPart(description, (part) => withTable(part, { ...tableOf(part), fields: [field("A", { future: 1 })] })),
      );
    },
  ],

  [
    "removes a part that carries only what it knows",
    async () => {
      const { files, token, ref, description } = await changedSales();
      await accept(files, ref, token, { ...rebuiltOf(description), parts: [] }, await derivedOf(files, ref));
      assert.deepEqual((await stored(files, ref)).parts, []);
    },
  ],

  [
    "refuses losing an unknown property of the table, its CSV dialect, a field or an exclusion",
    async () => {
      await LOSING_TABLES.reduce(async (done, change) => {
        await done;
        await refusesRebuilt(
          (description) => withFirstPart(description, (part) => withTable(part, change(tableOf(part)))),
          /would lose table@1 content this writer does not know: dropping it needs dropUnknown/,
        );
      }, Promise.resolve());
    },
  ],

  [
    "accepts a field's unknown properties carried onto a rebuilt field, whichever column it now reads",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(
        files,
        ref,
        withFirstPart(description, (part) => withTable(part, { ...tableOf(part), fields: [field("A", { future: 1 }), field("B")] })),
      );
      const moved = [field("B", { future: 1 })];
      const rebuilt = rebuiltOf(withFirstPart(description, (part) => withTable(part, { ...tableOf(part), fields: moved })));
      await accept(files, ref, token, rebuilt, await derivedOf(files, ref));
      assert.deepEqual(tableOf(firstPart(await stored(files, ref)))["fields"], moved);
    },
  ],

  [
    "refuses removing a member with an unknown property, and losing unknown content of the dataset-wide table",
    async () => {
      const { files, ref, description } = await changedSales();
      files.store.set(RATES, "rate\n1\n");
      const rates = { name: "rates.csv", role: "rates", describes: (await derivedOf(files, ref, ["rates.csv"])).members[0]?.describes, future: 2 };
      const token = await storeDescription(files, ref, { ...description, members: [rates] });
      const dropping = async (): Promise<unknown> =>
        accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref, [], [{ name: "rates.csv", describes: rates.describes ?? null }]));
      await refusesUnchanged(files, dropping, refusedFor(/member rates.csv/));
      const table = { range: "A1:B3", headerRows: 1, csv: { delimiter: "," }, fields: [], future: 1 };
      const wide = await storeDescription(files, ref, { ...description, extensions: { "table@1": table } });
      await refusesUnchanged(files, async () => accept(files, ref, wide, rebuiltOf(description), await derivedOf(files, ref)), refusedFor(/dataset-wide/));
    },
  ],
]);

describeCases("accept: refusals write nothing", [
  [
    "refuses an old token, and a writer that got there first",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const derivedFrom = await derivedOf(files, ref);
      await refusesUnchanged(files, () => accept(files, ref, OTHER_SNAPSHOT.sha256, rebuiltOf(description), derivedFrom), DescriptionConflictError);
      const writeIf: WriteIf = async (rel, content, expect) => (files.store.set(KEY, files.store.get(KEY) + " "), files.writeIf(rel, content, expect));
      await assert.rejects(accept({ ...files, writeIf }, ref, token, rebuiltOf(description), derivedFrom), DescriptionConflictError);
      assert.equal((await stored(files, ref)).interpretation, description.interpretation);
    },
  ],

  [
    "refuses files that changed since the reading was derived from them, or that cannot be read",
    async () => {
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
    },
  ],

  [
    "refuses an answer on data that is not fresh",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const derivedFrom = await derivedOf(files, ref);
      await refusesUnchanged(files, () => accept(files, ref, token, correctedHeader(description), derivedFrom, HEADER_ANSWER), DataChangedError);
    },
  ],

  [
    "refuses an unknown required extension, stored or rebuilt, at the dataset or a part",
    async () => {
      const unknown = ["table@1", "@a/x:p@1"];
      await refusesRebuilt((description) => ({ ...description, requires: unknown }), /requires @a\/x:p@1/);
      await refusesRebuilt((description) => withFirstPart(description, (part) => ({ ...part, requires: unknown })), /requires @a\/x:p@1/);
      const { files, token, ref, description } = await changedSales();
      const run = async (): Promise<unknown> => accept(files, ref, token, { ...rebuiltOf(description), requires: unknown }, await derivedOf(files, ref));
      await refusesUnchanged(files, run, refusedFor(/requires @a\/x:p@1/));
    },
  ],

  [
    "refuses a reading whose cells cannot be checked yet: one naming a sheet, or on a file other than CSV",
    async () => {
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
    },
  ],

  [
    "refuses an invalid or oversized description, a read-only host, and a malformed rebuilt reading",
    async () => {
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
    },
  ],

  [
    "works on copies of its arguments, taken before any await",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const rebuilt = rebuiltOf(description);
      const derivedFrom = await derivedOf(files, ref);
      const pending = accept(files, ref, token, rebuilt, derivedFrom);
      rebuilt.format = "text/plain";
      derivedFrom.describes = OTHER_SNAPSHOT;
      await pending;
      assert.equal((await readVerified(files, ref)).result.state, "fresh");
    },
  ],
]);

describeCases("keepsUnknownTable: nothing a table holds beyond table@1 is lost", [
  [
    "compares the table, its dialect, fields and exclusions, ignoring what table@1 defines, one rebuilt item per stored one",
    () => {
      KEEPS_CASES.forEach(([stored, rebuilt, expected], index) => assert.equal(keepsUnknownTable(stored, rebuilt), expected, `case ${index}`));
    },
  ],
]);

/** Sales with `rates.csv` as a member, stored with its current snapshot; returns the token and that snapshot. */
async function withRates(
  files: Files,
  ref: DataRef,
  description: DataDescription,
  extra: Record<string, unknown> = {},
): Promise<{ token: string; rates: DerivedFrom["members"][number] }> {
  files.store.set(RATES, "rate\n1\n");
  const rates = (await derivedOf(files, ref, ["rates.csv"])).members[0];
  assert.ok(rates !== undefined);
  const token = await storeDescription(files, ref, { ...description, members: [{ name: "rates.csv", role: "rates", describes: rates.describes, ...extra }] });
  return { token, rates };
}

describeCases("accept: recovery follows §5 and the files the user was shown", [
  [
    "stops when an input could not be verified, even with detachInputs",
    async () => {
      const { files, report } = await salesAndReport();
      const description = await stored(files, report.ref);
      files.store.set("data/report.csv", "total\n300\n");
      files.store.delete(KEY);
      assert.deepEqual((await readVerified(files, report.ref)).result.unverifiedInputs, ["artifacts/data/sales.csv"]);
      const run = async (): Promise<unknown> =>
        accept(files, report.ref, report.token, rebuiltOf(description), await derivedOf(files, report.ref), { detachInputs: true });
      await refusesUnchanged(files, run, DataChangedError);
    },
  ],

  [
    "stops when a member of its own could not be verified, rather than drop it",
    async () => {
      const { files, ref, description } = await changedSales();
      const { token, rates } = await withRates(files, ref, description);
      const huge = { ...files, stat: async (key: string) => (key === RATES ? { mtimeMs: 0, size: VERIFY_MAX_BYTES + 1 } : files.stat(key)) };
      const run = async (): Promise<unknown> =>
        accept(huge, ref, token, rebuiltOf(description), await derivedOf(files, ref, [], [{ name: "rates.csv", describes: rates.describes }]));
      await refusesUnchanged(files, run, DataChangedError);
    },
  ],

  [
    "refuses when a member it drops is no longer as the user was shown it, or is not named as dropped",
    async () => {
      const { files, ref, description } = await changedSales();
      const { token } = await withRates(files, ref, description);
      files.store.delete(RATES);
      const shown = await derivedOf(files, ref, [], [{ name: "rates.csv", describes: null }]);
      files.store.set(RATES, "rate\n2\n");
      await refusesUnchanged(
        files,
        () => accept(files, ref, token, rebuiltOf(description), shown),
        (error: unknown) => error instanceof FilesChangedError && error.paths[0] === "artifacts/data/rates.csv",
      );
      await refusesUnchanged(files, () => accept(files, ref, token, rebuiltOf(description), { ...shown, discarded: [] }), /discarded must name exactly/);
    },
  ],

  [
    "replaces a deleted member with a differently named one in one call, and the dataset is fresh",
    async () => {
      const { files, ref, description } = await changedSales();
      const { token } = await withRates(files, ref, description);
      files.store.delete(RATES);
      files.store.set("data/new-rates.csv", "rate\n3\n");
      const rebuilt = { ...rebuiltOf(description), members: [{ name: "new-rates.csv", role: "rates" }] };
      await accept(files, ref, token, rebuilt, await derivedOf(files, ref, ["new-rates.csv"], [{ name: "rates.csv", describes: null }]));
      const after = await readVerified(files, ref);
      assert.deepEqual([after.result.state, after.description?.members?.map((member) => member.name)], ["fresh", ["new-rates.csv"]]);
    },
  ],

  [
    "refuses a member whose bytes changed after the reading was derived from it",
    async () => {
      const { files, ref, description } = await changedSales();
      const { token } = await withRates(files, ref, description);
      const derivedFrom = await derivedOf(files, ref, ["rates.csv"]);
      files.store.set(RATES, "rate\n9\n");
      const rebuilt = { ...rebuiltOf(description), members: [{ name: "rates.csv", role: "rates" }] };
      await refusesUnchanged(
        files,
        () => accept(files, ref, token, rebuilt, derivedFrom),
        (error: unknown) => error instanceof FilesChangedError && error.paths.join() === "artifacts/data/rates.csv",
      );
    },
  ],

  [
    "refuses adding a member to a fresh derived dataset unless the user detaches it",
    async () => {
      const { files, report } = await salesAndReport();
      files.store.set("data/notes.csv", "n\n1\n");
      const rebuilt = { ...rebuiltOf(await stored(files, report.ref)), members: [{ name: "notes.csv", role: "notes" }] };
      const run = async (): Promise<unknown> => accept(files, report.ref, report.token, rebuilt, await derivedOf(files, report.ref, ["notes.csv"]));
      await refusesUnchanged(files, run, refusedFor(/detachInputs/));
    },
  ],
]);

describeCases("accept: an answer, and what a kept object keeps", [
  [
    "refuses an answer that sets values, names a column or setting the rebuilt reading lacks, or brings in another file",
    async () => {
      const { files, token, ref } = await imported();
      const description = await stored(files, ref);
      const derivedFrom = await derivedOf(files, ref);
      const setting: AcceptOptions = { answer: { parts: [{ part: PART_ID, fields: [{ column: "B", set: { unit: "USD" } }] }] } };
      await refusesUnchanged(files, () => accept(files, ref, token, rebuiltOf(description), derivedFrom, setting), /only names what was answered/);
      const answers: [AcceptOptions, RegExp][] = [
        [{ answer: { parts: [{ part: PART_ID, fields: [{ column: "Z", confirm: ["unit"] }] }] } }, /does not fit the rebuilt reading/],
        [{ answer: { parts: [{ part: PART_ID, settings: ["sheet"] }] } }, /has no sheet to confirm/],
      ];
      await Promise.all(
        answers.map(([options, pattern]) =>
          refusesUnchanged(files, () => accept(files, ref, token, correctedHeader(description), derivedFrom, options), pattern),
        ),
      );
      files.store.set(RATES, "rate\n1\n");
      const rebuilt = { ...correctedHeader(description), members: [{ name: "rates.csv", role: "rates" }] };
      await refusesUnchanged(files, async () => accept(files, ref, token, rebuilt, await derivedOf(files, ref, ["rates.csv"]), HEADER_ANSWER), /already lists/);
    },
  ],

  [
    "refuses a rebuilt reading that is not plain JSON: an undefined sheet, or a Date",
    async () => {
      const { files, token, ref } = await imported();
      const description = await stored(files, ref);
      const undefinedSheet = rebuiltOf(withFirstPart(description, (part) => withTable(part, { ...tableOf(part), headerRows: 0, sheet: undefined })));
      const sheetAnswer: AcceptOptions = { answer: { parts: [{ part: PART_ID, settings: ["sheet"] }] } };
      await refusesUnchanged(files, async () => accept(files, ref, token, undefinedSheet, await derivedOf(files, ref), sheetAnswer), /plain JSON/);
      const dated = rebuiltOf(withFirstPart(description, (part) => ({ ...part, extensions: { ...part.extensions, "@a/x:k@1": new Date(0) } })));
      await refusesUnchanged(files, async () => accept(files, ref, token, dated, await derivedOf(files, ref)), /plain JSON/);
    },
  ],
  [
    "refuses a rebuilt value replacing an extension, annotation or member property it does not know; equal values pass",
    async () => {
      const { files, ref, description } = await changedSales();
      const part = firstPart(description);
      const token = await storeDescription(files, ref, {
        ...description,
        parts: [{ ...part, extensions: { ...part.extensions, "@a/x:k@1": { n: 1, future: 2 } }, annotations: { "@a/x:note@1": { a: 1 } } }],
      });
      const replacing = (extensions: Record<string, unknown>, annotations: Record<string, unknown>): Rebuilt =>
        rebuiltOf({ ...description, parts: [{ ...part, extensions: { ...part.extensions, ...extensions }, annotations }] });
      const derivedFrom = await derivedOf(files, ref);
      await refusesUnchanged(
        files,
        () => accept(files, ref, token, replacing({ "@a/x:k@1": { n: 3 } }, {}), derivedFrom),
        refusedFor(/content this writer does not know replaced/),
      );
      await refusesUnchanged(
        files,
        () => accept(files, ref, token, replacing({}, { "@a/x:note@1": { a: 2 } }), derivedFrom),
        refusedFor(/content this writer does not know replaced/),
      );
      await accept(files, ref, token, replacing({ "@a/x:k@1": { future: 2, n: 1 } }, { "@a/x:note@1": { a: 1 } }), derivedFrom);
    },
  ],

  [
    "refuses a rebuilt member replacing one of the stored member's own properties",
    async () => {
      const { files, ref, description } = await changedSales();
      const { token } = await withRates(files, ref, description, { future: 1 });
      const rebuilt = { ...rebuiltOf(description), members: [{ name: "rates.csv", role: "rates", future: 2 }] };
      await refusesUnchanged(files, async () => accept(files, ref, token, rebuilt, await derivedOf(files, ref, ["rates.csv"])), refusedFor(/member rates.csv/));
    },
  ],

  [
    "keeps what an unchanged snapshot holds besides the hash and size",
    async () => {
      const { files, ref } = await imported();
      const description = await stored(files, ref);
      const token = await storeDescription(files, ref, { ...description, describes: { ...description.describes, future: 1 } });
      await accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref));
      assert.deepEqual((await stored(files, ref)).describes, { ...description.describes, future: 1 });
    },
  ],

  [
    "takes a kept part's requires from the rebuilt part, and the dataset's from the rebuilt reading",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(
        files,
        ref,
        withFirstPart(description, (part) => ({ ...part, requires: ["table@1"] })),
      );
      const rebuilt = { ...rebuiltOf(withFirstPart(description, (part) => ({ ...part, extensions: {} }))), requires: ["table@1"] };
      await accept(files, ref, token, rebuilt, await derivedOf(files, ref));
      const after = await stored(files, ref);
      assert.deepEqual([firstPart(after).requires, after.requires], [undefined, ["table@1"]]);
    },
  ],

  [
    "refuses an unknown extension required by a rebuilt part alone",
    async () => {
      await refusesRebuiltAs((description) => rebuiltOf(withFirstPart(description, (part) => ({ ...part, requires: ["@a/x:p@1"] }))), /requires @a\/x:p@1/);
    },
  ],

  [
    "writes the rebuilt format, and clears the confirmations of a dataset-wide table too",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const wide = { ...WIDE_TABLE, confirmed: ["range"], fields: [{ column: "A", role: "label", confirmed: ["role"] }] };
      const rebuilt = { ...rebuiltOf(description), format: "text/tab-separated-values", extensions: { "table@1": wide } };
      await accept(files, ref, token, rebuilt, await derivedOf(files, ref));
      const after = await stored(files, ref);
      assert.equal(after.format, "text/tab-separated-values");
      assert.deepEqual(after.extensions?.["table@1"], { ...WIDE_TABLE, fields: [{ column: "A", role: "label" }] });
    },
  ],
]);

describeCases("sameValue and keepsUnknownTable: comparing what must be kept", [
  [
    "compares JSON by structure whatever the key order, and tells -0 from 0",
    () => {
      assert.equal(sameValue({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }), true);
      assert.equal(sameValue({ a: -0 }, { a: 0 }), false);
      assert.equal(sameValue([1], { 0: 1 }), false);
      assert.equal(sameValue({ a: 1 }, { a: 1, b: undefined }), false);
    },
  ],
]);

describeCases("accept: recovery stops and snapshots keep what they hold", [
  [
    "refuses a dataset whose inputs alone changed even when the call adds a member and detaches",
    async () => {
      const { files, report } = await salesAndReport();
      files.store.set(PRIMARY, NEW_CSV);
      files.store.set("data/notes.csv", "n\n1\n");
      const rebuilt = { ...rebuiltOf(await stored(files, report.ref)), members: [{ name: "notes.csv", role: "notes" }] };
      const run = async (): Promise<unknown> =>
        accept(files, report.ref, report.token, rebuilt, await derivedOf(files, report.ref, ["notes.csv"]), { detachInputs: true });
      await refusesUnchanged(files, run, refusedFor(/recomputed result/));
    },
  ],

  [
    "detaches a derived dataset when a member of its own changed, and it is fresh",
    async () => {
      const { files, report } = await salesAndReport();
      files.store.set("data/notes.csv", "n\n1\n");
      const notes = (await derivedOf(files, report.ref, ["notes.csv"])).members;
      const token = await storeDescription(files, report.ref, {
        ...(await stored(files, report.ref)),
        members: notes.map(({ name, describes }) => ({ name, role: "notes", describes })),
      });
      files.store.set("data/notes.csv", "n\n2\n");
      const rebuilt = { ...rebuiltOf(await stored(files, report.ref)), members: [{ name: "notes.csv", role: "notes" }] };
      await accept(files, report.ref, token, rebuilt, await derivedOf(files, report.ref, ["notes.csv"]), { detachInputs: true });
      const after = await readVerified(files, report.ref);
      assert.deepEqual([after.result.state, after.description?.inputs], ["fresh", undefined]);
    },
  ],

  [
    "stops when the primary is gone, rather than report it unreadable",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const derivedFrom = await derivedOf(files, ref);
      files.store.delete(PRIMARY);
      await refusesUnchanged(files, () => accept(files, ref, token, rebuiltOf(description), derivedFrom), DataChangedError);
    },
  ],

  [
    "refuses dropping a member that was present when shown and has changed since",
    async () => {
      const { files, ref, description } = await changedSales();
      const { token, rates } = await withRates(files, ref, description);
      const shown = await derivedOf(files, ref, [], [{ name: "rates.csv", describes: rates.describes }]);
      files.store.set(RATES, "rate\n2\n");
      await refusesUnchanged(files, () => accept(files, ref, token, rebuiltOf(description), shown), FilesChangedError);
    },
  ],

  [
    "refuses replacing a snapshot that holds unknown content with one for other bytes, or removing a member whose snapshot does",
    async () => {
      const { files, ref, description } = await changedSales();
      const primary = await storeDescription(files, ref, { ...description, describes: { ...description.describes, future: 1 } });
      await refusesUnchanged(
        files,
        async () => accept(files, ref, primary, rebuiltOf(description), await derivedOf(files, ref)),
        refusedFor(/primary's snapshot/),
      );
      const { rates } = await withRates(files, ref, description);
      const member = await storeDescription(files, ref, {
        ...(await stored(files, ref)),
        members: [{ name: "rates.csv", role: "rates", describes: { ...rates.describes, future: 1 } }],
      });
      const dropping = async (): Promise<unknown> =>
        accept(files, ref, member, rebuiltOf(description), await derivedOf(files, ref, [], [{ name: "rates.csv", describes: rates.describes }]));
      await refusesUnchanged(files, dropping, refusedFor(/member rates.csv/));
    },
  ],

  [
    "keeps an unchanged member snapshot with what else it holds",
    async () => {
      const { files, ref, description } = await changedSales();
      const { rates } = await withRates(files, ref, description);
      const token = await storeDescription(files, ref, {
        ...(await stored(files, ref)),
        members: [{ name: "rates.csv", role: "rates", describes: { ...rates.describes, future: 1 } }],
      });
      await accept(
        files,
        ref,
        token,
        { ...rebuiltOf(description), members: [{ name: "rates.csv", role: "rates" }] },
        await derivedOf(files, ref, ["rates.csv"]),
      );
      assert.deepEqual((await stored(files, ref)).members?.[0]?.describes, { ...rates.describes, future: 1 });
    },
  ],

  [
    "refuses a rebuilt dataset-wide extension replacing one it does not know",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(files, ref, { ...description, extensions: { "@a/x:k@1": { n: 1 } } });
      const rebuilt = { ...rebuiltOf(description), extensions: { "@a/x:k@1": { n: 2 } } };
      await refusesUnchanged(
        files,
        async () => accept(files, ref, token, rebuilt, await derivedOf(files, ref)),
        refusedFor(/dataset-wide content this writer does not know would be replaced/),
      );
    },
  ],

  [
    "records both the settings and the field properties an answer names",
    async () => {
      const { files, token, ref } = await imported();
      const description = await stored(files, ref);
      const derivedFrom = await derivedOf(files, ref);
      const answer = { parts: [{ part: PART_ID, settings: ["headerRows" as const], fields: [{ column: "B", confirm: ["role" as const] }] }] };
      await accept(files, ref, token, correctedHeader(description), derivedFrom, { answer });
      const table = tableOf(firstPart(await stored(files, ref)));
      assert.deepEqual([table["confirmed"], Array.isArray(table["fields"]) && table["fields"][1]?.confirmed], [["headerRows"], ["role"]]);
    },
  ],
]);

/** The report derived from sales, with sales then changed so the report is stale through its input alone. */
async function staleReport(): Promise<Awaited<ReturnType<typeof salesAndReport>>> {
  const both = await salesAndReport();
  both.files.store.set(PRIMARY, NEW_CSV);
  return both;
}

describeCases("accept: recovery decided on the final observation; inputs and answers", [
  [
    "refuses to detach when the report only looked changed to readVerified and is back by the final check",
    async () => {
      const { files, report } = await staleReport();
      const description = await stored(files, report.ref);
      const derivedFrom = await derivedOf(files, report.ref);
      const seen = new Set<string>();
      const flicker = {
        ...files,
        readBytes: async (key: string) =>
          key === "data/report.csv" && !seen.has(key) ? (seen.add(key), new TextEncoder().encode("total\n251\n")) : files.readBytes(key),
      };
      const run = (): Promise<unknown> => accept(flicker, report.ref, report.token, rebuiltOf(description), derivedFrom, { detachInputs: true });
      await refusesUnchanged(files, run, refusedFor(/recomputed result/));
    },
  ],

  [
    "detaches a report whose own bytes and input both changed",
    async () => {
      const { files, report } = await staleReport();
      files.store.set("data/report.csv", "total\n300\n");
      await accept(files, report.ref, report.token, rebuiltOf(await stored(files, report.ref)), await derivedOf(files, report.ref), { detachInputs: true });
      const after = await readVerified(files, report.ref);
      assert.deepEqual([after.result.state, after.description?.inputs], ["fresh", undefined]);
    },
  ],

  [
    "refuses to detach an input holding content this writer does not know",
    async () => {
      const { files, report } = await salesAndReport();
      const description = await stored(files, report.ref);
      const inputs = (description.inputs ?? []).map((input) => ({ ...input, describes: { ...input.describes, future: 1 } }));
      const token = await storeDescription(files, report.ref, { ...description, inputs });
      files.store.set("data/report.csv", "total\n300\n");
      const run = async (): Promise<unknown> =>
        accept(files, report.ref, token, rebuiltOf(description), await derivedOf(files, report.ref), { detachInputs: true });
      await refusesUnchanged(files, run, refusedFor(/an input holds content/));
    },
  ],

  [
    "refuses an answer on a report stale through its input alone",
    async () => {
      const { files, report } = await staleReport();
      const description = await stored(files, report.ref);
      const run = async (): Promise<unknown> =>
        accept(files, report.ref, report.token, correctedHeader(description), await derivedOf(files, report.ref), HEADER_ANSWER);
      await refusesUnchanged(files, run, DataChangedError);
    },
  ],

  [
    "refuses a kept member whose snapshot holds unknown content when its bytes changed",
    async () => {
      const { files, ref, description } = await changedSales();
      const { rates } = await withRates(files, ref, description);
      const token = await storeDescription(files, ref, {
        ...(await stored(files, ref)),
        members: [{ name: "rates.csv", role: "rates", describes: { ...rates.describes, future: 1 } }],
      });
      files.store.set(RATES, "rate\n2\n");
      const run = async (): Promise<unknown> =>
        accept(files, ref, token, { ...rebuiltOf(description), members: [{ name: "rates.csv", role: "rates" }] }, await derivedOf(files, ref, ["rates.csv"]));
      await refusesUnchanged(files, run, refusedFor(/member rates.csv's snapshot/));
    },
  ],

  [
    "checks every dropped member, not only the first",
    async () => {
      const { files, ref, description } = await changedSales();
      files.store.set(RATES, "rate\n1\n");
      files.store.set("data/notes.csv", "n\n1\n");
      const read = await derivedOf(files, ref, ["rates.csv", "notes.csv"]);
      const token = await storeDescription(files, ref, {
        ...description,
        members: read.members.map(({ name, describes }) => ({ name, role: "r", describes })),
      });
      const shown = { ...(await derivedOf(files, ref)), discarded: read.members };
      files.store.set("data/notes.csv", "n\n2\n");
      await refusesUnchanged(
        files,
        () => accept(files, ref, token, rebuiltOf(description), shown),
        (error: unknown) => error instanceof FilesChangedError && error.paths.join() === "artifacts/data/notes.csv",
      );
    },
  ],
]);

type TableChange = (table: Record<string, unknown>) => Record<string, unknown>;

/** Accepts the fresh sales reading with its table changed by `change`, carrying `answer`; returns the stored table. */
async function answered(change: TableChange, answer: ConfirmChange): Promise<Record<string, unknown>> {
  const { files, token, ref } = await imported();
  const description = await stored(files, ref);
  const rebuilt = rebuiltOf(withFirstPart(description, (part) => withTable(part, change(tableOf(part)))));
  await accept(files, ref, token, rebuilt, await derivedOf(files, ref), { answer });
  return tableOf(firstPart(await stored(files, ref)));
}

const settingAnswer = (setting: PartSetting): ConfirmChange => ({ parts: [{ part: PART_ID, settings: [setting] }] });

const STRUCTURAL_CHANGES: [PartSetting, TableChange][] = [
  ["range", (table) => ({ ...table, range: "A1:B2" })],
  ["exclude", (table) => ({ ...table, exclude: [{ range: "A3:B3", reason: "total", source: "user" }] })],
  ["csv", (table) => ({ ...table, csv: { delimiter: ";" } })],
];

/** A derived report that also lists `notes.csv` as a member, stored; returns its token. */
async function reportWithNotes(files: Files, report: { ref: DataRef }): Promise<string> {
  files.store.set("data/notes.csv", "n\n1\n");
  const notes = (await derivedOf(files, report.ref, ["notes.csv"])).members.map(({ name, describes }) => ({ name, role: "notes", describes }));
  return storeDescription(files, report.ref, { ...(await stored(files, report.ref)), members: notes });
}

/** Stores the report with its first input changed by `change`, alters the report's bytes, and expects a detach refused. */
async function refusesDetachWithInput(change: (input: Input) => unknown): Promise<void> {
  const { files, report } = await salesAndReport();
  const description = await stored(files, report.ref);
  const token = await storeDescription(files, report.ref, { ...description, inputs: (description.inputs ?? []).map(change) });
  files.store.set("data/report.csv", "total\n300\n");
  const run = async (): Promise<unknown> =>
    accept(files, report.ref, token, rebuiltOf(description), await derivedOf(files, report.ref), { detachInputs: true });
  await refusesUnchanged(files, run, refusedFor(/an input holds content/));
}

describeCases("accept: structural answers recorded, and detaching on what changed", [
  [
    "accepts an answer changing the range, the exclusions or the CSV dialect, and records it",
    async () => {
      await STRUCTURAL_CHANGES.reduce(async (done, [setting, change]) => {
        await done;
        const table = await answered(change, settingAnswer(setting));
        assert.deepEqual([table[setting], table["confirmed"]], [change({})[setting], [setting]], setting);
      }, Promise.resolve());
    },
  ],
  [
    "accepts an answer moving a field to another column within the same range",
    async () => {
      const { files, ref } = await imported();
      const description = await stored(files, ref);
      const token = await storeDescription(
        files,
        ref,
        withFirstPart(description, (part) => withTable(part, { ...tableOf(part), fields: [field("A")] })),
      );
      const rebuilt = rebuiltOf(withFirstPart(description, (part) => withTable(part, { ...tableOf(part), fields: [field("B")] })));
      await accept(files, ref, token, rebuilt, await derivedOf(files, ref), {
        answer: { parts: [{ part: PART_ID, fields: [{ column: "B", confirm: ["role", "column"] }] }] },
      });
      assert.deepEqual(tableOf(firstPart(await stored(files, ref)))["fields"], [field("B", { confirmed: ["role", "column"] })]);
    },
  ],
  [
    "accepts an answer correcting a CSV setting table@1 defines, such as skipRows",
    async () => {
      const { files, ref } = await imported();
      const description = await stored(files, ref);
      const skipping =
        (skipRows: number) =>
        (part: DataPart): DataPart =>
          withTable(part, { ...tableOf(part), csv: { delimiter: ",", skipRows } });
      const token = await storeDescription(files, ref, withFirstPart(description, skipping(1)));
      await accept(files, ref, token, rebuiltOf(withFirstPart(description, skipping(2))), await derivedOf(files, ref), { answer: settingAnswer("csv") });
      assert.deepEqual(tableOf(firstPart(await stored(files, ref)))["csv"], { delimiter: ",", skipRows: 2 });
    },
  ],
  [
    "refuses an answer that sets missing values",
    async () => {
      const answer: ConfirmChange = { parts: [{ part: PART_ID, settings: ["headerRows"], set: { missingValues: ["NA"] } }] };
      await assert.rejects(
        answered((table) => ({ ...table, headerRows: 0 }), answer),
        /only names what was answered/,
      );
    },
  ],
  [
    "refuses to detach an input whose own properties or reference hold content this writer does not know",
    async () => {
      await refusesDetachWithInput((input) => ({ ...input, future: 1 }));
      await refusesDetachWithInput((input) => ({ ...input, ref: { ...input.ref, future: 1 } }));
    },
  ],
  [
    "keeps the inputs when the report only looked changed to readVerified and its inputs are unchanged",
    async () => {
      const { files, report } = await salesAndReport();
      const description = await stored(files, report.ref);
      const derivedFrom = await derivedOf(files, report.ref);
      const seen = new Set<string>();
      const flicker = {
        ...files,
        readBytes: async (key: string) =>
          key === "data/report.csv" && !seen.has(key) ? (seen.add(key), new TextEncoder().encode("total\n251\n")) : files.readBytes(key),
      };
      await accept(flicker, report.ref, report.token, rebuiltOf(description), derivedFrom, { detachInputs: true });
      assert.deepEqual((await stored(files, report.ref)).inputs, description.inputs);
    },
  ],
  [
    "detaches a report whose input changed and whose own member was deleted",
    async () => {
      const { files, report } = await salesAndReport();
      const token = await reportWithNotes(files, report);
      files.store.set(PRIMARY, NEW_CSV);
      files.store.delete("data/notes.csv");
      const derivedFrom = await derivedOf(files, report.ref, [], [{ name: "notes.csv", describes: null }]);
      await accept(files, report.ref, token, { ...rebuiltOf(await stored(files, report.ref)), members: [] }, derivedFrom, { detachInputs: true });
      assert.deepEqual((await readVerified(files, report.ref)).result.state, "fresh");
    },
  ],
  [
    "refuses to detach when only the input changed and the member it drops is unchanged",
    async () => {
      const { files, report } = await salesAndReport();
      const token = await reportWithNotes(files, report);
      files.store.set(PRIMARY, NEW_CSV);
      const notes = (await derivedOf(files, report.ref, ["notes.csv"])).members;
      const derivedFrom = await derivedOf(files, report.ref, [], notes);
      const run = async (): Promise<unknown> =>
        accept(files, report.ref, token, { ...rebuiltOf(await stored(files, report.ref)), members: [] }, derivedFrom, { detachInputs: true });
      await refusesUnchanged(files, run, refusedFor(/recomputed result/));
    },
  ],
  [
    "refuses when a dropped member cannot be read at the final check",
    async () => {
      const { files, ref, description } = await changedSales();
      const { token } = await withRates(files, ref, description);
      files.store.delete(RATES);
      const calls = new Map<string, number>();
      const failing = {
        ...files,
        exists: async (key: string) =>
          key === RATES && (calls.set(key, (calls.get(key) ?? 0) + 1).get(key) ?? 0) > 1 ? Promise.reject(new Error("EIO")) : files.exists(key),
      };
      const derivedFrom = await derivedOf(files, ref, [], [{ name: "rates.csv", describes: null }]);
      await refusesUnchanged(files, () => accept(failing, ref, token, rebuiltOf(description), derivedFrom), FilesUnavailableError);
    },
  ],
  [
    "writes a requires a rebuilt part adds",
    async () => {
      const { files, token, ref, description } = await changedSales();
      await accept(files, ref, token, rebuiltOf(withFirstPart(description, (part) => ({ ...part, requires: ["table@1"] }))), await derivedOf(files, ref));
      assert.deepEqual(firstPart(await stored(files, ref)).requires, ["table@1"]);
    },
  ],
  [
    "refuses when the second of two kept members changed after the reading was derived",
    async () => {
      const { files, token, ref, description } = await changedSales();
      files.store.set(RATES, "rate\n1\n");
      files.store.set("data/notes.csv", "n\n1\n");
      const derivedFrom = await derivedOf(files, ref, ["rates.csv", "notes.csv"]);
      files.store.set("data/notes.csv", "n\n2\n");
      const rebuilt = {
        ...rebuiltOf(description),
        members: [
          { name: "rates.csv", role: "r" },
          { name: "notes.csv", role: "r" },
        ],
      };
      await refusesUnchanged(files, () => accept(files, ref, token, rebuilt, derivedFrom), FilesChangedError);
    },
  ],
]);

describeCases("accept: argument copies, kept part properties, member identity, absence confirmed", [
  [
    "decides on the options as passed, not as they are changed while it runs",
    async () => {
      const { files, report } = await salesAndReport();
      files.store.set("data/report.csv", "total\n300\n");
      const options: AcceptOptions = { detachInputs: false };
      const running = accept(files, report.ref, report.token, rebuiltOf(await stored(files, report.ref)), await derivedOf(files, report.ref), options);
      options.detachInputs = true;
      await assert.rejects(running, refusedFor(/needs detachInputs/));
    },
  ],
  [
    "refuses a rebuilt part replacing a property of the stored part it does not know",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(
        files,
        ref,
        withFirstPart(description, (part) => ({ ...part, future: 1 })),
      );
      const rebuilt = rebuiltOf(withFirstPart(description, (part) => ({ ...part, future: 2 })));
      await refusesUnchanged(
        files,
        async () => accept(files, ref, token, rebuilt, await derivedOf(files, ref)),
        refusedFor(/content this writer does not know replaced/),
      );
    },
  ],
  [
    "refuses an answer that swaps a member for another file with the same bytes",
    async () => {
      const { files, ref } = await imported();
      const description = await stored(files, ref);
      const { token, rates } = await withRates(files, ref, description);
      files.store.set("data/copy.csv", "rate\n1\n");
      const rebuilt = { ...correctedHeader(description), members: [{ name: "copy.csv", role: "rates" }] };
      const derivedFrom = await derivedOf(files, ref, ["copy.csv"], [{ name: "rates.csv", describes: rates.describes }]);
      await refusesUnchanged(files, () => accept(files, ref, token, rebuilt, derivedFrom, HEADER_ANSWER), /already lists/);
    },
  ],
  [
    "lets an answer confirm that there are no exclusions and no missing-value texts",
    async () => {
      const answer: ConfirmChange = { parts: [{ part: PART_ID, settings: ["headerRows", "exclude", "missingValues"] }] };
      const table = await answered((value) => ({ ...value, headerRows: 0 }), answer);
      assert.deepEqual(table["confirmed"], ["headerRows", "exclude", "missingValues"]);
    },
  ],
]);

const SECOND_PART_ID = "8d6f1c2a-3b4e-4f5a-9c6d-7e8f9a0b1c2d";

/** `description` with a second part, a copy of the first under another id, changed by `change`. */
const withSecondPart = (description: DataDescription, change: (part: DataPart) => DataPart = (part) => part): DataDescription => ({
  ...description,
  parts: [firstPart(description), change({ ...firstPart(description), id: SECOND_PART_ID })],
});

describeCases("accept: plain JSON, answers written, and more than one part", [
  [
    "refuses a sparse array, which compares equal to stored content and is written as null",
    async () => {
      const { files, ref, description } = await changedSales();
      const part = firstPart(description);
      const token = await storeDescription(files, ref, { ...description, parts: [{ ...part, extensions: { ...part.extensions, "@a/x:k@1": [42] } }] });
      const holes: unknown[] = [];
      holes.length = 1;
      const rebuilt = rebuiltOf({ ...description, parts: [{ ...part, extensions: { ...part.extensions, "@a/x:k@1": holes } }] });
      await refusesUnchanged(files, async () => accept(files, ref, token, rebuilt, await derivedOf(files, ref)), /plain JSON/);
    },
  ],
  [
    "writes the answered value with its confirmation, gives a new interpretation, and stales a report made from the old one",
    async () => {
      const { files, token, ref, report } = await salesAndReport();
      const description = await stored(files, ref);
      await accept(files, ref, token, correctedHeader(description), await derivedOf(files, ref), HEADER_ANSWER);
      const after = await stored(files, ref);
      assert.deepEqual([tableOf(firstPart(after))["headerRows"], tableOf(firstPart(after))["confirmed"]], [0, ["headerRows"]]);
      assert.notEqual(after.interpretation, description.interpretation);
      assert.deepEqual((await readVerified(files, report.ref)).result.changedInputs, [ref.path]);
    },
  ],
  [
    "refuses when only the second stored part requires an extension this writer does not know",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(
        files,
        ref,
        withSecondPart(description, (part) => ({ ...part, requires: ["@a/x:p@1"] })),
      );
      const run = async (): Promise<unknown> => accept(files, ref, token, rebuiltOf(withSecondPart(description)), await derivedOf(files, ref));
      await refusesUnchanged(files, run, refusedFor(/requires @a\/x:p@1/));
    },
  ],
  [
    "keeps each part's annotations on that part when the rebuilt reading lists them in another order",
    async () => {
      const { files, ref, description } = await changedSales();
      const annotated =
        (note: string) =>
        (part: DataPart): DataPart => ({ ...part, annotations: { "@a/x:note@1": note } });
      const both = withSecondPart(withFirstPart(description, annotated("first")), annotated("second"));
      const token = await storeDescription(files, ref, both);
      const reversed = rebuiltOf({ ...description, parts: [...(withSecondPart(description).parts ?? [])].reverse() });
      await accept(files, ref, token, reversed, await derivedOf(files, ref));
      const notes = (await stored(files, ref)).parts?.map((part) => [part.id, part.annotations?.["@a/x:note@1"]]);
      assert.deepEqual(notes, [
        [SECOND_PART_ID, "second"],
        [PART_ID, "first"],
      ]);
    },
  ],
  [
    "takes a kept member's role from the rebuilt reading",
    async () => {
      const { files, ref, description } = await changedSales();
      const { token } = await withRates(files, ref, description);
      await accept(
        files,
        ref,
        token,
        { ...rebuiltOf(description), members: [{ name: "rates.csv", role: "lookup" }] },
        await derivedOf(files, ref, ["rates.csv"]),
      );
      assert.equal((await stored(files, ref)).members?.[0]?.role, "lookup");
    },
  ],
  [
    "drops a dataset-wide requires the rebuilt reading no longer gives",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(files, ref, { ...description, requires: ["table@1"] });
      await accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref));
      assert.equal((await stored(files, ref)).requires, undefined);
    },
  ],
]);

/** Fresh sales listing `rates.csv` and `notes.csv`, stored with their snapshots. */
async function withTwoMembers(files: Files, ref: DataRef): Promise<{ description: DataDescription; token: string; read: DerivedFrom }> {
  files.store.set(RATES, "rate\n1\n");
  files.store.set("data/notes.csv", "n\n1\n");
  const read = await derivedOf(files, ref, ["rates.csv", "notes.csv"]);
  const description = { ...(await stored(files, ref)), members: read.members.map(({ name, describes }) => ({ name, role: "r", describes })) };
  return { description, token: await storeDescription(files, ref, description), read };
}

describeCases("accept: late answers, members by name, access and empty answers", [
  [
    "refuses an array with a hole made up for by a named property",
    async () => {
      const { files, ref, description } = await changedSales();
      const part = firstPart(description);
      const token = await storeDescription(files, ref, { ...description, parts: [{ ...part, extensions: { ...part.extensions, "@a/x:k@1": [42] } }] });
      const holes: unknown[] = Object.assign([], { label: "x" });
      holes.length = 1;
      const rebuilt = rebuiltOf({ ...description, parts: [{ ...part, extensions: { ...part.extensions, "@a/x:k@1": holes } }] });
      await refusesUnchanged(files, async () => accept(files, ref, token, rebuilt, await derivedOf(files, ref)), /plain JSON/);
    },
  ],
  [
    "refuses a structural answer given with the token it was asked under after a confirm moved on",
    async () => {
      const { files, token, ref } = await imported();
      const description = await stored(files, ref);
      const derivedFrom = await derivedOf(files, ref);
      await confirm(files, ref, token, { parts: [{ part: PART_ID, fields: [{ column: "B", set: { unit: "USD" } }] }] });
      await refusesUnchanged(files, () => accept(files, ref, token, correctedHeader(description), derivedFrom, HEADER_ANSWER), DescriptionConflictError);
      assert.match(JSON.stringify(tableOf(firstPart(await stored(files, ref)))["fields"]), /"unit":"USD"/);
    },
  ],
  [
    "gives each member its own snapshot when the rebuilt reading lists them in another order",
    async () => {
      const { files, token, ref, description } = await changedSales();
      files.store.set(RATES, "rate\n1\n");
      files.store.set("data/notes.csv", "n\n22\n");
      const rebuilt = {
        ...rebuiltOf(description),
        members: [
          { name: "notes.csv", role: "r" },
          { name: "rates.csv", role: "r" },
        ],
      };
      await accept(files, ref, token, rebuilt, await derivedOf(files, ref, ["rates.csv", "notes.csv"]));
      assert.equal((await readVerified(files, ref)).result.state, "fresh");
    },
  ],
  [
    "clears the confirmations a structural answer does not name",
    async () => {
      const { files, token, ref } = await imported();
      const confirmed = await confirm(files, ref, token, { parts: [{ part: PART_ID, settings: ["range"], fields: [{ column: "B", confirm: ["unit"] }] }] });
      const description = await stored(files, ref);
      await accept(files, ref, confirmed.token, correctedHeader(description), await derivedOf(files, ref), HEADER_ANSWER);
      const table = tableOf(firstPart(await stored(files, ref)));
      assert.deepEqual([table["confirmed"], Array.isArray(table["fields"]) && table["fields"].some((item) => "confirmed" in item)], [["headerRows"], false]);
    },
  ],
  [
    "refuses an answer that keeps one member and swaps the other for a same-bytes file",
    async () => {
      const { files, ref } = await imported();
      const { description, token, read } = await withTwoMembers(files, ref);
      files.store.set("data/copy.csv", "n\n1\n");
      const rebuilt = {
        ...correctedHeader(description),
        members: [
          { name: "rates.csv", role: "r" },
          { name: "copy.csv", role: "r" },
        ],
      };
      const derivedFrom = await derivedOf(
        files,
        ref,
        ["rates.csv", "copy.csv"],
        read.members.filter((member) => member.name === "notes.csv"),
      );
      await refusesUnchanged(files, () => accept(files, ref, token, rebuilt, derivedFrom, HEADER_ANSWER), /already lists/);
    },
  ],
  [
    "keeps the stored access restrictions",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(files, ref, { ...description, access: { modelMayReadValues: false } });
      await accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref));
      assert.deepEqual((await stored(files, ref)).access, { modelMayReadValues: false });
    },
  ],
  [
    "refuses an answer naming no part",
    async () => {
      const { files, token, ref } = await imported();
      const run = async (): Promise<unknown> =>
        accept(files, ref, token, correctedHeader(await stored(files, ref)), await derivedOf(files, ref), { answer: { parts: [] } });
      await refusesUnchanged(files, run, TypeError);
    },
  ],
]);

class OptionsWithGetter {
  get answer(): ConfirmChange | undefined {
    return HEADER_ANSWER.answer;
  }
}

describeCases("accept: arguments as given, new parts, values written", [
  [
    "refuses options that are a class with a getter, or numbers JSON cannot hold",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const derivedFrom = await derivedOf(files, ref);
      await refusesUnchanged(files, () => accept(files, ref, token, correctedHeader(description), derivedFrom, new OptionsWithGetter()), /plain JSON/);
      const getter: AcceptOptions = Object.defineProperty({}, "detachInputs", { get: () => true, enumerable: true });
      await refusesUnchanged(files, () => accept(files, ref, token, correctedHeader(description), derivedFrom, getter), /plain JSON/);
      const part = firstPart(description);
      const scored = rebuiltOf({ ...description, parts: [{ ...part, extensions: { ...part.extensions, "@a/x:k@1": { score: Number.NaN } } }] });
      await refusesUnchanged(files, () => accept(files, ref, token, scored, derivedFrom), /plain JSON/);
    },
  ],
  [
    "refuses to detach when only the input changed and its own member is kept unchanged",
    async () => {
      const { files, report } = await salesAndReport();
      const token = await reportWithNotes(files, report);
      files.store.set(PRIMARY, NEW_CSV);
      const rebuilt = { ...rebuiltOf(await stored(files, report.ref)), members: [{ name: "notes.csv", role: "notes" }] };
      const run = async (): Promise<unknown> =>
        accept(files, report.ref, token, rebuilt, await derivedOf(files, report.ref, ["notes.csv"]), { detachInputs: true });
      await refusesUnchanged(files, run, refusedFor(/recomputed result/));
    },
  ],
  [
    "writes a new part the rebuilt reading adds",
    async () => {
      const { files, token, ref, description } = await changedSales();
      await accept(files, ref, token, rebuiltOf(withSecondPart(description)), await derivedOf(files, ref));
      assert.deepEqual(
        (await stored(files, ref)).parts?.map((part) => part.id),
        [PART_ID, SECOND_PART_ID],
      );
    },
  ],
  [
    "refuses a dropped member named for another file",
    async () => {
      const { files, ref, description } = await changedSales();
      const { token } = await withRates(files, ref, description);
      files.store.delete(RATES);
      const run = async (): Promise<unknown> =>
        accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref, [], [{ name: "other.csv", describes: null }]));
      await refusesUnchanged(files, run, /discarded must name exactly/);
    },
  ],
  [
    "records an answer about each of two parts",
    async () => {
      const { files, ref } = await imported();
      const token = await storeDescription(files, ref, withSecondPart(await stored(files, ref)));
      const both = withSecondPart(await stored(files, ref));
      const corrected = { ...both, parts: (both.parts ?? []).map((part) => withTable(part, { ...tableOf(part), headerRows: 0 })) };
      const answer: ConfirmChange = { parts: [PART_ID, SECOND_PART_ID].map((part) => ({ part, settings: ["headerRows" as const] })) };
      await accept(files, ref, token, rebuiltOf(corrected), await derivedOf(files, ref), { answer });
      assert.deepEqual(
        (await stored(files, ref)).parts?.map((part) => tableOf(part)["confirmed"]),
        [["headerRows"], ["headerRows"]],
      );
    },
  ],
  [
    "keeps the dataset's own annotations",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(files, ref, { ...description, annotations: { "@a/x:note@1": "retain" } });
      await accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref));
      assert.deepEqual((await stored(files, ref)).annotations, { "@a/x:note@1": "retain" });
    },
  ],
]);

/** `[42]` and `{ answer }` in shapes JSON would write differently from how they compare or copy. */
const HIDDEN_ANSWER: AcceptOptions = Object.defineProperty({}, "answer", { value: HEADER_ANSWER.answer });
const hiddenIndex = (): unknown[] => Object.defineProperty([42], "0", { enumerable: false });

describeCases("readFiles and accept: identity, JSON as written, and files as shown", [
  [
    "refuses to read files for a reference whose id is not the stored dataset's, or whose description cannot be used",
    async () => {
      const { files, ref } = await imported();
      await assert.rejects(readFiles(files, { ...ref, id: "1e2d3c4b-5a69-4788-9a0b-c1d2e3f4a5b6" }, []), DataMovedError);
      const description = await stored(files, ref);
      await ["{", JSON.stringify({ ...description, schema: "gui-chat-protocol/data-description@2" })].reduce(async (done, sidecar) => {
        await done;
        files.store.set(KEY, sidecar);
        await assert.rejects(readFiles(files, ref, []), InvalidDescriptionError, sidecar.slice(0, 1));
      }, Promise.resolve());
    },
  ],
  [
    "refuses an answer hidden in a non-enumerable property, and an array whose index is hidden",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const derivedFrom = await derivedOf(files, ref);
      await refusesUnchanged(files, () => accept(files, ref, token, correctedHeader(description), derivedFrom, HIDDEN_ANSWER), /plain JSON/);
      const part = firstPart(description);
      const hidden = rebuiltOf(description);
      hidden.parts = [{ ...part, extensions: { ...part.extensions, "@a/x:k@1": hiddenIndex() } }];
      await refusesUnchanged(files, () => accept(files, ref, token, hidden, derivedFrom), /plain JSON/);
    },
  ],
  [
    "refuses when the primary changed to bytes of the same length",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const derivedFrom = await derivedOf(files, ref);
      files.store.set(PRIMARY, NEW_CSV.replace("200", "900"));
      await refusesUnchanged(files, () => accept(files, ref, token, rebuiltOf(description), derivedFrom), FilesChangedError);
    },
  ],
  [
    "refuses when a dropped member present when shown is deleted since",
    async () => {
      const { files, ref, description } = await changedSales();
      const { token, rates } = await withRates(files, ref, description);
      const shown = await derivedOf(files, ref, [], [{ name: "rates.csv", describes: rates.describes }]);
      files.store.delete(RATES);
      await refusesUnchanged(files, () => accept(files, ref, token, rebuiltOf(description), shown), FilesChangedError);
    },
  ],
  [
    "matches a kept part by id whatever the case of its letters",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(
        files,
        ref,
        withFirstPart(description, (part) => ({ ...part, annotations: { "@a/x:note@1": "kept" } })),
      );
      await accept(files, ref, token, rebuiltOf(withFirstPart(description, (part) => ({ ...part, id: part.id.toUpperCase() }))), await derivedOf(files, ref));
      assert.equal(firstPart(await stored(files, ref)).annotations?.["@a/x:note@1"], "kept");
    },
  ],
  [
    "refuses when only the second rebuilt part requires an extension this writer does not know",
    async () => {
      await refusesRebuiltAs((description) => rebuiltOf(withSecondPart(description, (part) => ({ ...part, requires: ["@a/x:p@1"] }))), /requires @a\/x:p@1/);
    },
  ],
  [
    "detaches a report whose kept member and input both changed",
    async () => {
      const { files, report } = await salesAndReport();
      const token = await reportWithNotes(files, report);
      files.store.set(PRIMARY, NEW_CSV);
      files.store.set("data/notes.csv", "n\n2\n");
      const rebuilt = { ...rebuiltOf(await stored(files, report.ref)), members: [{ name: "notes.csv", role: "notes" }] };
      await accept(files, report.ref, token, rebuilt, await derivedOf(files, report.ref, ["notes.csv"]), { detachInputs: true });
      const after = await readVerified(files, report.ref);
      assert.deepEqual([after.result.state, after.description?.inputs], ["fresh", undefined]);
    },
  ],
  [
    "writes an extension the rebuilt reading adds, on the dataset and on a part",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const part = firstPart(description);
      const rebuilt = {
        ...rebuiltOf({ ...description, parts: [{ ...part, extensions: { ...part.extensions, "@a/x:k@1": { n: 1 } } }] }),
        extensions: { "@a/x:k@1": { n: 2 } },
      };
      await accept(files, ref, token, rebuilt, await derivedOf(files, ref));
      const after = await stored(files, ref);
      assert.deepEqual([firstPart(after).extensions["@a/x:k@1"], after.extensions?.["@a/x:k@1"]], [{ n: 1 }, { n: 2 }]);
    },
  ],
]);

describeCases("accept: versions, copies as JSON, and what an answer is bound to", [
  [
    "refuses a rebuilt part moving to another version of table, with or without requires",
    async () => {
      await refusesRebuiltAs(
        (description) => rebuiltOf(withFirstPart(description, (part) => ({ ...part, extensions: { ...part.extensions, "table@2": { scale: 1000 } } }))),
        /table@2/,
      );
    },
  ],
  [
    "compares and writes a built-in object without its prototype as the JSON it is",
    async () => {
      const { files, ref, description } = await changedSales();
      const part = firstPart(description);
      const token = await storeDescription(
        files,
        ref,
        withFirstPart(description, (kept) => ({ ...kept, extensions: { ...kept.extensions, "@a/x:k@1": {} } })),
      );
      const rebuilt = rebuiltOf(description);
      rebuilt.parts = [{ ...part, extensions: { ...part.extensions, "@a/x:k@1": Object.setPrototypeOf(new Date(0), null) } }];
      await accept(files, ref, token, rebuilt, await derivedOf(files, ref));
      assert.deepEqual(firstPart(await stored(files, ref)).extensions["@a/x:k@1"], {});
    },
  ],
  [
    "applies an answer given on a built-in object without its prototype, so a stale answer is still refused",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const options = Object.assign(Object.setPrototypeOf(new Map(), null), HEADER_ANSWER);
      await refusesUnchanged(
        files,
        async () => accept(files, ref, token, correctedHeader(description), await derivedOf(files, ref), options),
        DataChangedError,
      );
    },
  ],
  [
    "refuses a dataset-wide reading naming a sheet, whose cells cannot be checked yet",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const rebuilt = { ...rebuiltOf(description), extensions: { "table@1": { ...tableOf(firstPart(description)), sheet: "Sales" } } };
      await refusesUnchanged(files, async () => accept(files, ref, token, rebuilt, await derivedOf(files, ref)), refusedFor(/cannot be checked yet/));
    },
  ],
  [
    "refuses an answer derived from bytes other than the fresh ones it was verified on",
    async () => {
      const { files, ref } = await imported();
      const token = await storeDescription(files, ref, await stored(files, ref));
      const shown = await files.readBytes(PRIMARY);
      files.store.set(PRIMARY, NEW_CSV);
      const derivedFrom = await derivedOf(files, ref);
      const seen = new Set<string>();
      const switching = {
        ...files,
        readBytes: async (key: string) => (key === PRIMARY && !seen.has(key) ? (seen.add(key), shown) : files.readBytes(key)),
      };
      const rebuilt = correctedHeader(await stored(files, ref));
      await refusesUnchanged(files, () => accept(switching, ref, token, rebuilt, derivedFrom, HEADER_ANSWER), TypeError);
    },
  ],
]);

const TABLE2_EXTENSIONS = { "table@2": { scale: 1000 } };

describeCases("accept: another table version anywhere, members kept, and what is read and reported", [
  [
    "refuses a stored part or dataset carrying another table version, though the rebuilt reading omits it",
    async () => {
      const { files, ref, description } = await changedSales();
      const onPart = withFirstPart(description, (part) => ({ ...part, extensions: TABLE2_EXTENSIONS }));
      await [onPart, { ...description, extensions: TABLE2_EXTENSIONS }].reduce(async (done, storedOne) => {
        await done;
        const token = await storeDescription(files, ref, storedOne);
        await refusesUnchanged(files, async () => accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref)), refusedFor(/table@2/));
      }, Promise.resolve());
    },
  ],
  [
    "refuses a rebuilt dataset-wide reading in another table version",
    async () => {
      await refusesRebuiltAs((description) => ({ ...rebuiltOf(description), extensions: TABLE2_EXTENSIONS }), /table@2/);
    },
  ],
  [
    "keeps inputs and both members of a fresh derived dataset whose files are unchanged",
    async () => {
      const { files, report } = await salesAndReport();
      files.store.set("data/notes.csv", "n\n1\n");
      files.store.set("data/extra.csv", "e\n1\n");
      const read = await derivedOf(files, report.ref, ["notes.csv", "extra.csv"]);
      const description = { ...(await stored(files, report.ref)), members: read.members.map(({ name, describes }) => ({ name, role: "notes", describes })) };
      const token = await storeDescription(files, report.ref, description);
      await accept(files, report.ref, token, correctedHeader(description), read, HEADER_ANSWER);
      const after = await readVerified(files, report.ref);
      assert.deepEqual([after.result.state, after.description?.inputs, after.description?.members], ["fresh", description.inputs, description.members]);
    },
  ],
  [
    "reads only the description when it cannot be used",
    async () => {
      const { files, ref } = await imported();
      files.store.set(KEY, "{");
      const reads: string[] = [];
      const counting = { ...files, readBytes: async (key: string) => (reads.push(key), files.readBytes(key)) };
      await assert.rejects(readFiles(counting, ref, []), InvalidDescriptionError);
      assert.deepEqual(reads, [KEY]);
    },
  ],
  [
    "names every file that changed since the reading was derived",
    async () => {
      const { files, ref, description } = await changedSales();
      const { token } = await withRates(files, ref, description);
      const derivedFrom = await derivedOf(files, ref, ["rates.csv"]);
      const rebuilt = rebuiltOf(await stored(files, ref));
      files.store.set(PRIMARY, NEW_CSV.replace("200", "900"));
      files.store.set(RATES, "rate\n2\n");
      await refusesUnchanged(
        files,
        () => accept(files, ref, token, rebuilt, derivedFrom),
        (error: unknown) => error instanceof FilesChangedError && error.paths.length === 2,
      );
    },
  ],
]);

/** A report derived from sales and from a second imported dataset, the second input changed by `change`. */
async function reportOfTwo(change: (input: Input) => Input): Promise<{ files: Files; report: DataRef; token: string; description: DataDescription }> {
  const { files, ref } = await imported();
  const other = await importData(files, "artifacts/data", "other.csv", new TextEncoder().encode("k\n1\n"), await draft());
  const inputs = await Promise.all(
    [ref, other.ref].map(async (input) => {
      const description = await stored(files, input);
      return { ref: input, describes: description.describes, interpretation: description.interpretation };
    }),
  );
  const report = await importData(files, "artifacts/data", "report.csv", new TextEncoder().encode(REPORT_CSV), await draft({ inputs }));
  const description = await stored(files, report.ref);
  const [first, second] = description.inputs ?? [];
  assert.ok(first !== undefined && second !== undefined);
  const token = await storeDescription(files, report.ref, { ...description, inputs: [first, change(second)] });
  return { files, report: report.ref, token, description: await stored(files, report.ref) };
}

const CYCLE: Record<string, unknown> = {};
CYCLE["self"] = CYCLE;

describeCases("accept: every input, exclusion, part and member is checked, not only the first", [
  [
    "refuses to detach when only the second input holds content this writer does not know",
    async () => {
      const { files, report, token, description } = await reportOfTwo((input) => ({ ...input, describes: { ...input.describes, future: 1 } }));
      files.store.set("data/report.csv", "total\n300\n");
      const run = async (): Promise<unknown> => accept(files, report, token, rebuiltOf(description), await derivedOf(files, report), { detachInputs: true });
      await refusesUnchanged(files, run, refusedFor(/an input holds content/));
    },
  ],
  [
    "accepts a corrected exclusion range",
    async () => {
      const { files, ref } = await imported();
      const excluding =
        (range: string) =>
        (part: DataPart): DataPart =>
          withTable(part, { ...tableOf(part), exclude: [{ range, reason: "total", source: "user" }] });
      const description = await stored(files, ref);
      const token = await storeDescription(files, ref, withFirstPart(description, excluding("A3:B3")));
      await accept(files, ref, token, rebuiltOf(withFirstPart(description, excluding("A4:B4"))), await derivedOf(files, ref), {
        answer: settingAnswer("exclude"),
      });
      assert.deepEqual(tableOf(firstPart(await stored(files, ref)))["exclude"], [{ range: "A4:B4", reason: "total", source: "user" }]);
    },
  ],
  [
    "names the primary and a member when both are absent",
    async () => {
      const { files, ref, description } = await changedSales();
      await withRates(files, ref, description);
      files.store.delete(PRIMARY);
      files.store.delete(RATES);
      await assert.rejects(readFiles(files, ref, ["rates.csv"]), (error: unknown) => error instanceof FilesUnavailableError && error.paths.length === 2);
    },
  ],
  [
    "detaches a report whose input and second member changed, its first member unchanged",
    async () => {
      const { files, report } = await salesAndReport();
      files.store.set("data/notes.csv", "n\n1\n");
      files.store.set("data/extra.csv", "e\n1\n");
      const read = await derivedOf(files, report.ref, ["notes.csv", "extra.csv"]);
      const description = { ...(await stored(files, report.ref)), members: read.members.map(({ name, describes }) => ({ name, role: "notes", describes })) };
      const token = await storeDescription(files, report.ref, description);
      files.store.set(PRIMARY, NEW_CSV);
      files.store.set("data/extra.csv", "e\n2\n");
      await accept(files, report.ref, token, rebuiltOf(description), await derivedOf(files, report.ref, ["notes.csv", "extra.csv"]), { detachInputs: true });
      const after = await readVerified(files, report.ref);
      assert.deepEqual([after.result.state, after.description?.inputs], ["fresh", undefined]);
    },
  ],
  [
    "refuses an answer naming a setting absent from the second part",
    async () => {
      const { files, ref } = await imported();
      const description = withSecondPart(await stored(files, ref));
      const token = await storeDescription(files, ref, description);
      const answer: ConfirmChange = {
        parts: [
          { part: PART_ID, settings: ["headerRows"] },
          { part: SECOND_PART_ID, settings: ["sheet"] },
        ],
      };
      await refusesUnchanged(files, async () => accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref), { answer }), /sheet/);
    },
  ],
  [
    "refuses a cyclic argument as invalid, writing nothing",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const rebuilt = { ...rebuiltOf(description), extensions: { "@a/x:k@1": CYCLE } };
      await refusesUnchanged(files, async () => accept(files, ref, token, rebuilt, await derivedOf(files, ref)), /plain JSON/);
    },
  ],
]);

/** `depth` nested objects around a 0: a dataset-wide extension holding it puts its innermost object at `depth + 1`. */
const nestedObjects = (depth: number): unknown => Array.from({ length: depth }).reduce<unknown>((inner) => ({ a: inner }), 0);
const DEEPEST_EXTENSION = MAX_JSON_DEPTH - 2;

describeCases("accept: the nesting limit, and CSV settings table@1 defines", [
  [
    "accepts an argument nested to the limit, and refuses one level more",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const derivedFrom = await derivedOf(files, ref);
      const nestedTo = (depth: number) => ({ ...rebuiltOf(description), extensions: { "@a/x:k@1": nestedObjects(depth) } });
      await refusesUnchanged(files, () => accept(files, ref, token, nestedTo(DEEPEST_EXTENSION + 1), derivedFrom), /plain JSON/);
      await accept(files, ref, token, nestedTo(DEEPEST_EXTENSION), derivedFrom);
      assert.deepEqual((await stored(files, ref)).extensions?.["@a/x:k@1"], nestedObjects(DEEPEST_EXTENSION));
    },
  ],
  [
    "accepts an answer correcting thousands, which table@1 defines",
    async () => {
      const { files, ref } = await imported();
      const description = await stored(files, ref);
      const separating =
        (thousands: string | null) =>
        (part: DataPart): DataPart =>
          withTable(part, { ...tableOf(part), csv: { delimiter: ",", thousands } });
      const token = await storeDescription(files, ref, withFirstPart(description, separating(",")));
      await accept(files, ref, token, rebuiltOf(withFirstPart(description, separating(null))), await derivedOf(files, ref), { answer: settingAnswer("csv") });
      assert.deepEqual(tableOf(firstPart(await stored(files, ref)))["csv"], { delimiter: ",", thousands: null });
    },
  ],
]);

const DROP: AcceptOptions = { dropUnknown: true };
const CRAFTED_ITEMS = 2000;

describeCases("accept: dropUnknown drops lost content, and nothing else", [
  [
    "removes a part carrying unknown content, and the dataset is fresh",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(
        files,
        ref,
        withSecondPart(description, (part) => ({ ...part, annotations: { "@a/x:n@1": "x" } })),
      );
      await accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref), DROP);
      const after = await readVerified(files, ref);
      assert.deepEqual([after.result.state, after.description?.parts?.map((part) => part.id)], ["fresh", [PART_ID]]);
    },
  ],
  [
    "writes the rebuilt table in place of one whose unknown table, dialect, field or exclusion content it loses",
    async () => {
      await LOSING_TABLES.reduce(async (done, change) => {
        await done;
        const { files, ref, description } = await changedSales();
        const token = await storeDescription(
          files,
          ref,
          withFirstPart(description, (part) => withTable(part, change(tableOf(part)))),
        );
        await accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref), DROP);
        assert.deepEqual(tableOf(firstPart(await stored(files, ref))), tableOf(firstPart(description)));
      }, Promise.resolve());
    },
  ],
  [
    "removes a member carrying unknown content",
    async () => {
      const { files, ref, description } = await changedSales();
      const { token, rates } = await withRates(files, ref, description, { future: 1 });
      await accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref, [], [{ name: "rates.csv", describes: rates.describes }]), DROP);
      assert.equal((await stored(files, ref)).members, undefined);
    },
  ],
  [
    "refuses, with dropUnknown, to drop a member with unknown content that is no longer as the user was shown it",
    async () => {
      const changedPath = (error: unknown): boolean => error instanceof FilesChangedError && error.paths[0] === "artifacts/data/rates.csv";
      const absent = await changedSales();
      const { token } = await withRates(absent.files, absent.ref, absent.description, { future: 1 });
      absent.files.store.delete(RATES);
      const shownAbsent = await derivedOf(absent.files, absent.ref, [], [{ name: "rates.csv", describes: null }]);
      absent.files.store.set(RATES, "rate\n2\n");
      await refusesUnchanged(absent.files, () => accept(absent.files, absent.ref, token, rebuiltOf(absent.description), shownAbsent, DROP), changedPath);
      const present = await changedSales();
      const kept = await withRates(present.files, present.ref, present.description, { future: 1 });
      const shownPresent = await derivedOf(present.files, present.ref, [], [{ name: "rates.csv", describes: kept.rates.describes }]);
      present.files.store.set(RATES, "rate\n3\n");
      await refusesUnchanged(
        present.files,
        () => accept(present.files, present.ref, kept.token, rebuiltOf(present.description), shownPresent, DROP),
        changedPath,
      );
    },
  ],
  [
    "refuses, with dropUnknown, a token another writer has moved on from, so nothing the user was not shown is dropped",
    async () => {
      const { files, ref, description } = await changedSales();
      const shown = withSecondPart(description, (part) => ({ ...part, annotations: { "@a/x:n@1": "x" } }));
      const token = await storeDescription(files, ref, shown);
      await storeDescription(
        files,
        ref,
        withSecondPart(description, (part) => ({ ...part, annotations: { "@a/x:n@1": "x", "@a/x:m@1": "y" } })),
      );
      await refusesUnchanged(files, async () => accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref), DROP), DescriptionConflictError);
    },
  ],
  [
    "keeps, with dropUnknown, the unknown content of a primary snapshot whose bytes did not change",
    async () => {
      const { files, ref } = await imported();
      const current = await stored(files, ref);
      const keptSnapshot = { ...current.describes, future: 1 };
      const token = await storeDescription(
        files,
        ref,
        withSecondPart({ ...current, describes: keptSnapshot }, (part) => ({ ...part, annotations: { "@a/x:n@1": "x" } })),
      );
      await accept(files, ref, token, rebuiltOf(current), await derivedOf(files, ref), DROP);
      assert.deepEqual((await stored(files, ref)).describes, keptSnapshot);
    },
  ],
  [
    "replaces a primary snapshot holding unknown content when its bytes changed",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(files, ref, { ...description, describes: { ...description.describes, future: 1 } });
      const derivedFrom = await derivedOf(files, ref);
      await refusesUnchanged(files, () => accept(files, ref, token, rebuiltOf(description), derivedFrom), refusedFor(/needs dropUnknown/));
      await accept(files, ref, token, rebuiltOf(description), derivedFrom, DROP);
      assert.deepEqual((await stored(files, ref)).describes, derivedFrom.describes);
    },
  ],
  [
    "detaches an input holding unknown content only with both detachInputs and dropUnknown",
    async () => {
      const carriers: ((input: Record<string, unknown>) => Record<string, unknown>)[] = [
        (input) => ({ ...input, future: 1 }),
        (input) => ({ ...input, ref: { ...(isRecord(input["ref"]) ? input["ref"] : {}), future: 1 } }),
        (input) => ({ ...input, describes: { ...(isRecord(input["describes"]) ? input["describes"] : {}), future: 1 } }),
      ];
      await carriers.reduce(async (done, carry) => {
        await done;
        const { files, report } = await salesAndReport();
        const description = await stored(files, report.ref);
        const token = await storeDescription(files, report.ref, { ...description, inputs: (description.inputs ?? []).map((input) => carry({ ...input })) });
        files.store.set("data/report.csv", "total\n300\n");
        const derivedFrom = await derivedOf(files, report.ref);
        await refusesUnchanged(files, () => accept(files, report.ref, token, rebuiltOf(description), derivedFrom, DROP), refusedFor(/needs detachInputs/));
        await accept(files, report.ref, token, rebuiltOf(description), derivedFrom, { ...DROP, detachInputs: true });
        assert.equal((await stored(files, report.ref)).inputs, undefined);
      }, Promise.resolve());
    },
  ],
  [
    "still refuses replaced content and unknown meaning",
    async () => {
      const { files, ref, description } = await changedSales();
      const part = firstPart(description);
      const token = await storeDescription(
        files,
        ref,
        withFirstPart(description, (kept) => ({ ...kept, annotations: { "@a/x:n@1": "x" } })),
      );
      const derivedFrom = await derivedOf(files, ref);
      const replacing = rebuiltOf(withFirstPart(description, (kept) => ({ ...kept, annotations: { "@a/x:n@1": "y" } })));
      await refusesUnchanged(files, () => accept(files, ref, token, replacing, derivedFrom, DROP), refusedFor(/replaced/));
      const requiring = rebuiltOf({ ...description, parts: [{ ...part, requires: ["@a/x:p@1"] }] });
      await refusesUnchanged(files, () => accept(files, ref, token, requiring, derivedFrom, DROP), refusedFor(/requires @a\/x:p@1/));
      const upgrading = rebuiltOf({ ...description, parts: [{ ...part, extensions: TABLE2_EXTENSIONS }] });
      await refusesUnchanged(files, () => accept(files, ref, token, upgrading, derivedFrom, DROP), refusedFor(/table@2/));
    },
  ],
]);

/** A stored table holding unknown content, and a rebuilt one giving it a different value. */
const REPLACING_TABLES: [(table: Record<string, unknown>) => Record<string, unknown>, (table: Record<string, unknown>) => Record<string, unknown>][] = [
  [(table) => ({ ...table, future: 1 }), (table) => ({ ...table, future: 2 })],
  [(table) => ({ ...table, csv: { delimiter: ",", future: 1 } }), (table) => ({ ...table, csv: { delimiter: ",", future: 2 } })],
  [(table) => ({ ...table, fields: [field("A", { future: 1 }), field("B")] }), (table) => ({ ...table, fields: [field("A", { future: 2 }), field("B")] })],
  [
    (table) => ({ ...table, exclude: [{ range: "A3:B3", reason: "total", source: "user", future: 1 }] }),
    (table) => ({ ...table, exclude: [{ range: "A3:B3", reason: "total", source: "user", future: 2 }] }),
  ],
];

describeCases("accept: dropUnknown never replaces, never drops meaning, and takes snapshots as read", [
  [
    "refuses, with dropUnknown, a rebuilt table giving unknown table, dialect, field or exclusion content another value",
    async () => {
      await REPLACING_TABLES.reduce(async (done, [storedTable, rebuiltTable]) => {
        await done;
        const { files, ref, description } = await changedSales();
        const token = await storeDescription(
          files,
          ref,
          withFirstPart(description, (part) => withTable(part, storedTable(tableOf(part)))),
        );
        const rebuilt = rebuiltOf(withFirstPart(description, (part) => withTable(part, rebuiltTable(tableOf(part)))));
        await refusesUnchanged(files, async () => accept(files, ref, token, rebuilt, await derivedOf(files, ref), DROP), refusedFor(/replaced/));
      }, Promise.resolve());
    },
  ],
  [
    "refuses, with dropUnknown, a dataset-wide extension or table given another value; drops a dataset-wide table's unknown content",
    async () => {
      const { files, ref, description } = await changedSales();
      const table = tableOf(firstPart(description));
      const derivedFrom = await derivedOf(files, ref);
      const extended = await storeDescription(files, ref, { ...description, extensions: { "@a/x:k@1": { n: 1 }, "table@1": { ...table, future: 1 } } });
      const replacing = (extensions: Record<string, unknown>) => ({ ...rebuiltOf(description), extensions });
      await refusesUnchanged(files, () => accept(files, ref, extended, replacing({ "@a/x:k@1": { n: 2 } }), derivedFrom, DROP), refusedFor(/replaced/));
      await refusesUnchanged(
        files,
        () => accept(files, ref, extended, replacing({ "table@1": { ...table, future: 2 } }), derivedFrom, DROP),
        refusedFor(/replaced/),
      );
      await refusesUnchanged(
        files,
        () => accept(files, ref, extended, replacing({ "@a/x:k@1": { n: 1 }, "table@1": table }), derivedFrom),
        refusedFor(/needs dropUnknown/),
      );
      await accept(files, ref, extended, replacing({ "table@1": table }), derivedFrom, DROP);
      assert.deepEqual((await stored(files, ref)).extensions, { "@a/x:k@1": { n: 1 }, "table@1": table });
    },
  ],
  [
    "replaces, with dropUnknown, a kept member's snapshot holding unknown content when its bytes changed",
    async () => {
      const { files, ref, description } = await changedSales();
      files.store.set(RATES, "rate\n1\n");
      const shown = (await derivedOf(files, ref, ["rates.csv"])).members[0];
      assert.ok(shown !== undefined);
      const member = { name: "rates.csv", role: "rates", describes: { ...shown.describes, future: 1 } };
      const token = await storeDescription(files, ref, { ...description, members: [member] });
      files.store.set(RATES, "rate\n2\n");
      const derivedFrom = await derivedOf(files, ref, ["rates.csv"]);
      await accept(files, ref, token, rebuiltOf(await stored(files, ref)), derivedFrom, DROP);
      assert.deepEqual((await stored(files, ref)).members?.[0]?.describes, derivedFrom.members[0]?.describes);
    },
  ],
  [
    "refuses, with dropUnknown, removing a part whose meaning it does not know",
    async () => {
      const { files, ref, description } = await changedSales();
      const derivedFrom = await derivedOf(files, ref);
      await [{ requires: ["@a/x:p@1"] }, { extensions: TABLE2_EXTENSIONS }].reduce(async (done, meaning) => {
        await done;
        const token = await storeDescription(
          files,
          ref,
          withSecondPart(description, (part) => ({ ...part, ...meaning })),
        );
        await refusesUnchanged(files, () => accept(files, ref, token, rebuiltOf(description), derivedFrom, DROP), refusedFor(/requires|table@2/));
      }, Promise.resolve());
    },
  ],
  [
    "refuses a derivedFrom snapshot holding more than readFiles gives, so it cannot carry content into the write",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const derivedFrom = await derivedOf(files, ref);
      const carrying = { ...derivedFrom, describes: { ...derivedFrom.describes, future: 2 } };
      await [{}, { dropUnknown: false }, DROP].reduce(async (done, options) => {
        await done;
        await refusesUnchanged(files, () => accept(files, ref, token, rebuiltOf(description), carrying, options), /holds only sha256 and bytes/);
      }, Promise.resolve());
    },
  ],
  [
    "refuses with dropUnknown false, as when it is left out, a part removal that loses unknown content",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(
        files,
        ref,
        withSecondPart(description, (part) => ({ ...part, annotations: { "@a/x:n@1": "x" } })),
      );
      await refusesUnchanged(
        files,
        async () => accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref), { dropUnknown: false }),
        refusedFor(/needs dropUnknown/),
      );
    },
  ],
]);

const exclusion = (range: string, extra: Record<string, unknown>): Record<string, unknown> => ({ range, reason: "total", source: "user", ...extra });

describeCases("accept: an item's unknown content given another item's value is replaced, and derived snapshots are as read", [
  [
    "refuses, with dropUnknown, a field or exclusion given the value another one held",
    async () => {
      const pairs: [Record<string, unknown>, Record<string, unknown>][] = [
        [{ fields: [field("A", { future: 1 }), field("B", { future: 2 })] }, { fields: [field("A", { future: 2 }), field("B", { future: 2 })] }],
        [
          { exclude: [exclusion("A3:B3", { future: 1 }), exclusion("A4:B4", { future: 2 })] },
          { exclude: [exclusion("A3:B3", { future: 2 }), exclusion("A4:B4", { future: 2 })] },
        ],
      ];
      await pairs.reduce(async (done, [storedItems, rebuiltItems]) => {
        await done;
        const { files, ref, description } = await changedSales();
        const token = await storeDescription(
          files,
          ref,
          withFirstPart(description, (part) => withTable(part, { ...tableOf(part), ...storedItems })),
        );
        const rebuilt = rebuiltOf(withFirstPart(description, (part) => withTable(part, { ...tableOf(part), ...rebuiltItems })));
        await refusesUnchanged(files, async () => accept(files, ref, token, rebuilt, await derivedOf(files, ref), DROP), refusedFor(/replaced/));
      }, Promise.resolve());
    },
  ],
  [
    "refuses a kept or dropped member's derivedFrom snapshot holding more than readFiles gives, with or without dropUnknown",
    async () => {
      const { files, ref, description } = await changedSales();
      const { token, rates } = await withRates(files, ref, description);
      const carrying = { ...rates.describes, future: 2 };
      const kept = await derivedOf(files, ref, ["rates.csv"]);
      const keptCarrying = { ...kept, members: [{ name: "rates.csv", describes: carrying }] };
      const dropped = await derivedOf(files, ref, [], [{ name: "rates.csv", describes: carrying }]);
      const keeping = rebuiltOf(await stored(files, ref));
      await [{}, DROP].reduce(async (done, options) => {
        await done;
        await refusesUnchanged(files, () => accept(files, ref, token, keeping, keptCarrying, options), /holds only sha256 and bytes/);
        await refusesUnchanged(files, () => accept(files, ref, token, rebuiltOf(description), dropped, options), /holds only sha256 and bytes/);
      }, Promise.resolve());
    },
  ],
]);

/** Stores the first part's table with `storedItems`, then accepts it rebuilt with `rebuiltItems`. */
async function acceptItems(
  storedItems: Record<string, unknown>,
  rebuiltItems: Record<string, unknown>,
  options: AcceptOptions,
): Promise<{ files: Files; ref: DataRef; run: () => Promise<unknown> }> {
  const { files, ref, description } = await changedSales();
  const token = await storeDescription(
    files,
    ref,
    withFirstPart(description, (part) => withTable(part, { ...tableOf(part), ...storedItems })),
  );
  const rebuilt = rebuiltOf(withFirstPart(description, (part) => withTable(part, { ...tableOf(part), ...rebuiltItems })));
  const derivedFrom = await derivedOf(files, ref);
  return { files, ref, run: () => accept(files, ref, token, rebuilt, derivedFrom, options) };
}

const storedTableOf = async (files: Files, ref: DataRef): Promise<Record<string, unknown>> => tableOf(firstPart(await stored(files, ref)));

describeCases("accept: a replacement hidden among items is found, and a partial drop is not one", [
  [
    "refuses, with dropUnknown, a value hidden on an item that keeps another item's content",
    async () => {
      const cases: [Record<string, unknown>, Record<string, unknown>][] = [
        [{ fields: [field("A", { future: 1 }), field("B", { tag: 1 })] }, { fields: [field("A", { future: 2, tag: 1 }), field("B", { tag: 1 })] }],
        [
          { exclude: [exclusion("A3:B3", { future: 1 }), exclusion("A4:B4", { tag: 1 })] },
          { exclude: [exclusion("A3:B3", { future: 2, tag: 1 }), exclusion("A4:B4", { tag: 1 })] },
        ],
      ];
      await cases.reduce(async (done, [storedItems, rebuiltItems]) => {
        await done;
        const { files, run } = await acceptItems(storedItems, rebuiltItems, DROP);
        await refusesUnchanged(files, run, refusedFor(/replaced/));
      }, Promise.resolve());
    },
  ],
  [
    "drops, with dropUnknown, one field's content while another keeps its own, or one property of a field",
    async () => {
      const partial = await acceptItems(
        { fields: [field("A", { future: 1 }), field("B", { future: 2 })] },
        { fields: [field("A"), field("B", { future: 2 })] },
        DROP,
      );
      await partial.run();
      assert.deepEqual((await storedTableOf(partial.files, partial.ref))["fields"], [field("A"), field("B", { future: 2 })]);
      const oneProperty = await acceptItems(
        { fields: [field("A", { future: 1, extra: 2 }), field("B")] },
        { fields: [field("A", { future: 1 }), field("B")] },
        DROP,
      );
      await oneProperty.run();
      assert.deepEqual((await storedTableOf(oneProperty.files, oneProperty.ref))["fields"], [field("A", { future: 1 }), field("B")]);
    },
  ],
  [
    "accepts, without dropUnknown, rebuilt items giving a stored key a value again when nothing is lost",
    async () => {
      const { files, ref, run } = await acceptItems(
        { fields: [field("A", { future: 1 }), field("B")] },
        { fields: [field("A", { future: 1 }), field("B", { future: 1 })] },
        {},
      );
      await run();
      assert.deepEqual((await storedTableOf(files, ref))["fields"], [field("A", { future: 1 }), field("B", { future: 1 })]);
    },
  ],
  [
    "refuses, with dropUnknown, a dataset that requires an extension this writer does not know",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(files, ref, { ...description, requires: ["@a/x:p@1"] });
      await refusesUnchanged(
        files,
        async () => accept(files, ref, token, rebuiltOf(description), await derivedOf(files, ref), DROP),
        refusedFor(/requires @a\/x:p@1/),
      );
    },
  ],
]);

describeCases("accept: items matched exactly, whatever their order, and compared by structure", [
  [
    "keeps, without dropUnknown, items whose content another order would pair, in either order",
    async () => {
      const storedItems = { fields: [field("A", { future: 1 }), field("B", { tag: 1 })] };
      const rebuiltFields = [field("A", { future: 1, tag: 1 }), field("B", { future: 1 })];
      await [rebuiltFields, [...rebuiltFields].reverse()].reduce(async (done, fields) => {
        await done;
        const { files, ref, run } = await acceptItems(storedItems, { fields }, {});
        await run();
        assert.deepEqual((await storedTableOf(files, ref))["fields"], fields);
      }, Promise.resolve());
    },
  ],
  [
    "accepts, with dropUnknown, a rebuilt field adding a key no stored field held while another's content is dropped",
    async () => {
      const { files, ref, run } = await acceptItems(
        { fields: [field("A", { future: 1 }), field("B")] },
        { fields: [field("A", { added: 5 }), field("B")] },
        DROP,
      );
      await run();
      assert.deepEqual((await storedTableOf(files, ref))["fields"], [field("A", { added: 5 }), field("B")]);
    },
  ],
  [
    "refuses, with dropUnknown, two fields whose unknown values are crossed",
    async () => {
      const { files, run } = await acceptItems(
        { fields: [field("A", { future: 1, tag: 1 }), field("B", { future: 2, tag: 2 })] },
        { fields: [field("A", { future: 1, tag: 2 }), field("B", { future: 2, tag: 1 })] },
        DROP,
      );
      await refusesUnchanged(files, run, refusedFor(/replaced/));
    },
  ],
  [
    "compares nested unknown values by structure: a partial drop keeps an equal object, another object is a replacement",
    async () => {
      const kept = await acceptItems(
        { fields: [field("A", { future: { n: 1, m: 2 }, extra: 2 }), field("B")] },
        { fields: [field("A", { future: { m: 2, n: 1 } }), field("B")] },
        DROP,
      );
      await kept.run();
      assert.deepEqual((await storedTableOf(kept.files, kept.ref))["fields"], [field("A", { future: { m: 2, n: 1 } }), field("B")]);
      const other = await acceptItems(
        { fields: [field("A", { future: { n: 1 }, extra: 2 }), field("B")] },
        { fields: [field("A", { future: { n: 2 } }), field("B")] },
        DROP,
      );
      await refusesUnchanged(other.files, other.run, refusedFor(/replaced/));
    },
  ],
]);

describeCases("accept: a partial drop whose remaining content matches only in another order", [
  [
    "keeps, with dropUnknown, what each rebuilt field holds of one stored field, in either order",
    async () => {
      const storedFields = [field("A", { x: 1, y: 1 }), field("B", { x: 1, z: 1 })];
      const rebuiltFields = [field("A", { x: 1 }), field("B", { y: 1 })];
      await [
        [storedFields, rebuiltFields],
        [[...storedFields].reverse(), [...rebuiltFields].reverse()],
      ].reduce(async (done, [storedItems, fields]) => {
        await done;
        const { files, ref, run } = await acceptItems({ fields: storedItems }, { fields }, DROP);
        await run();
        assert.deepEqual((await storedTableOf(files, ref))["fields"], fields);
      }, Promise.resolve());
    },
  ],
]);

describeCases("accept: exclusions too many to compare are refused, not guessed", [
  [
    "refuses, with or without dropUnknown, exclusions crafted so matching them would be slow, and writes nothing",
    async () => {
      const repeat = (count: number, extra: Record<string, unknown>): Record<string, unknown>[] =>
        Array.from({ length: count }, () => exclusion("A3:B3", extra));
      const storedItems = { exclude: [...repeat(CRAFTED_ITEMS, { a: 1 }), ...repeat(CRAFTED_ITEMS, { b: 1 })] };
      const rebuiltItems = { exclude: [...repeat(CRAFTED_ITEMS, { a: 1, b: 1 }), ...repeat(CRAFTED_ITEMS, { a: 1 })] };
      await [{}, DROP].reduce(async (done, options) => {
        await done;
        const { files, run } = await acceptItems(storedItems, rebuiltItems, options);
        await refusesUnchanged(files, run, refusedFor(/too many to compare/));
      }, Promise.resolve());
    },
  ],
]);

describeCases("accept: an exclusion's own settings are corrected while its unknown content is dropped", [
  [
    "accepts, with dropUnknown, a rebuilt exclusion giving another reason and losing unknown content",
    async () => {
      const { files, ref, run } = await acceptItems(
        { exclude: [exclusion("A3:B3", { future: 1 })] },
        { exclude: [{ range: "A3:B3", reason: "subtotal", source: "user" }] },
        DROP,
      );
      await run();
      assert.deepEqual((await storedTableOf(files, ref))["exclude"], [{ range: "A3:B3", reason: "subtotal", source: "user" }]);
    },
  ],
]);

describeCases("accept: the replacement check is held to the matching budget too", [
  [
    "refuses, with dropUnknown, exclusions whose replacement check would take too long, and writes nothing",
    async () => {
      const repeat = (count: number, extra: Record<string, unknown>): Record<string, unknown>[] =>
        Array.from({ length: count }, () => exclusion("A3:B3", extra));
      const storedItems = { exclude: [...repeat(CRAFTED_ITEMS, { a: 1, b: 1, lost: 1 }), ...repeat(CRAFTED_ITEMS, { a: 1, lost: 1 })] };
      const rebuiltItems = { exclude: [...repeat(CRAFTED_ITEMS, { a: 1 }), ...repeat(CRAFTED_ITEMS, { b: 1 })] };
      const { files, run } = await acceptItems(storedItems, rebuiltItems, DROP);
      await refusesUnchanged(files, run, refusedFor(/too many to compare/));
    },
  ],
]);

describeCases("accept: an exclusion's unknown content is kept when the rebuilt reading keeps it", [
  [
    "accepts, without dropUnknown, a rebuilt exclusion holding the stored unknown content, and writes it",
    async () => {
      const kept = exclusion("A3:B3", { future: 1 });
      const { files, ref, run } = await acceptItems({ exclude: [kept] }, { exclude: [kept] }, {});
      await run();
      assert.deepEqual((await storedTableOf(files, ref))["exclude"], [kept]);
    },
  ],
]);

describeCases("accept: what dropUnknown does not drop", [
  [
    "keeps, with dropUnknown, a kept input's unknown content while another part's is dropped",
    async () => {
      const { files, report } = await salesAndReport();
      const description = await stored(files, report.ref);
      const inputs = (description.inputs ?? []).map((input) => ({ ...input, future: 1 }));
      const token = await storeDescription(
        files,
        report.ref,
        withSecondPart({ ...description, inputs }, (part) => ({ ...part, annotations: { "@a/x:n@1": "x" } })),
      );
      await accept(files, report.ref, token, rebuiltOf(description), await derivedOf(files, report.ref), DROP);
      assert.deepEqual((await stored(files, report.ref)).inputs, inputs);
    },
  ],
  [
    "treats a null unknown value as content: losing it needs dropUnknown, and replacing it is refused",
    async () => {
      const lost = await acceptItems({ fields: [field("A", { future: null }), field("B")] }, { fields: [field("A"), field("B")] }, {});
      await refusesUnchanged(lost.files, lost.run, refusedFor(/needs dropUnknown/));
      const replaced = await acceptItems({ fields: [field("A", { future: null }), field("B")] }, { fields: [field("A", { future: 1 }), field("B")] }, DROP);
      await refusesUnchanged(replaced.files, replaced.run, refusedFor(/replaced/));
    },
  ],
  [
    "refuses removing a kept part's whole table holding unknown content unless dropUnknown is given",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(
        files,
        ref,
        withFirstPart(description, (part) => withTable(part, { ...tableOf(part), future: 1 })),
      );
      const tableless = { ...rebuiltOf(description), parts: (rebuiltOf(description).parts ?? []).map((part) => ({ ...part, extensions: {} })) };
      const derivedFrom = await derivedOf(files, ref);
      await refusesUnchanged(files, () => accept(files, ref, token, tableless, derivedFrom), refusedFor(/needs dropUnknown/));
      await accept(files, ref, token, tableless, derivedFrom, DROP);
      assert.deepEqual(firstPart(await stored(files, ref)).extensions ?? {}, {});
    },
  ],
  [
    "refuses a rebuilt reading listing a part twice, in any letter case, before comparing it",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const rebuilt = rebuiltOf(description);
      const [part] = rebuilt.parts ?? [];
      assert.ok(part !== undefined);
      const twice = { ...rebuilt, parts: [part, { ...part, id: part.id.toUpperCase() }] };
      await refusesUnchanged(files, async () => accept(files, ref, token, twice, await derivedOf(files, ref), DROP), /lists a part twice/);
    },
  ],
]);

const NOTES_CSV = "data/notes.csv";
const UNKNOWN_KEYS_JSON = '{"__proto__":{"a":1},"constructor":2,"hasOwnProperty":3}';
/** Refuses, writing nothing, a rebuilt reading giving the unknown keys the `replaced` values. */
async function refusesReplacingUnknownKeys(replaced: string): Promise<void> {
  const { files, ref, description } = await changedSales();
  const token = await storeDescription(files, ref, withUnknownKeys(description, UNKNOWN_KEYS_JSON));
  const rebuilt = rebuiltOf(withUnknownKeys(description, replaced));
  await refusesUnchanged(
    files,
    async () => accept(files, ref, token, rebuilt, await derivedOf(files, ref)),
    refusedFor(/would have content this writer does not know replaced/),
  );
}

/** The same keys with one value replaced at a time. */
const REPLACED_KEYS_JSON = [
  '{"__proto__":{"a":2},"constructor":2,"hasOwnProperty":3}',
  '{"__proto__":{"a":1},"constructor":5,"hasOwnProperty":3}',
  '{"__proto__":{"a":1},"constructor":2,"hasOwnProperty":6}',
];
const CSV_SETTINGS: [string, unknown, unknown][] = [
  ["comment", "#", ";"],
  ["decimal", ".", ","],
  ["quote", '"', "'"],
  ["encoding", "utf-8", "shift_jis"],
];

/** The sales table holding unknown keys an object literal could not create as its own, valued from `json`. */
const withUnknownKeys = (description: DataDescription, json: string): DataDescription =>
  withFirstPart(description, (part) => withTable(part, { ...tableOf(part), ...JSON.parse(json) }));

describeCases("accept: cases left from the reviews of its options", [
  [
    "readFiles reads the member names as given, whatever the caller does to the list afterwards",
    async () => {
      const { files, ref } = await imported();
      files.store.set(RATES, "rate\n1\n");
      const names = ["rates.csv"];
      const pending = readFiles(files, ref, names);
      names.splice(0, 1, "missing.csv");
      assert.deepEqual([...(await pending).members.keys()], ["rates.csv"]);
    },
  ],
  [
    "names every dropped member that changed since it was shown",
    async () => {
      const { files, ref, description } = await changedSales();
      const { token, read } = await withTwoMembers(files, ref);
      const shown = { ...(await derivedOf(files, ref)), discarded: read.members };
      files.store.set(RATES, "rate\n2\n");
      files.store.set(NOTES_CSV, "n\n2\n");
      await refusesUnchanged(
        files,
        () => accept(files, ref, token, rebuiltOf(description), shown),
        (error: unknown) =>
          error instanceof FilesChangedError && isDeepStrictEqual([...error.paths].sort(), ["artifacts/data/notes.csv", "artifacts/data/rates.csv"]),
      );
    },
  ],
  [
    "matches the members it was derived from by name, whatever order they are given in",
    async () => {
      const { files, ref } = await changedSales();
      const { token, read } = await withTwoMembers(files, ref);
      const derivedFrom = { ...read, members: [...read.members].reverse() };
      await accept(files, ref, token, rebuiltOf(await stored(files, ref)), derivedFrom);
      assert.equal((await readVerified(files, ref)).result.state, "fresh");
    },
  ],
  [
    "refuses a rebuilt part moving to a major of table other than 2",
    async () => {
      await refusesRebuiltAs((description) => rebuiltOf(withFirstPart(description, (part) => ({ ...part, extensions: { "table@3": {} } }))), /table@3/);
    },
  ],
  [
    "writes the kind the rebuilt reading gives a kept part",
    async () => {
      const { files, token, ref, description } = await changedSales();
      await accept(files, ref, token, rebuiltOf(withFirstPart(description, (part) => ({ ...part, kind: "grid" }))), await derivedOf(files, ref));
      assert.equal(firstPart(await stored(files, ref)).kind, "grid");
    },
  ],
  [
    "refuses removing a part whose only unknown meaning is a requires",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(
        files,
        ref,
        withFirstPart(description, (part) => ({ ...part, requires: ["table@1", "@a/x:p@1"] })),
      );
      const removed = { ...rebuiltOf(description), parts: [] };
      await refusesUnchanged(files, async () => accept(files, ref, token, removed, await derivedOf(files, ref)), refusedFor(/requires @a\/x:p@1/));
    },
  ],
  [
    "accepts an answer correcting the comment, decimal, quote or encoding setting",
    async () => {
      await CSV_SETTINGS.reduce(async (done, [setting, before, after]) => {
        await done;
        const { files, ref } = await imported();
        const description = await stored(files, ref);
        const dialect =
          (value: unknown) =>
          (part: DataPart): DataPart =>
            withTable(part, { ...tableOf(part), csv: { delimiter: ",", [setting]: value } });
        const token = await storeDescription(files, ref, withFirstPart(description, dialect(before)));
        await accept(files, ref, token, rebuiltOf(withFirstPart(description, dialect(after))), await derivedOf(files, ref), { answer: settingAnswer("csv") });
        const table = tableOf(firstPart(await stored(files, ref)));
        assert.deepEqual([table["csv"], table["confirmed"]], [{ delimiter: ",", [setting]: after }, ["csv"]], setting);
      }, Promise.resolve());
    },
  ],
  [
    "refuses an answer setting a value on a field after the first",
    async () => {
      const { files, token, ref } = await imported();
      const answer: ConfirmChange = {
        parts: [
          {
            part: PART_ID,
            fields: [
              { column: "A", confirm: ["role"] },
              { column: "B", set: { unit: "USD" } },
            ],
          },
        ],
      };
      const run = async (): Promise<unknown> => accept(files, ref, token, rebuiltOf(await stored(files, ref)), await derivedOf(files, ref), { answer });
      await refusesUnchanged(files, run, /only names what was answered/);
    },
  ],
  [
    "refuses a structural answer with dropUnknown on changed data, writing nothing",
    async () => {
      const { files, token, ref, description } = await changedSales();
      const run = async (): Promise<unknown> =>
        accept(files, ref, token, correctedHeader(description), await derivedOf(files, ref), { ...HEADER_ANSWER, ...DROP });
      await refusesUnchanged(files, run, DataChangedError);
    },
  ],
  [
    "keeps unknown keys named __proto__, constructor and hasOwnProperty, and refuses giving one another value",
    async () => {
      const { files, ref, description } = await changedSales();
      const token = await storeDescription(files, ref, withUnknownKeys(description, UNKNOWN_KEYS_JSON));
      await accept(files, ref, token, rebuiltOf(withUnknownKeys(description, UNKNOWN_KEYS_JSON)), await derivedOf(files, ref));
      const written = await storedTableOf(files, ref);
      assert.deepEqual(
        ["__proto__", "constructor", "hasOwnProperty"].map((key) => Object.hasOwn(written, key) && JSON.stringify(written[key])),
        ['{"a":1}', "2", "3"],
      );
      await REPLACED_KEYS_JSON.reduce(async (done, replaced) => {
        await done;
        await refusesReplacingUnknownKeys(replaced);
      }, Promise.resolve());
    },
  ],
  [
    "refuses a late token alongside a valid keepConfirmed claim, writing nothing",
    async () => {
      const { files, token, ref } = await imported();
      await confirm(files, ref, token, { parts: [{ part: PART_ID, settings: ["range"] }] });
      const keepConfirmed: ConfirmChange = { parts: [{ part: PART_ID, settings: ["range"] }] };
      const run = async (): Promise<unknown> => accept(files, ref, token, rebuiltOf(await stored(files, ref)), await derivedOf(files, ref), { keepConfirmed });
      await refusesUnchanged(files, run, DescriptionConflictError);
    },
  ],
  [
    "refuses with a RangeError a stored number JSON cannot hold, which it would write as null, writing nothing",
    async () => {
      const { files, token, ref } = await importedWithOverflow();
      files.store.set(PRIMARY, NEW_CSV);
      const run = async (): Promise<unknown> => accept(files, ref, token, rebuiltOf(await stored(files, ref)), await derivedOf(files, ref));
      await refusesUnchanged(files, run, refusedAsNonFinite(/holds Infinity at "big"/));
    },
  ],
]);
