import { isRecord, MAX_JSON_DEPTH } from "./checks.js";

export type Entries = [string, unknown][];

/** Candidate visits one matching may make. Past it the answer is not worked out: a crafted list can make exact matching
 *  slow or large, and refusing is the safe answer for a writer. */
export const MAX_MATCH_STEPS = 4_000_000;

/** Characters one step pays for when two strings are compared: equal strings are compared character by character. */
export const STRING_CHARS_PER_STEP = 64;

/** Longest text a value is indexed by. Kept short because V8 hashes a long string by its length alone, so long keys of one
 *  length all collide in a `Map` and indexing them turns quadratic. */
const MAX_INDEX_TEXT = 1024;

/** Thrown when a matching would take more than `MAX_MATCH_STEPS`. */
export class TooManyToMatchError extends Error {
  constructor() {
    super(`matching these items would take more than ${MAX_MATCH_STEPS} steps`);
    this.name = "TooManyToMatchError";
  }
}

type Holds = (candidate: unknown, entries: Entries) => boolean;

interface Budget {
  left: number;
}

const spend = (budget: Budget, steps: number): void => {
  budget.left -= steps;
  if (budget.left < 0) throw new TooManyToMatchError();
};

/** A primitive's exact text, `-0` apart from `0`. */
function primitiveText(value: unknown): string | undefined {
  if (typeof value === "number") return Object.is(value, -0) ? "n-0" : `n${value}`;
  if (typeof value === "string") return `s${JSON.stringify(value)}`;
  if (typeof value === "boolean" || value === null) return `p${String(value)}`;
  return undefined;
}

interface TextBudget {
  left: number;
}

/** Takes `text` from `budget`, or undefined when it does not fit. */
function charged(text: string | undefined, budget: TextBudget): string | undefined {
  if (text === undefined || text.length > budget.left) return undefined;
  budget.left -= text.length;
  return text;
}

/** The text of an array or object, keys sorted, or undefined once `budget` runs out. Each key counts at least one
 *  character, so the sort is over at most `MAX_INDEX_TEXT` keys. */
function compoundText(value: unknown[] | Record<string, unknown>, budget: TextBudget, depth: number): string | undefined {
  if (depth >= MAX_JSON_DEPTH || Object.keys(value).length > budget.left) return undefined;
  const entries = Array.isArray(value)
    ? value.map((item, at): [string, unknown] => [String(at), item])
    : Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1));
  const texts: string[] = [];
  const complete = entries.every(([key, item]) => {
    const keyText = charged(`${JSON.stringify(key)}:`, budget);
    const text = keyText === undefined ? undefined : canonicalText(item, budget, depth + 1);
    if (text !== undefined) texts.push(`${keyText ?? ""}${text}`);
    return text !== undefined;
  });
  return complete ? (Array.isArray(value) ? `[${texts.join(",")}]` : `{${texts.join(",")}}`) : undefined;
}

/** A value's text, equal for values equal under structural comparison, or undefined past `MAX_INDEX_TEXT` characters or
 *  `MAX_JSON_DEPTH` levels: such a value is not indexed, and is compared directly, charged by its size. */
function canonicalText(value: unknown, budget: TextBudget = { left: MAX_INDEX_TEXT }, depth = 0): string | undefined {
  return Array.isArray(value) || isRecord(value) ? compoundText(value, budget, depth) : charged(primitiveText(value), budget);
}

/** Index text for an entry, or undefined when its key and value together are too long to index. */
function entryKey(key: string, value: unknown, budget: TextBudget = { left: MAX_INDEX_TEXT }): string | undefined {
  const keyText = charged(`${JSON.stringify(key)}=`, budget);
  const text = keyText === undefined ? undefined : canonicalText(value, budget);
  return text === undefined ? undefined : `${keyText ?? ""}${text}`;
}

/** Text equal only for needs with the same keys and equal values, all of them within one `MAX_INDEX_TEXT`; a need past it
 *  has none, so it never shares a list with another. */
function signatureOf(entries: Entries): string | undefined {
  const budget: TextBudget = { left: MAX_INDEX_TEXT };
  if (entries.length > budget.left) return undefined;
  const texts: string[] = [];
  const complete = entries.every(([key, value]) => {
    const text = entryKey(key, value, budget);
    if (text !== undefined) texts.push(text);
    return text !== undefined;
  });
  return complete ? texts.sort().join("&") : undefined;
}

/** The candidates holding each key and value, so a need is compared only with the candidates one of its entries selects. */
function indexByEntry(candidates: unknown[], budget: Budget): Map<string, number[]> {
  const index = new Map<string, number[]>();
  candidates.forEach((candidate, at) => {
    if (!isRecord(candidate)) return;
    Object.entries(candidate).forEach(([key, value]) => {
      spend(budget, 1);
      const text = entryKey(key, value);
      if (text === undefined) return;
      const list = index.get(text);
      if (list === undefined) index.set(text, [at]);
      else list.push(at);
    });
  });
  return index;
}

