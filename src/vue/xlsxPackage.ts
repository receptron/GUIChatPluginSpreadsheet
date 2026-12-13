// The parts of an .xlsx package (a zip) read and written as text, through the zip reader SheetJS
// ships (its CFB library, typed `any` there, so each result is checked before use).

import * as XLSX from "xlsx";
import { isRecord } from "agentcalc/internal/guards";

interface ZipEntry {
  content: unknown;
}

interface ZipContainer {
  FullPaths: string[];
  FileIndex: ZipEntry[];
}

const isZipContainer = (value: unknown): value is ZipContainer =>
  isRecord(value) && Array.isArray(value["FullPaths"]) && Array.isArray(value["FileIndex"]) && value["FileIndex"].every(isRecord);

const entryAt = (zip: ZipContainer, path: string): ZipEntry | undefined => zip.FileIndex[zip.FullPaths.findIndex((full) => full.endsWith(`/${path}`))];

const bytesOf = (content: unknown): Uint8Array | null => (content instanceof Uint8Array ? content : Array.isArray(content) ? Uint8Array.from(content) : null);

/** The package `bytes` with each part named in `rewrite` replaced by what it answers for the part's text, or added when
 *  the package has no such part. */
export function rewrittenPackage(bytes: Uint8Array, rewrite: (read: (path: string) => string | null) => ReadonlyMap<string, string>): Uint8Array {
  const zip: unknown = XLSX.CFB.read(bytes, { type: "array" });
  if (!isZipContainer(zip)) throw new Error("The written workbook could not be read back as a zip package");
  const read = (path: string): string | null => {
    const content = bytesOf(entryAt(zip, path)?.content);
    return content === null ? null : new TextDecoder().decode(content);
  };
  rewrite(read).forEach((text, path) => {
    const entry = entryAt(zip, path);
    const content = new TextEncoder().encode(text);
    if (entry) entry.content = content;
    else XLSX.CFB.utils.cfb_add(zip, path, content);
  });
  const written: unknown = XLSX.CFB.write(zip, { fileType: "zip", type: "array" });
  const out = bytesOf(written) ?? (written instanceof ArrayBuffer ? new Uint8Array(written) : null);
  if (out === null) throw new Error("The workbook package could not be written");
  return out;
}
