// The names `importData` tries, in order (Revision 25, §3). Pure.

import { hostSpellings, isReservedName } from "./paths.js";
import { DESCRIPTION_SUFFIX } from "./types.js";

/** How many names `importData` tries before giving up. */
export const IMPORT_NAME_ATTEMPTS = 1000;
const RESERVED_RENAME = ".data";
const FIRST_NUMBERED = 2;

/** A name ending in the reserved description suffix would be read as a description: it is renamed. */
export const unreservedName = (name: string): string => (isReservedName(name) ? name + RESERVED_RENAME : name);

/** `results.csv`, `results (2).csv`, `results (3).csv`, …; a leading dot is part of the stem. */
export function candidateNames(name: string, count = IMPORT_NAME_ATTEMPTS): string[] {
  const base = unreservedName(name);
  const dot = base.lastIndexOf(".");
  const [stem, extension] = dot > 0 ? [base.slice(0, dot), base.slice(dot)] : [base, ""];
  const numbered = Array.from({ length: Math.max(count - 1, 0) }, (_, index) => `${stem} (${index + FIRST_NUMBERED})${extension}`);
  return count > 0 ? [base, ...numbered] : [];
}

/** A file name's limit on common file systems, in UTF-8 bytes: Linux counts bytes, so this is the strictest. */
export const MAX_STORED_NAME_BYTES = 255;

/** The longest name importing `name` may write: the description beside the last name it tries. */
export const longestStoredName = (name: string): string => `${candidateNames(name).at(-1) ?? unreservedName(name)}${DESCRIPTION_SUFFIX}`;

const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length;

/** Whether some name importing `name` may write, in some spelling a host stores, is over the file systems' limit, so the
 *  data could be kept without its description. Compatibility and case mapping can lengthen a name. */
export const isNameTooLongToStore = (name: string): boolean =>
  hostSpellings(longestStoredName(name)).some((spelling) => utf8Bytes(spelling) > MAX_STORED_NAME_BYTES);
