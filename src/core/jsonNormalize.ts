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

/** One record's keys and values, as pandas' `nested_to_record` builds them: at the top level a plain key keeps its
 *  place and a nested object's keys go to the end; below it, every key goes to the end in turn, renamed with its prefix. */
function flatRecord(record: JsonObject, prefix: string, level: number, options: NormalizeOptions): Map<string, JsonValue | undefined> {
  const flat = new Map<string, JsonValue | undefined>(record);
  record.forEach((value, key) => {
    const name = level === 0 ? key : `${prefix}${options.sep}${key}`;
    if (!flattens(value, level, options) && level === 0) return;
    // As pandas pops the key's current value: a renamed key may already have written over it.
    const current = flat.has(key) ? flat.get(key) : value;
    flat.delete(key);
    if (!flattens(value, level, options)) flat.set(name, current);
    else if (current instanceof Map) flatRecord(current, name, level + 1, options).forEach((nested, nestedName) => flat.set(nestedName, nested));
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
  const flats = records.map((record) => (record instanceof Map ? flatRecord(record, "", 0, options) : new Map<string, JsonValue | undefined>()));
  const columns = [...new Set(flats.flatMap((flat) => [...flat.keys()]))];
  // pandas gives no rows when the records give no columns.
  return { columns, rows: columns.length === 0 ? [] : flats.map((flat) => columns.map((column) => flat.get(column))) };
}
