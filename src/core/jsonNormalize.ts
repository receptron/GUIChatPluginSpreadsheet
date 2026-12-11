// JSON records flattened into columns as pandas `json_normalize` flattens them (pandas 3.0.5, no record_path): each
// nested object's keys joined to its own with `sep`, down to `maxLevel` levels; a list, or an object past the last
// level, kept as one value. Columns come in the order pandas gives them. Pure.

import type { JsonObject, JsonValue } from "./orderedJson";

export interface NormalizeOptions {
  sep: string;
  /** How many levels of nested objects are flattened; null for all. */
  maxLevel: number | null;
}

export interface NormalizedTable {
  columns: string[];
  /** One row per record, a value per column; undefined where the record has no such key. */
  rows: (JsonValue | undefined)[][];
}

/** Whether a value is flattened at `level`: an object, above the last level flattened. */
const flattens = (value: JsonValue | undefined, level: number, options: NormalizeOptions): value is JsonObject =>
  value instanceof Map && (options.maxLevel === null || level < options.maxLevel);

/** The leaves under `value`, named from `name` (no name at the top), written into `into`: a name written twice keeps
 *  its place and takes the later value, as pandas' `_normalise_json` writes a dict. An empty object writes nothing. */
function writeLeaves(value: JsonValue, name: string, sep: string, into: Map<string, JsonValue | undefined>): void {
  if (!(value instanceof Map)) {
    into.set(name, value);
    return;
  }
  value.forEach((nested, key) => writeLeaves(nested, name === "" ? key : `${name}${sep}${key}`, sep, into));
}

/** One record flattened all the way, as pandas does without max_level (`_simple_json_normalize`): the plain keys in
 *  place, then the nested objects' leaves, a leaf written over a plain key of the same name keeping that key's place. */
function fullyFlatRecord(record: JsonObject, sep: string): Map<string, JsonValue | undefined> {
  const flat = new Map<string, JsonValue | undefined>([...record].filter(([, value]) => !(value instanceof Map)));
  const nested = new Map<string, JsonValue | undefined>();
  record.forEach((value, key) => {
    if (value instanceof Map) writeLeaves(value, key, sep, nested);
  });
  nested.forEach((value, name) => flat.set(name, value));
  return flat;
}

/** The object to flatten under `name`, or throws where pandas fails: a flattened name has written a value over it. */
function objectToFlatten(current: JsonValue | undefined, name: string): JsonObject {
  if (current instanceof Map) return current;
  throw new Error(`the flattened name "${name}" is also a key holding an object; pandas cannot flatten it with maxLevel (leave maxLevel out)`);
}

/** One record's keys and values, as pandas' `nested_to_record` builds them with max_level: at the top level a plain
 *  key keeps its place and a nested object's keys go to the end; below it, every key goes to the end in turn, renamed. */
function flatRecord(record: JsonObject, prefix: string, level: number, options: NormalizeOptions): Map<string, JsonValue | undefined> {
  const flat = new Map<string, JsonValue | undefined>(record);
  record.forEach((value, key) => {
    const name = level === 0 ? key : `${prefix}${options.sep}${key}`;
    if (!flattens(value, level, options) && level === 0) return;
    // As pandas pops the key's current value: a renamed key may already have written over it.
    const current = flat.has(key) ? flat.get(key) : value;
    flat.delete(key);
    if (!flattens(value, level, options)) flat.set(name, current);
    else flatRecord(objectToFlatten(current, name), name, level + 1, options).forEach((nested, nestedName) => flat.set(nestedName, nested));
  });
  return flat;
}

/** What pandas says of a record that is neither an object nor null. */
function recordProblem(record: JsonValue, index: number): string | null {
  if (record === null || record instanceof Map) return null;
  const kind = Array.isArray(record) ? "a list" : typeof record === "string" ? "a text" : `a ${typeof record}`;
  return `record ${index + 1} is ${kind}; each record must be an object (or null)`;
}

/** `records` as a table, or throws the sentence about the first record that is not an object or null. */
export function normalizedTable(records: readonly JsonValue[], options: NormalizeOptions): NormalizedTable {
  const problem = records.map(recordProblem).find((found) => found !== null);
  if (problem !== undefined && problem !== null) throw new Error(problem);
  const flatten = (record: JsonObject): Map<string, JsonValue | undefined> =>
    options.maxLevel === null ? fullyFlatRecord(record, options.sep) : flatRecord(record, "", 0, options);
  const flats = records.map((record) => (record instanceof Map ? flatten(record) : new Map<string, JsonValue | undefined>()));
  const columns = [...new Set(flats.flatMap((flat) => [...flat.keys()]))];
  return { columns, rows: flats.map((flat) => columns.map((column) => flat.get(column))) };
}
