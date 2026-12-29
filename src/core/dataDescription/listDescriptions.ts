// `listDescriptions` (Revision 25, §9 and §8): one folder's descriptions, read without the data, a page at a time.
// Titles and formats are cut and a page has a total budget, so no folder gives the model unbounded text. Each entry is
// `unchecked`: `readVerified` checks a dataset when it is used.

import { ARTIFACTS_ROOT, type FileOps } from "gui-chat-protocol";
import { cut } from "./describeForModel.js";
import { artifactKey, isCanonicalRelPath, isDataRefPath } from "./paths.js";
import { findDescription } from "./readVerified.js";
import { DESCRIPTION_SUFFIX, type DataRef } from "./types.js";

export interface ListOptions {
  /** The `next` of the page before; absent for the first page. */
  cursor?: string;
  limit?: number;
}

/** A restricted description gives only `ref` and `state`. One that cannot be used gives its data path. */
export type ListedDescription = { ref: DataRef; title?: string; format?: string; state: "unchecked" } | { path: string; state: "unusable" };

export interface DescriptionPage {
  entries: ListedDescription[];
  /** Where the next page starts, or null after the last. */
  next: string | null;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
/** The most characters a page's entries take as JSON; the first entry is always given, so paging moves on. */
const MAX_PAGE_CHARS = 8000;

function requireListing(dir: unknown, options: ListOptions): void {
  if (!isCanonicalRelPath(dir) || (dir !== ARTIFACTS_ROOT && !dir.startsWith(`${ARTIFACTS_ROOT}/`)))
    throw new TypeError(`Not a folder in the artifacts root: ${JSON.stringify(dir)}`);
  const { cursor, limit } = options;
  if (cursor !== undefined && typeof cursor !== "string") throw new TypeError("cursor must be the next of the page before");
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit <= 0 || limit > MAX_LIMIT))
    throw new TypeError(`limit must be an integer from 1 to ${MAX_LIMIT}`);
}

async function namesIn(files: FileOps, dir: string): Promise<string[]> {
  try {
    return await files.readDir(artifactKey(dir));
  } catch (error) {
    throw new Error(`Cannot list the folder ${dir}`, { cause: error });
  }
}

/** The data paths of the descriptions in `dir`, each once, in code-unit order so pages are stable. */
const describedPaths = (dir: string, names: string[]): string[] =>
  [...new Set(names)]
    .filter((name) => name.endsWith(DESCRIPTION_SUFFIX))
    .map((name) => `${dir}/${name.slice(0, -DESCRIPTION_SUFFIX.length)}`)
    .filter(isDataRefPath)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

async function entryAt(files: FileOps, path: string): Promise<ListedDescription | null> {
  const found = await findDescription(files, path);
  if (found.kind === "none") return null;
  if (found.kind === "unusable") return { path, state: "unusable" };
  const { description } = found;
  const ref = { id: description.id, path };
  if (description.access?.modelMayReadValues === false) return { ref, state: "unchecked" };
  const title = description.title === undefined ? {} : { title: cut(description.title) };
  return { ref, ...title, format: cut(description.format), state: "unchecked" };
}

/** The leading entries that fit the page budget, at least one. */
function withinBudget(entries: ListedDescription[]): ListedDescription[] {
  const sizes = entries.map((entry) => JSON.stringify(entry).length);
  const ends = sizes.map((_, index) => sizes.slice(0, index + 1).reduce((sum, size) => sum + size, 0));
  return entries.filter((_, index) => index === 0 || ends[index] <= MAX_PAGE_CHARS);
}

const entryPath = (entry: ListedDescription): string => ("ref" in entry ? entry.ref.path : entry.path);

/** One page of the descriptions in `dir` (a workspace folder under the artifacts root), after `cursor`. A file that
 *  only shares the suffix is passed over. Throws `TypeError` for bad arguments, and an error naming `dir` when it
 *  cannot be listed. */
export async function listDescriptions(files: FileOps, dir: string, options: ListOptions = {}): Promise<DescriptionPage> {
  requireListing(dir, options);
  const { cursor } = options;
  const paths = describedPaths(dir, await namesIn(files, dir)).filter((path) => cursor === undefined || path > cursor);
  const window = paths.slice(0, options.limit ?? DEFAULT_LIMIT);
  const found = (await Promise.all(window.map((path) => entryAt(files, path)))).filter((entry) => entry !== null);
  const entries = withinBudget(found);
  const last = entries.length < found.length ? entryPath(entries[entries.length - 1]) : window.at(-1);
  return { entries, next: last !== undefined && last !== paths.at(-1) ? last : null };
}
