// Datasets for the data-description tests: a CSV and its description in an in-memory host.

import { WriteConflictError, type DataRef, type FileOps } from "gui-chat-protocol";
import assert from "node:assert/strict";
import { sha256Hex } from "../../src/core/contentVersion.js";
import { importData, type ImportDraft } from "../../src/core/dataDescription/importData.js";
import { readVerified } from "../../src/core/dataDescription/readVerified.js";
import { DESCRIPTION_SCHEMA, type DataDescription, type Snapshot } from "../../src/core/dataDescription/types.js";
import { memoryFiles } from "./memoryFiles.js";
import type { WriteIf } from "../../src/core/dataDescription/writeIf.js";

export const SALES_ID = "0b6f2b8e-7c1a-4d55-9f0e-2a3b4c5d6e7f";
const REPORT_ID = "1c7a3c9f-8d2b-4e66-a01f-3b4c5d6e7f80";
export const PART_ID = "2d8b4d0a-9e3c-4f77-b12a-4c5d6e7f8091";
export const SALES_CSV = "month,revenue\nJan,100\nFeb,150\n";
export const SALES_REF: DataRef = { id: SALES_ID, path: "artifacts/data/sales.csv" };
export const REPORT_REF: DataRef = { id: REPORT_ID, path: "artifacts/data/report.csv" };

export const snapshotOf = async (text: string): Promise<Snapshot> => {
  const bytes = new TextEncoder().encode(text);
  return { sha256: await sha256Hex(bytes), bytes: bytes.length };
};

const tablePart = (): DataDescription["parts"] => [
  {
    id: PART_ID,
    kind: "table",
    extensions: {
      "table@1": {
        range: "A1:B3",
        headerRows: 1,
        csv: { delimiter: "," },
        fields: [
          { column: "A", role: "label" },
          { column: "B", role: "value", unit: "JPY" },
        ],
      },
    },
  },
];

export const csvDescription = async (id: string, text: string, extra: Partial<DataDescription> = {}): Promise<DataDescription> => ({
  schema: DESCRIPTION_SCHEMA,
  id,
  format: "text/csv",
  interpretation: "reading-1",
  describes: await snapshotOf(text),
  parts: tablePart(),
  ...extra,
});

/** A host holding `sales.csv` and its description, plus whatever else is given. */
export async function salesHost(extra: Record<string, string> = {}): Promise<ReturnType<typeof memoryFiles>> {
  const description = await csvDescription(SALES_ID, SALES_CSV);
  return memoryFiles({ "data/sales.csv": SALES_CSV, "data/sales.csv.gcmeta.json": JSON.stringify(description), ...extra });
}

/** Adds `report.csv`, derived from `sales.csv` as it is now in `files`. */
export async function addReport(files: ReturnType<typeof memoryFiles>, reportText: string, extra: Partial<DataDescription> = {}): Promise<void> {
  const sales = await csvDescription(SALES_ID, SALES_CSV);
  const inputs = [{ ref: SALES_REF, describes: sales.describes, interpretation: sales.interpretation }];
  const report = await csvDescription(REPORT_ID, reportText, { inputs, ...extra });
  files.store.set("data/report.csv", reportText);
  files.store.set("data/report.csv.gcmeta.json", JSON.stringify(report));
}

/** `memoryFiles` with a `writeIf` that compares and sets with no await in between, as a host's lock would. */
export function writableFiles(initial: Record<string, string> = {}): FileOps & { store: Map<string, string>; writeIf: WriteIf } {
  const files = memoryFiles(initial);
  const writeIf: WriteIf = async (rel, content, expect) => {
    const before = files.store.get(rel);
    const text = typeof content === "string" ? content : new TextDecoder().decode(content);
    const [stored, written] = await Promise.all([
      before === undefined ? null : sha256Hex(new TextEncoder().encode(before)),
      sha256Hex(new TextEncoder().encode(text)),
    ]);
    const matches = expect === "absent" ? before === undefined : stored === expect.sha256;
    if (!matches || files.store.get(rel) !== before) throw new WriteConflictError(rel);
    files.store.set(rel, text);
    return { sha256: written };
  };
  return { ...files, writeIf };
}

