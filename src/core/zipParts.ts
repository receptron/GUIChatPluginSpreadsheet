// The parts of a zip package as SheetJS's zip reader (`XLSX.CFB.read`) gives them, a container its types
// declare `any`: each part's name, and a part's text. Pure: the container in, checked before use.

import { isRecord } from "agentcalc/internal/guards";

export interface PackageParts {
  parts: string[];
  partText: (part: string) => string;
}

// Every path the reader gives starts with its root entry's name: `Root Entry/content.xml`.
const ROOT = /^[^/]*\//;

const contentBytes = (content: unknown): Uint8Array | null =>
  content instanceof Uint8Array ? content : Array.isArray(content) ? Uint8Array.from(content) : null;

/** Every entry name the reader gives, its root entry's name dropped, in order: duplicates and folders kept. */
export const zipEntryNames = (container: unknown): string[] =>
  isRecord(container) && Array.isArray(container["FullPaths"])
    ? container["FullPaths"].flatMap((path): string[] => (typeof path === "string" ? [path.replace(ROOT, "")] : []))
    : [];

/** The parts of `container` by name (folders left out), and each part's text; none when it is not a zip reader's result. */
export function zipParts(container: unknown): PackageParts {
  const paths = isRecord(container) && Array.isArray(container["FullPaths"]) ? container["FullPaths"] : [];
  const entries = isRecord(container) && Array.isArray(container["FileIndex"]) ? container["FileIndex"] : [];
  const byName = new Map(
    paths.flatMap((path, index): [string, Uint8Array][] => {
      const entry: unknown = entries[index];
      const bytes = isRecord(entry) ? contentBytes(entry["content"]) : null;
      return typeof path === "string" && !path.endsWith("/") && bytes !== null ? [[path.replace(ROOT, ""), bytes]] : [];
    }),
  );
  const decoder = new TextDecoder();
  return { parts: [...byName.keys()], partText: (part) => decoder.decode(byName.get(part) ?? new Uint8Array()) };
}
