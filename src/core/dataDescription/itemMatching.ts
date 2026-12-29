import { isRecord } from "./checks.js";

export type Entries = [string, unknown][];

/** JSON with object keys sorted: equal under structural comparison gives equal text, so it can index candidates. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (isRecord(value))
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "undefined";
}

const entryKey = (key: string, value: unknown): string => `${JSON.stringify(key)}=${canonicalJson(value)}`;

/** The candidates holding each key and value, so a need is compared only with candidates holding its first entry. */
function indexByEntry(candidates: unknown[]): Map<string, number[]> {
  const index = new Map<string, number[]>();
  candidates.forEach((candidate, at) => {
    if (!isRecord(candidate)) return;
    Object.entries(candidate).forEach(([key, value]) => {
      const text = entryKey(key, value);
      const list = index.get(text);
      if (list === undefined) index.set(text, [at]);
      else list.push(at);
    });
  });
  return index;
}

/** For each need, the candidates that `holds` it all; needs with equal entries share one list, worked out once. */
function fittingCandidates(needs: Entries[], candidates: unknown[], holds: (candidate: unknown, entries: Entries) => boolean): number[][] {
  const index = indexByEntry(candidates);
  const bySignature = new Map<string, number[]>();
  return needs.map((entries) => {
    const signature = entries
      .map(([key, value]) => entryKey(key, value))
      .sort()
      .join("&");
    const known = bySignature.get(signature);
    if (known !== undefined) return known;
    const [first] = entries;
    const pool = first === undefined ? candidates.map((_, at) => at) : (index.get(entryKey(...first)) ?? []);
    const fitting = pool.filter((at) => holds(candidates[at], entries));
    bySignature.set(signature, fitting);
    return fitting;
  });
}

/** Gives each need the first free candidate it fits, a cursor per shared list so equal needs do not rescan it; the
 *  needs left over are the ones augmenting paths must place. */
function greedyPass(fitting: number[][], ownerOf: Map<number, number>, chosen: Map<number, number>): number[] {
  const cursors = new Map<number[], number>();
  return fitting.flatMap((list, need) => {
    let position = cursors.get(list) ?? 0;
    while (position < list.length && ownerOf.has(list[position] ?? -1)) position += 1;
    const at = list[position];
    cursors.set(list, position + 1);
    if (at === undefined) return [need];
    ownerOf.set(at, need);
    chosen.set(need, at);
    return [];
  });
}

/** Gives `need` a candidate of its own along one augmenting path, found breadth first without recursion. */
function augment(need: number, fitting: number[][], ownerOf: Map<number, number>, chosen: Map<number, number>): boolean {
  const reachedFrom = new Map<number, number>();
  const queue = [need];
  // An array iterator also visits what is pushed while iterating, so this walks the queue breadth first.
  for (const current of queue) {
    const free = (fitting[current] ?? []).find((at) => {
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
 *  order of either list does not change the answer. */
export function matchesEach(needs: Entries[], candidates: unknown[], holds: (candidate: unknown, entries: Entries) => boolean): boolean {
  const fitting = fittingCandidates(needs, candidates, holds);
  const ownerOf = new Map<number, number>();
  const chosen = new Map<number, number>();
  return greedyPass(fitting, ownerOf, chosen).every((need) => augment(need, fitting, ownerOf, chosen));
}
