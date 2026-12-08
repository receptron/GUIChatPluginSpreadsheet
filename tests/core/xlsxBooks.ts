// Excel workbooks built with SheetJS for the import tests, and a host whose `files.artifacts` holds them as bytes.

import * as XLSX from "xlsx";
import type { FileOps, ToolContext } from "gui-chat-protocol";

export type BookSheet = Record<string, XLSX.CellObject | string | XLSX.Range[] | undefined>;

/** A workbook of `sheets` in order, written as .xlsx bytes and read back as SheetJS reads a file. */
export function xlsxBytes(sheets: readonly (readonly [string, BookSheet])[], workbookProps: XLSX.WBProps = {}): Uint8Array {
  const workbook = XLSX.utils.book_new();
  sheets.forEach(([name, sheet]) => XLSX.utils.book_append_sheet(workbook, sheet, name));
  workbook.Workbook = { ...workbook.Workbook, ...workbookProps };
  return new Uint8Array(XLSX.write(workbook, { type: "array", bookType: "xlsx" }));
}

/** `bytes` read as the import reads a file. */
export const readBook = (bytes: Uint8Array): XLSX.WorkBook => XLSX.read(bytes, { type: "array", cellFormula: true, cellNF: true, xlfn: true });

/** In-memory `files.artifacts` holding binary files, keyed by the artifacts-relative path. */
export function bytesFiles(initial: Record<string, Uint8Array> = {}): FileOps & { store: Map<string, Uint8Array> } {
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
    stat: async (rel) => ({ mtimeMs: 0, size: (await readBytes(rel)).length }),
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
