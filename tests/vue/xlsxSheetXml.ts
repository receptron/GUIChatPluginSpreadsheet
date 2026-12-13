// A sheet's XML as a downloaded .xlsx package holds it.

import { rewrittenPackage } from "../../src/vue/xlsxPackage.js";

/** Sheet `index`'s XML in the package `bytes`, or "" when the package has no such sheet. */
export function sheetXmlOf(bytes: Uint8Array, index: number): string {
  const found: string[] = [];
  rewrittenPackage(bytes, (read) => {
    found.push(read(`xl/worksheets/sheet${index}.xml`) ?? "");
    return new Map();
  });
  return found[0] ?? "";
}
