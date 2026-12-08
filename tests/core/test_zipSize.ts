import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { zipUnpackedBytes } from "../../src/core/zipSize.js";
import { firstEntryAt, withDeclaredSize, xlsxBytes } from "./xlsxBooks.js";

const END_RECORD_BYTES = 22;
const EXCEL_SAVED = new URL("./fixtures/xlsx/", import.meta.url);
const ROWS = 400;

const rows = Array.from({ length: ROWS }, (_, row) => [row, `text ${row}`, row * 2]);
const stored = xlsxBytes([["Data", XLSX.utils.aoa_to_sheet(rows)]]);
const compressedBook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(compressedBook, XLSX.utils.aoa_to_sheet(rows), "Data");
const book = new Uint8Array(XLSX.write(compressedBook, { type: "array", bookType: "xlsx", compression: true }));

// SheetJS adds a marker entry of its own (`Sh33tJ5`) to the files it lists; the package's parts are its paths, binary
// ones (`printerSettings1.bin`) included.
const PACKAGE_PART = /\.(?:xml|rels|bin)$/;

/** The unpacked bytes SheetJS holds for each part of `bytes`: what unpacking really gives. */
function unpackedBySheetJs(bytes: Uint8Array): number {
  const files: unknown = Reflect.get(XLSX.read(bytes, { type: "array", bookFiles: true }), "files");
  const record = typeof files === "object" && files !== null ? Object.entries(files) : [];
  const entries = record.filter(([part]) => PACKAGE_PART.test(part)).map(([, entry]: [string, unknown]) => entry);
  return entries.reduce<number>((total, entry) => {
    const content: unknown = typeof entry === "object" && entry !== null ? Reflect.get(entry, "content") : undefined;
    return total + (content instanceof Uint8Array ? content.length : 0);
  }, 0);
}

describe("zipUnpackedBytes", () => {
  it("adds up what each part unpacks to, as unpacking it gives", () => {
    assert.equal(zipUnpackedBytes(book), unpackedBySheetJs(book));
    assert.ok((zipUnpackedBytes(book) ?? 0) > book.length, "a compressed workbook unpacks to more than it holds");
    assert.equal(zipUnpackedBytes(stored), unpackedBySheetJs(stored));
  });

  it("agrees with unpacking on every workbook Excel saved", () => {
    const files = readdirSync(EXCEL_SAVED).filter((name) => name.endsWith(".xlsx"));
    assert.ok(files.length > 0);
    files.forEach((name) => {
      const bytes = new Uint8Array(readFileSync(new URL(name, EXCEL_SAVED)));
      assert.equal(zipUnpackedBytes(bytes), unpackedBySheetJs(bytes), name);
    });
  });

  it("reads a package after a comment, and inside a larger buffer", () => {
    const comment = new TextEncoder().encode("saved by a tool");
    const commented = new Uint8Array([...book, ...comment]);
    new DataView(commented.buffer).setUint16(book.length - 2, comment.length, true);
    assert.equal(zipUnpackedBytes(commented), zipUnpackedBytes(book));
    const padded = new Uint8Array(book.length + 8);
    padded.set(book, 8);
    assert.equal(zipUnpackedBytes(padded.subarray(8)), zipUnpackedBytes(book));
  });

  it("reports a declared size as the file declares it, so a package claiming a huge part is seen before unpacking", () => {
    const huge = withDeclaredSize(book, 0xfffffff0);
    assert.ok((zipUnpackedBytes(huge) ?? 0) >= 0xfffffff0);
  });

  it("is null for no package, a cut directory, a damaged entry and a zip64 size", () => {
    assert.equal(zipUnpackedBytes(new Uint8Array()), null);
    assert.equal(zipUnpackedBytes(new TextEncoder().encode("PK\x03\x04 not really a zip")), null);
    assert.equal(zipUnpackedBytes(book.slice(0, book.length - END_RECORD_BYTES - 1)), null);
    const damaged = book.slice();
    damaged[firstEntryAt(damaged)] = 0;
    assert.equal(zipUnpackedBytes(damaged), null);
    assert.equal(zipUnpackedBytes(withDeclaredSize(book, 0xffffffff)), null);
  });
});
