// Excel workbooks built with SheetJS for the import tests, and a host whose `files.artifacts` holds them as bytes.

import * as XLSX from "xlsx";
import type { FileOps, ToolContext } from "gui-chat-protocol";
import { workbookImport, type StoredXlsxWorkbook } from "../../src/core/xlsxWorkbook.js";
import { toEngineSheet } from "../../src/core/engineSheets.js";
import { calculateSheet, type SheetData } from "agentcalc/internal/index";

export type BookSheet = Record<string, XLSX.CellObject | string | XLSX.Range[] | undefined>;

/** A workbook of `sheets` in order, written as .xlsx bytes and read back as SheetJS reads a file. */
export function xlsxBytes(sheets: readonly (readonly [string, BookSheet])[], workbookProps: XLSX.WBProps = {}): Uint8Array {
  const workbook = XLSX.utils.book_new();
  sheets.forEach(([name, sheet]) => XLSX.utils.book_append_sheet(workbook, sheet, name));
  workbook.Workbook = { ...workbook.Workbook, ...workbookProps };
  return new Uint8Array(XLSX.write(workbook, { type: "array", bookType: "xlsx" }));
}

/** The package's parts as text, by path. */
export function packageParts(bytes: Uint8Array): Map<string, string> {
  const files: unknown = Reflect.get(XLSX.read(bytes, { type: "array", bookFiles: true }), "files");
  const decoded = Object.entries(files ?? {}).map(([path, entry]): [string, string] => {
    const content: unknown = Reflect.get(entry ?? {}, "content");
    return [path.replace(/^\//, ""), content instanceof Uint8Array ? new TextDecoder().decode(content) : ""];
  });
  return new Map(decoded);
}

/** `bytes` read as the import reads a file. */
export const readBook = (bytes: Uint8Array): XLSX.WorkBook =>
  XLSX.read(bytes, { type: "array", cellFormula: true, cellNF: true, xlfn: true, cellStyles: true, bookFiles: true });

/** Every calculated cell of `book`, by sheet and place, as JSON. */
export function calculatedCells(book: StoredXlsxWorkbook): Map<string, string> {
  const engineSheets: SheetData[] = workbookImport(book).sheets.map(toEngineSheet);
  return new Map(
    engineSheets.flatMap((sheet) =>
      calculateSheet(sheet, engineSheets, { skipFormatting: true }).data.flatMap((row, rowIndex) =>
        row.map((value, col): [string, string] => [`${sheet.name}!${rowIndex}:${col}`, JSON.stringify(value)]),
      ),
    ),
  );
}

/** In-memory `files.artifacts` holding binary files, keyed by the artifacts-relative path; `sizes` overrides what stat reports. */
export function bytesFiles(initial: Record<string, Uint8Array> = {}, sizes: Record<string, number> = {}): FileOps & { store: Map<string, Uint8Array> } {
  const store = new Map(Object.entries(initial));
  const readBytes = async (rel: string): Promise<Uint8Array> => {
    const content = store.get(rel);
    if (content === undefined) throw new Error(`ENOENT: ${rel}`);
    return content;
  };
  return {
    store,
    readBytes,
    read: async (rel) => new TextDecoder().decode(await readBytes(rel)),
    write: async (rel, content) => {
      store.set(rel, typeof content === "string" ? new TextEncoder().encode(content) : content);
    },
    readDir: async () => [],
    stat: async (rel) => ({ mtimeMs: 0, size: sizes[rel] ?? (await readBytes(rel)).length }),
    exists: async (rel) => store.has(rel),
    unlink: async (rel) => {
      store.delete(rel);
    },
  };
}

export const filesContext = (artifacts: FileOps): ToolContext => {
  const context: ToolContext & { files: { artifacts: FileOps } } = { files: { artifacts } };
  return context;
};

const ENTRY_SIGNATURE = [0x50, 0x4b, 0x01, 0x02];
const ENTRY_UNPACKED_SIZE = 24;

/** Where the first entry of a zip package's directory starts. */
export const firstEntryAt = (bytes: Uint8Array): number => bytes.findIndex((_, at) => ENTRY_SIGNATURE.every((byte, index) => bytes[at + index] === byte));

/** `bytes` with the first directory entry's declared unpacked size set to `size`, as a zip bomb could declare it. */
export function withDeclaredSize(bytes: Uint8Array, size: number): Uint8Array {
  const changed = bytes.slice();
  new DataView(changed.buffer).setUint32(firstEntryAt(changed) + ENTRY_UNPACKED_SIZE, size, true);
  return changed;
}
