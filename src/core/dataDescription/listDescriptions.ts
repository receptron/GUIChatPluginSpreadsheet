// `listDescriptions` (Revision 25, §9 and §8): one folder's descriptions, read without the data, a page at a time.
// Titles and formats are cut and a page has a total budget, so no folder gives the model unbounded text. Each entry is
// `unchecked`: `readVerified` checks a dataset when it is used.

import { ARTIFACTS_ROOT, type FileOps, type DataRef } from "gui-chat-protocol";
import { cut } from "./describeForModel.js";
import { artifactKey, isCanonicalRelPath, isDataRefPath } from "./paths.js";
import { findDescription } from "./readVerified.js";
import { DESCRIPTION_SUFFIX } from "./types.js";

export interface ListOptions {
  /** The `next` of the page before; absent for the first page. */
  cursor?: string;
  limit?: number;
}

/** A restricted description gives only `ref` and `state`. One that cannot be used gives its data path. */
export type ListedDescription = { ref: DataRef; title?: string; format?: string; state: "unchecked" } | { path: string; state: "unusable" };

export interface DescriptionPage {
  entries: ListedDescription[];
  /** Where the next page starts, or null after the last. A page can be empty and still have one. */
  next: string | null;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
/** The most characters a page takes as JSON, `next` included. Only a page holding a single entry, or an empty one
 *  whose read paths are all too long for it, may be longer, so paging always moves on. */
const MAX_PAGE_CHARS = 8000;

/** The options as read once, before anything is awaited, so a caller changing its object cannot change the page. */
function ownOptions(dir: unknown, options: ListOptions): { cursor: string | undefined; limit: number } {
  if (!isCanonicalRelPath(dir) || (dir !== ARTIFACTS_ROOT && !dir.startsWith(`${ARTIFACTS_ROOT}/`)))
    throw new TypeError(`Not a folder in the artifacts root: ${JSON.stringify(dir)}`);
  const { cursor, limit = DEFAULT_LIMIT } = options;
  if (cursor !== undefined && typeof cursor !== "string") throw new TypeError("cursor must be the next of the page before");
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > MAX_LIMIT) throw new TypeError(`limit must be an integer from 1 to ${MAX_LIMIT}`);
  return { cursor, limit };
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

const entryPath = (entry: ListedDescription): string => ("ref" in entry ? entry.ref.path : entry.path);

/** The most description files one page reads, so a folder of files that give no entry cannot make one call read it all. */
const MAX_READS_PER_PAGE = 200;

interface Found {
  entries: ListedDescription[];
  /** How many paths were read when the reads ran out with no entry found, so the next page goes on after them. */
  readCount: number | null;
}

/** The entries among `paths` from `start`, a window of `limit` at a time, until a window holds one or the page's
 *  reads run out; so a page is empty only at the end of the folder or with `next` naming where to go on. */
async function entriesFrom(files: FileOps, paths: string[], start: number, limit: number): Promise<Found> {
  const end = Math.min(start + limit, MAX_READS_PER_PAGE);
  const window = paths.slice(start, end);
  const entries = (await Promise.all(window.map((path) => entryAt(files, path)))).filter((entry) => entry !== null);
  if (entries.length > 0 || end >= paths.length) return { entries, readCount: null };
  if (end >= MAX_READS_PER_PAGE) return { entries, readCount: end };
  return entriesFrom(files, paths, end, limit);
}

/** An empty page going on after the latest of the `read` paths that keeps it within the budget; the last read, past
 *  the budget, only when none does. A path before the last is read again, never passed over. */
function continuationPage(read: string[]): DescriptionPage {
  const fitting = read.findLast((path) => JSON.stringify({ entries: [], next: path }).length <= MAX_PAGE_CHARS);
  return { entries: [], next: fitting ?? read.at(-1) ?? null };
}

/** The page holding the first `count` entries; `next` is the last of them, unless no path comes after it. */
function pageOf(found: ListedDescription[], count: number, lastPath: string | undefined): DescriptionPage {
  const kept = found.slice(0, count);
  const last = kept.at(-1);
  const next = last === undefined ? null : entryPath(last);
  return { entries: kept, next: next !== lastPath ? next : null };
}

/** The page with the most entries that fits the budget, or the first entry alone. */
function fittedPage(found: ListedDescription[], lastPath: string | undefined): DescriptionPage {
  const counts = found.map((_, index) => found.length - index);
  const count = counts.find((candidate) => JSON.stringify(pageOf(found, candidate, lastPath)).length <= MAX_PAGE_CHARS);
  return pageOf(found, count ?? Math.min(1, found.length), lastPath);
}

/** One page of the descriptions in `dir` (a workspace folder under the artifacts root), after `cursor`. A file that
 *  only shares the suffix is passed over. Throws `TypeError` for bad arguments, and an error naming `dir` when it
 *  cannot be listed. */
export async function listDescriptions(files: FileOps, dir: string, options: ListOptions = {}): Promise<DescriptionPage> {
  const { cursor, limit } = ownOptions(dir, options);
  const paths = describedPaths(dir, await namesIn(files, dir)).filter((path) => cursor === undefined || path > cursor);
  const found = await entriesFrom(files, paths, 0, limit);
  return found.readCount === null ? fittedPage(found.entries, paths.at(-1)) : continuationPage(paths.slice(0, found.readCount));
}
