import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { cfbRoot, sectorChain } from "../../src/core/cfbStreams.js";
import { lcgRandom } from "../engine/seededRandom.js";

const XLS = new URL("./fixtures/xls/", import.meta.url);
const ELAPSED_LIMIT_MS = 2000;
const SECTOR_BYTES = 512;
const FIRST_DIRECTORY = 48;
const HEADER_DIFAT = 76;

/** A compound file of `streams`, as SheetJS writes one. */
function compoundFile(streams: Record<string, Uint8Array>): Uint8Array {
  const container = XLSX.CFB.utils.cfb_new();
  Object.entries(streams).forEach(([name, content]) => XLSX.CFB.utils.cfb_add(container, name, content));
  return new Uint8Array(XLSX.CFB.write(container, { type: "array" }));
}

/** What SheetJS's own reader finds at the root: the entries' names and each stream's bytes. */
function sheetJsRoot(bytes: Uint8Array): Map<string, Uint8Array | null> {
  const container = XLSX.CFB.read(bytes, { type: "array" });
  const rootNames = container.FullPaths.filter((path: string) => /^[^/]+\/[^/]+\/?$/.test(path)).map((path: string) => path.split("/")[1] ?? "");
  return new Map(
    rootNames.map((name: string) => {
      const content = XLSX.CFB.find(container, `/${name}`)?.content;
      return [name, content instanceof Uint8Array ? content : null];
    }),
  );
}

const word32 = (bytes: Uint8Array, at: number): number => new DataView(bytes.buffer, bytes.byteOffset).getUint32(at, true);

describe("sectorChain: a chain of sectors followed once each", () => {
  it("follows a chain to its end mark, and stops at a sector out of range or already taken", () => {
    const next = new Map([
      [0, 2],
      [2, 5],
      [5, 0xfffffffe],
    ]);
    assert.deepEqual(
      sectorChain(0, (sector) => next.get(sector) ?? 0xfffffffe, 10),
      [0, 2, 5],
    );
    assert.deepEqual(
      sectorChain(0, (sector) => next.get(sector) ?? 0xfffffffe, 4),
      [0, 2],
    );
    assert.deepEqual(
      sectorChain(1, (sector) => (sector + 1) % 3, 10),
      [1, 2, 0],
    );
    assert.deepEqual(
      sectorChain(0xfffffffe, () => 0, 10),
      [],
    );
  });
});

describe("cfbRoot: an .xls file's compound file read as SheetJS reads it", () => {
  it("finds the root entries and streams SheetJS finds in every .xls fixture", () => {
    readdirSync(XLS)
      .filter((name) => name.endsWith(".xls"))
      .forEach((name) => {
        const bytes = new Uint8Array(readFileSync(new URL(name, XLS)));
        const ours = cfbRoot(bytes);
        assert.ok(ours, name);
        const theirs = sheetJsRoot(bytes);
        assert.deepEqual(ours.names.toSorted(), [...theirs.keys()].toSorted(), name);
        theirs.forEach((content, entry) => content && assert.deepEqual(ours.stream(entry), new Uint8Array(content), `${name} ${entry}`));
      });
  });

  it("reads generated compound files of small and large streams as SheetJS does (seed 20261210)", () => {
    const random = lcgRandom(20261210);
    Array.from({ length: 60 }).forEach((_, round) => {
      const sizes = Array.from({ length: 1 + Math.floor(random() * 5) }, () => Math.floor(random() * (random() < 0.5 ? 4096 : 40000)));
      const streams = Object.fromEntries(sizes.map((size, index) => [`S${index}`, Uint8Array.from({ length: size }, () => Math.floor(random() * 256))]));
      const bytes = compoundFile(streams);
      const ours = cfbRoot(bytes);
      assert.ok(ours, `round ${round}`);
      Object.entries(streams).forEach(([name, content]) => assert.deepEqual(ours.stream(name.toLowerCase()), content, `round ${round} ${name}`));
      assert.deepEqual(ours.names.toSorted(), [...sheetJsRoot(bytes).keys()].toSorted());
    });
  });

  it("is null for what is not a compound file: other bytes, a cut header, an unknown version", () => {
    const bytes = compoundFile({ Workbook: new Uint8Array(10) });
    assert.equal(cfbRoot(new Uint8Array()), null);
    assert.equal(cfbRoot(new TextEncoder().encode("<html></html>")), null);
    assert.equal(cfbRoot(bytes.subarray(0, 300)), null);
    const version5 = bytes.slice();
    version5[26] = 5;
    assert.equal(cfbRoot(version5), null);
    assert.equal(cfbRoot(bytes)?.stream("Missing"), null);
  });

  it("reads a stream whose sector chain loops back on itself once, without looping", () => {
    const bytes = compoundFile({ Workbook: new Uint8Array(20000).fill(7) });
    const fatSector = word32(bytes, HEADER_DIFAT);
    const fatAt = (fatSector + 1) * SECTOR_BYTES;
    // Every sector of the FAT now leads to the first: each chain is a loop.
    Array.from({ length: SECTOR_BYTES / 4 }).forEach((_, index) => new DataView(bytes.buffer).setUint32(fatAt + index * 4, index === 0 ? 1 : 0, true));
    const started = performance.now();
    const root = cfbRoot(bytes);
    const stream = root?.stream("Workbook") ?? new Uint8Array();
    assert.ok(stream.length <= bytes.length);
    assert.ok(performance.now() - started < ELAPSED_LIMIT_MS);
  });

  it("reads a directory whose entries point at each other, visiting each once", () => {
    const bytes = compoundFile({ Workbook: new Uint8Array(20000), Other: new Uint8Array(10) });
    const directoryAt = (word32(bytes, FIRST_DIRECTORY) + 1) * SECTOR_BYTES;
    const view = new DataView(bytes.buffer);
    Array.from({ length: 4 }).forEach((_, index) => {
      view.setUint32(directoryAt + index * 128 + 68, (index + 1) % 4, true);
      view.setUint32(directoryAt + index * 128 + 72, index, true);
    });
    const started = performance.now();
    assert.ok(cfbRoot(bytes) !== null);
    assert.ok(performance.now() - started < ELAPSED_LIMIT_MS);
  });
});
