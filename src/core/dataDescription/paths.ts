// Path rules of the data description (§2): one spelling per file, and the conversions between the workspace
// path a tool reports and the key `files.artifacts` takes. Pure.

import { ARTIFACTS_ROOT } from "gui-chat-protocol";
import { DESCRIPTION_SUFFIX } from "./types.js";

const NUL = "\u0000";

const UNSAFE_SEGMENTS = new Set(["", ".", ".."]);

// A trailing dot or white space, which some file systems drop.
const DROPPABLE_LAST = /[.\s]$/u;

/** A segment whose compatibility form ends in a dot or white space. Hosts that normalise it name a shorter file, but
 *  appending the description suffix stops them doing so: the name and its description would then not stay a pair. */
const isRewrittenSegment = (segment: string): boolean => DROPPABLE_LAST.test(segment.normalize("NFKC"));

/** A POSIX relative path with `/` only and no empty, `.` or `..` segment, and no segment a file system would rewrite,
 *  so one file has one spelling. */
export function isCanonicalRelPath(value: unknown): value is string {
  if (typeof value !== "string" || value.includes("\\") || value.includes(NUL)) return false;
  return !value.split("/").some((segment) => UNSAFE_SEGMENTS.has(segment) || isRewrittenSegment(segment));
}

/** Ends in the reserved description suffix under the normalisations file systems apply (compatibility forms, either
 *  full case mapping: `ſ` only meets `s` when uppercased), since there it is the same file. */
export function isReservedName(value: string): boolean {
  const name = value.normalize("NFKC");
  return name.toLowerCase().endsWith(DESCRIPTION_SUFFIX) || name.toUpperCase().endsWith(DESCRIPTION_SUFFIX.toUpperCase());
}

/** A canonical workspace path inside the artifacts root, as `DataRef.path` must be; never a description's own name. */
export const isDataRefPath = (value: unknown): value is string =>
  isCanonicalRelPath(value) && value.startsWith(`${ARTIFACTS_ROOT}/`) && value.length > ARTIFACTS_ROOT.length + 1 && !isReservedName(value);

/** `artifacts/data/x.csv` → `data/x.csv`. Assumes `isDataRefPath`. */
export const artifactKey = (path: string): string => path.slice(ARTIFACTS_ROOT.length + 1);

export const descriptionKey = (path: string): string => artifactKey(path) + DESCRIPTION_SUFFIX;

/** The artifacts key of a member named relative to the primary file's folder. */
export function memberKey(path: string, name: string): string {
  const key = artifactKey(path);
  const slash = key.lastIndexOf("/");
  return slash < 0 ? name : `${key.slice(0, slash)}/${name}`;
}

/** The workspace path of an artifacts key, for reporting. */
export const workspacePath = (key: string): string => `${ARTIFACTS_ROOT}/${key}`;
