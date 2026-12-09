// Excel writes a defined name per slicer cache, named as the cache and holding #N/A: its handle for the cache, not a
// name of the workbook's. Once the import reads a slicer of that cache, the name is not one the opened file loses. Pure.

import type { SlicerImportReport } from "./xlsxSlicerImport";

/** The workbook's defined names `definedNames` without one entry for each cache of `readCaches`, matched ignoring case
 *  as Excel matches names. One entry only: a sheet-scoped name spelled as the cache is the workbook's own. */
export function namesWithoutReadCaches(definedNames: readonly string[], readCaches: readonly string[]): string[] {
  const pending = new Set(readCaches.map((cache) => cache.toUpperCase()));
  return definedNames.filter((name) => !pending.delete(name.toUpperCase()));
}

/** `report` with its defined names without those of the caches whose slicers `slicers` read. */
export const withoutReadCacheNames = <Report extends { definedNames: string[] }>(report: Report, slicers: SlicerImportReport): Report => ({
  ...report,
  definedNames: namesWithoutReadCaches(
    report.definedNames,
    slicers.read.map(({ cache }) => cache),
  ),
});
