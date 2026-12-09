// The defined names a download writes beside its tables: Excel refuses a defined name spelled like a table, and this
// engine reads that spelling as the table, so such a name is left out of the file and out of what formulas may keep. Pure.

import type { WrittenNames } from "./xlsxNames";

/** The name a key spells (`NAME`, or `SHEET!NAME` for a sheet's own name written with its sheet; see definedNameKey). */
const nameOfKey = (key: string): string => key.slice(key.lastIndexOf("!") + 1);

/** `keys` without those spelling one of `tables`. */
const withoutTables = (keys: ReadonlySet<string>, tables: ReadonlySet<string>): ReadonlySet<string> =>
  new Set([...keys].filter((key) => !tables.has(nameOfKey(key).toUpperCase())));

/** `written` without the names spelled like one of `tables` (upper-case table names). */
export function withoutTableNames(written: WrittenNames, tables: ReadonlySet<string>): WrittenNames {
  if (tables.size === 0) return written;
  return {
    names: written.names.filter((name) => !tables.has(name.Name.toUpperCase())),
    seen: written.seen.map((keys) => withoutTables(keys, tables)),
    lambdas: written.lambdas.map((keys) => withoutTables(keys, tables)),
  };
}
