// Path rules of the data description (§2): one spelling per file, and the conversions between the workspace
// path a tool reports and the key `files.artifacts` takes. Pure.

import { ARTIFACTS_ROOT } from "gui-chat-protocol";
import { DESCRIPTION_SUFFIX } from "./types.js";

const NUL = "\u0000";

const UNSAFE_SEGMENTS = new Set(["", ".", ".."]);

/** A POSIX relative path with `/` only and no empty, `.` or `..` segment, so one file has one spelling. */
export function isCanonicalRelPath(value: unknown): value is string {
  if (typeof value !== "string" || value.includes("\\") || value.includes(NUL)) return false;
  return !value.split("/").some((segment) => UNSAFE_SEGMENTS.has(segment));
}

/** Ends in the reserved description suffix in any case: on a case-insensitive host that is the same file. Both full
 *  case mappings are compared, since some letters only meet the suffix in one of them (`ſ` uppercases to `S`). */
export const isReservedName = (value: string): boolean =>
  value.toLowerCase().endsWith(DESCRIPTION_SUFFIX) || value.toUpperCase().endsWith(DESCRIPTION_SUFFIX.toUpperCase());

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
