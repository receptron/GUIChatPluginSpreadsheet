// Excel writes a defined name per slicer cache, named as the cache and holding #N/A: its handle for the cache, not a
// name of the workbook's. Once the import reads a slicer of that cache, the name is not one the opened file loses. Pure.

import type { SlicerImportReport } from "./xlsxSlicerImport";

const sameName = (one: string, other: string): boolean => one.toUpperCase() === other.toUpperCase();

/** The place in `names` of the defined name Excel wrote for `cache`: the entry spelled exactly as the cache, else one
 *  matching it ignoring case as Excel matches names; -1 for none. The list carries no scope, and a sheet's own name
 *  spelled otherwise than the cache is not the one Excel wrote for it. */
function cachePlace(names: readonly string[], cache: string): number {
  const exact = names.indexOf(cache);
  return exact >= 0 ? exact : names.findIndex((name) => sameName(name, cache));
}

/** The workbook's defined names `definedNames` without the one Excel wrote for each cache of `readCaches`, counted once
 *  however many slicers read it. */
export function namesWithoutReadCaches(definedNames: readonly string[], readCaches: readonly string[]): string[] {
  const distinct = readCaches.filter((cache, at) => readCaches.findIndex((other) => sameName(other, cache)) === at);
  const places = new Set(distinct.map((cache) => cachePlace(definedNames, cache)));
  return definedNames.filter((_, place) => !places.has(place));
}

/** `report` with its defined names without those of the caches whose slicers `slicers` read. */
export const withoutReadCacheNames = <Report extends { definedNames: string[] }>(report: Report, slicers: SlicerImportReport): Report => ({
  ...report,
  definedNames: namesWithoutReadCaches(
    report.definedNames,
    slicers.read.map(({ cache }) => cache),
  ),
});