/** How many times a host was asked to look, read or change something. */
export interface HostCalls {
  read: number;
  readDir: number;
  stat: number;
  exists: number;
  readBytes: number;
  write: number;
  writeIf: number;
  unlink: number;
}

export const NO_CALLS: HostCalls = { read: 0, readDir: 0, stat: 0, exists: 0, readBytes: 0, write: 0, writeIf: 0, unlink: 0 };

/** `files` with every look, read and change counted in `calls`, attempts that fail included. */
export function countingCalls(files: ReturnType<typeof writableFiles>): { host: ReturnType<typeof writableFiles>; calls: HostCalls } {
  const calls: HostCalls = { ...NO_CALLS };
  const host: ReturnType<typeof writableFiles> = {
    ...files,
    read: async (...args: Parameters<FileOps["read"]>) => ((calls.read += 1), files.read(...args)),
    readDir: async (...args: Parameters<FileOps["readDir"]>) => ((calls.readDir += 1), files.readDir(...args)),
    stat: async (...args: Parameters<FileOps["stat"]>) => ((calls.stat += 1), files.stat(...args)),
    exists: async (...args: Parameters<FileOps["exists"]>) => ((calls.exists += 1), files.exists(...args)),
    readBytes: async (...args: Parameters<FileOps["readBytes"]>) => ((calls.readBytes += 1), files.readBytes(...args)),
    write: async (...args: Parameters<FileOps["write"]>) => ((calls.write += 1), files.write(...args)),
    writeIf: async (...args: Parameters<WriteIf>) => ((calls.writeIf += 1), files.writeIf(...args)),
    unlink: async (...args: Parameters<FileOps["unlink"]>) => ((calls.unlink += 1), files.unlink(...args)),
  };
  return { host, calls };
}

export const BYTES = new TextEncoder().encode(SALES_CSV);

/** The sales description without what `importData` fills in. */
export async function draft(extra: Partial<ImportDraft> = {}): Promise<ImportDraft> {
  const { schema, id, describes, interpretation, ...rest } = await csvDescription(SALES_ID, SALES_CSV);
  assert.ok(schema && id && describes && interpretation);
  return { ...rest, ...extra };
}

/** `sales.csv` imported into `artifacts/data` of a writable host. */
export async function imported(extra: Partial<ImportDraft> = {}): Promise<{ files: ReturnType<typeof writableFiles>; token: string; ref: DataRef }> {
  const files = writableFiles();
  const { ref, token } = await importData(files, "artifacts/data", "sales.csv", BYTES, await draft(extra));
  return { files, token, ref };
}

/** The description `readVerified` finds at `ref`; fails when there is none it can use. */
export async function stored(files: FileOps, ref: DataRef): Promise<DataDescription> {
  const { description } = await readVerified(files, ref);
  assert.ok(description !== null);
  return description;
}

/** Asserts `run` rejects with `error` and leaves the store as it was. */
export async function refusesUnchanged(
  files: ReturnType<typeof writableFiles>,
  run: () => Promise<unknown>,
  error: Parameters<typeof assert.rejects>[1],
): Promise<void> {
  const before = new Map(files.store);
  await assert.rejects(run(), error);
  assert.deepEqual(files.store, before);
}

/** The imported sales description with an unknown property holding `1e400`, which `JSON.parse` reads as Infinity; returns a token for it. */
export async function importedWithOverflow(): Promise<{ files: ReturnType<typeof writableFiles>; token: string; ref: DataRef }> {
  const { files, ref } = await imported();
  const key = "data/sales.csv.gcmeta.json";
  files.store.set(key, files.store.get(key)?.replace(/\}$/, ',"extra":{"big":1e400}}') ?? "");
  return { files, ref, token: (await readVerified(files, ref)).token ?? "" };
}

/** A rejection check: the write's refusal of a number JSON would write as null. */
export const refusedAsNonFinite =
  (pattern: RegExp) =>
  (error: unknown): boolean => {
    assert.ok(error instanceof RangeError);
    assert.match(error.message, pattern);
    return true;
  };