/** The fewest candidates holding one of `entries` as indexed: any candidate holding them all is among them. */
function poolOf(entries: Entries, index: Map<string, number[]>, candidates: unknown[]): number[] {
  const lists = entries.flatMap(([key, value]) => {
    const text = entryKey(key, value);
    return text === undefined ? [] : [index.get(text) ?? []];
  });
  return (
    lists.reduce<number[] | undefined>((fewest, list) => (fewest === undefined || list.length < fewest.length ? list : fewest), undefined) ??
    candidates.map((_, at) => at)
  );
}

/** The JSON values `entries` hold, a string by its length, counted without recursion and at most `MAX_MATCH_STEPS + 1`:
 *  comparing two values can walk every value on both sides, each object's keys and each string's characters included. */
function weightOf(entries: Entries): number {
  const pending: unknown[] = entries.map(([, value]) => value);
  let count = 0;
  while (pending.length > 0 && count <= MAX_MATCH_STEPS) {
    const value = pending.pop();
    count += typeof value === "string" ? 1 + Math.ceil(value.length / STRING_CHARS_PER_STEP) : 1;
    // Pushed one by one: spreading a long array into push would pass more arguments than a call can take.
    if (Array.isArray(value)) value.forEach((item) => pending.push(item));
    else if (isRecord(value)) Object.values(value).forEach((item) => pending.push(item));
  }
  return Math.max(count, 1);
}

/** For each need, the candidates that `holds` it all; needs with the same signature share one list, worked out once. */
function fittingCandidates(needs: Entries[], candidates: unknown[], holds: Holds, budget: Budget): number[][] {
  const index = indexByEntry(candidates, budget);
  const candidateWeights = candidates.map((candidate) => (isRecord(candidate) ? weightOf(Object.entries(candidate)) : 1));
  const bySignature = new Map<string, number[]>();
  return needs.map((entries) => {
    const signature = signatureOf(entries);
    const known = signature === undefined ? undefined : bySignature.get(signature);
    if (known !== undefined) return known;
    const pool = poolOf(entries, index, candidates);
    const needWeight = weightOf(entries);
    spend(
      budget,
      pool.reduce((steps, at) => steps + needWeight + (candidateWeights[at] ?? 1), 1),
    );
    const fitting = pool.filter((at) => holds(candidates[at], entries));
    if (signature !== undefined) bySignature.set(signature, fitting);
    return fitting;
  });
}

/** Gives each need the first free candidate it fits, a cursor per shared list so equal needs do not rescan it; the
 *  needs left over are the ones augmenting paths must place. */
function greedyPass(fitting: number[][], ownerOf: Map<number, number>, chosen: Map<number, number>, budget: Budget): number[] {
  const cursors = new Map<number[], number>();
  return fitting.flatMap((list, need) => {
    let position = cursors.get(list) ?? 0;
    while (position < list.length && ownerOf.has(list[position] ?? -1)) {
      spend(budget, 1);
      position += 1;
    }
    const at = list[position];
    cursors.set(list, position + 1);
    if (at === undefined) return [need];
    ownerOf.set(at, need);
    chosen.set(need, at);
    return [];
  });
}

/** Gives `need` a candidate of its own along one augmenting path, found breadth first without recursion. */
function augment(need: number, fitting: number[][], ownerOf: Map<number, number>, chosen: Map<number, number>, budget: Budget): boolean {
  const reachedFrom = new Map<number, number>();
  const queue = [need];
  // An array iterator also visits what is pushed while iterating, so this walks the queue breadth first.
  for (const current of queue) {
    const free = (fitting[current] ?? []).find((at) => {
      spend(budget, 1);
      if (reachedFrom.has(at)) return false;
      reachedFrom.set(at, current);
      const owner = ownerOf.get(at);
      if (owner !== undefined) queue.push(owner);
      return owner === undefined;
    });
    if (free !== undefined) return flipPath(free, reachedFrom, ownerOf, chosen);
  }
  return false;
}

/** Reassigns each candidate along the path back to the need it was reached from, without recursion. */
function flipPath(free: number, reachedFrom: Map<number, number>, ownerOf: Map<number, number>, chosen: Map<number, number>): boolean {
  let at: number | undefined = free;
  while (at !== undefined) {
    const owner = reachedFrom.get(at);
    if (owner === undefined) break;
    const previous = chosen.get(owner);
    ownerOf.set(at, owner);
    chosen.set(owner, at);
    at = previous;
  }
  return true;
}

/** Whether every need can have a candidate of its own that `holds` it: a bipartite matching by augmenting paths, so the
 *  order of either list does not change the answer. Throws `TooManyToMatchError` past `MAX_MATCH_STEPS`. */
export function matchesEach(needs: Entries[], candidates: unknown[], holds: Holds, steps = MAX_MATCH_STEPS): boolean {
  if (needs.length === 0) return true;
  const budget: Budget = { left: steps };
  const fitting = fittingCandidates(needs, candidates, holds, budget);
  const ownerOf = new Map<number, number>();
  const chosen = new Map<number, number>();
  return greedyPass(fitting, ownerOf, chosen, budget).every((need) => augment(need, fitting, ownerOf, chosen, budget));
}
