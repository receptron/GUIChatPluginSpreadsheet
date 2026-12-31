// Path rules of the data description (§2): one spelling per file, and the conversions between the workspace
// path a tool reports and the key `files.artifacts` takes. Pure.

import { ARTIFACTS_ROOT } from "gui-chat-protocol";
import { DESCRIPTION_SUFFIX } from "./types.js";

const UNSAFE_SEGMENTS = new Set(["", ".", ".."]);

const SEPARATORS = ["/", "\\", "\u0000"];
const hasSeparator = (name: string): boolean => SEPARATORS.some((separator) => name.includes(separator));
const DROPPABLE = /^[.\p{White_Space}]$/u;

/** Drops trailing dots and white space, as some file systems do; a backward scan, so linear. */
function dropTail(name: string): string {
  const chars = [...name];
  return chars.slice(0, chars.findLastIndex((char) => !DROPPABLE.test(char)) + 1).join("");
}

type Normalise = (name: string) => string;
const identity: Normalise = (name) => name;
const COMPATIBILITY: Normalise[] = [identity, (name) => name.normalize("NFKC")];
const CASE: Normalise[] = [identity, (name) => name.toLowerCase(), (name) => name.toUpperCase()];
const TAIL: Normalise[] = [identity, dropTail];

/** Every combination of the name rewrites hosts apply, in the order they apply them. */
const HOST_NORMALISATIONS: Normalise[] = COMPATIBILITY.flatMap((compat) =>
  CASE.flatMap((caseMap) =>
    TAIL.map(
      (tail): Normalise =>
        (name) =>
          tail(caseMap(compat(name))),
    ),
  ),
);

/** Each spelling a host may store `name` under. */
export const hostSpellings = (name: string): string[] => HOST_NORMALISATIONS.map((normalise) => normalise(name));

/** Under every host normalisation the segment stays one segment, and appending the description suffix commutes with
 *  it, so a name and its description stay a pair. Context-sensitive rewrites (final sigma, a dropped tail) fail this. */
function isStableSegment(segment: string): boolean {
  return HOST_NORMALISATIONS.every((normalise) => {
    const name = normalise(segment);
    return !hasSeparator(name) && normalise(segment + DESCRIPTION_SUFFIX) === name + normalise(DESCRIPTION_SUFFIX);
  });
}

/** A POSIX relative path with `/` only, no empty, `.` or `..` segment, and every segment stable under host
 *  normalisation, so one file has one spelling. */
export function isCanonicalRelPath(value: unknown): value is string {
  if (typeof value !== "string" || hasSeparator(value.replaceAll("/", ""))) return false;
  return !value.split("/").some((segment) => UNSAFE_SEGMENTS.has(segment) || !isStableSegment(segment));
}

/** Ends in the reserved description suffix under some host normalisation, since there it is the description's file. */
export const isReservedName = (value: string): boolean => HOST_NORMALISATIONS.some((normalise) => normalise(value).endsWith(normalise(DESCRIPTION_SUFFIX)));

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
