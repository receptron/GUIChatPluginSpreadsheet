// The packages a built entry loads: every module it reaches through relative imports, and what those import by
// name. Static, dynamic and `require` imports alike, as TypeScript's own pre-processor finds them. Pure.

import ts from "typescript";

/** Reads a built file by its path, as `node:fs` would. */
export type ReadBuiltFile = (path: string) => string;

const isRelative = (specifier: string): boolean => specifier.startsWith("./") || specifier.startsWith("../");

/** The directory part of a path written with `/`. */
const directoryOf = (path: string): string => path.slice(0, path.lastIndexOf("/") + 1);

/** `specifier` resolved against the file at `from`; the build writes only `./chunk.js` siblings and `../` parents. */
function resolvedPath(from: string, specifier: string): string {
  const kept: string[] = [];
  `${directoryOf(from)}${specifier}`.split("/").forEach((part) => {
    if (part === "..") kept.pop();
    else if (part !== ".") kept.push(part);
  });
  return kept.join("/");
}

/** What `source` imports, in the order written. */
const importsOf = (source: string): string[] => ts.preProcessFile(source, true, true).importedFiles.map((imported) => imported.fileName);

/** The names of the packages the entry at `entryPath` loads, sorted, each once. */
export function packagesLoadedFrom(entryPath: string, read: ReadBuiltFile): string[] {
  const visited = new Set<string>();
  const packages = new Set<string>();
  const queue = [entryPath];
  for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
    if (visited.has(path)) continue;
    visited.add(path);
    importsOf(read(path)).forEach((specifier) => (isRelative(specifier) ? queue.push(resolvedPath(path, specifier)) : packages.add(specifier)));
  }
  return [...packages].toSorted();
}
