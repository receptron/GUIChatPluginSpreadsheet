// What the openpyxl fixture tests share: a fixture workbook (fixtures/<folder>/), opened as the plugin opens a file,
// beside what openpyxl read back from it.

import { readFileSync } from "node:fs";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { parseSingleCellRef } from "agentcalc/internal/formulaRefs";
import { bytesFiles } from "./xlsxBooks.js";

/** `fixtures/<folder>/<file>`, which a generator wrote from what openpyxl read, parsed. */
export const openpyxlReading = (folder: string, file: string): unknown =>
  JSON.parse(readFileSync(new URL(`fixtures/${folder}/${file}`, import.meta.url), "utf8"));

/** The first sheet's rows and the import's note, opening `fixtures/<folder>/<file>` as the artifact `name`. */
export async function openedFixture(folder: string, file: string, name: string): Promise<{ data: unknown[][]; note: string }> {
  const bytes = new Uint8Array(readFileSync(new URL(`fixtures/${folder}/${file}`, import.meta.url)));
  const book = await openedWorkbook({ file: `artifacts/${name}` }, bytesFiles({ [name]: bytes }));
  return { data: book.sheets[0]?.data ?? [], note: book.note };
}

/** The cell at A1-style `ref` in `data`; undefined for a reference it cannot read. */
export const cellAtRef = (data: unknown[][], ref: string): unknown => {
  const at = parseSingleCellRef(ref);
  return at === null ? undefined : data[at.row]?.[at.col];
};
