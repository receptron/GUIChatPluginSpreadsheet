// The workbook's defined names, for the reply to the agent that wrote them: each name and what it refers to, so the
// agent can list them without reading the file, and the names that cannot be used, with why.

import { nameSpecsOf, nameTableOf, type DefinedName, type NameTable } from "../engine/definedNames";
import { isCircularName } from "../engine/definedNameExpansion";
import { sheetNameScope } from "../engine/definedNameScope";
import { functionRegistry } from "../engine/registry";
import { toEngineSheet } from "./engineSheets";
import type { SpreadsheetSheet } from "./types";

/** How many names the reply lists; the rest are counted. */
export const NAMES_LISTED = 20;

/** The names of a workbook as the reply tells them. */
export interface NameListing {
  /** Each usable name: `TaxRate = Inputs!$B$1`, with its scope. */
  listed: string[];
  /** Each name that cannot be used, with why. */
  problems: string[];
  /** The names that reach themselves, other than a LAMBDA calling itself. */
  circular: string[];
}

const scopeText = (defined: DefinedName): string => (defined.scope === "sheet" ? ` (sheet ${defined.sheet})` : "");

const everyName = (table: NameTable): DefinedName[] => [...table.workbook.values(), ...[...table.sheets.values()].flatMap((own) => [...own.values()])];

/** One sentence for each entry of a sheet's `names` that is not `{ name, refersTo }`. */
function malformedEntries(sheets: readonly SpreadsheetSheet[]): string[] {
  return sheets.flatMap((sheet) => {
    const names: unknown = sheet.names;
    if (names === undefined) return [];
    if (!Array.isArray(names)) return [`sheet "${sheet.name}": names is not a list`];
    const skipped = names.length - nameSpecsOf(names).length;
    return skipped === 0 ? [] : [`sheet "${sheet.name}": ${skipped} entr${skipped === 1 ? "y is" : "ies are"} not { name, refersTo, scope? }`];
  });
}

/** The workbook's names, its unusable ones and its circular ones. */
export function nameListing(sheets: readonly SpreadsheetSheet[]): NameListing {
  const engineSheets = sheets.map(toEngineSheet);
  const table = nameTableOf(engineSheets, (name) => functionRegistry.isBuiltIn(name));
  const usable = everyName(table);
  const circular = usable.filter((defined) => {
    const scope = sheetNameScope(engineSheets, defined.sheet);
    return scope !== null && isCircularName(defined, scope);
  });
  return {
    listed: usable.map((defined) => `${defined.name}${scopeText(defined)} = ${defined.body}`),
    problems: [...malformedEntries(sheets), ...table.problems.map(({ name, sheet, reason }) => `${name} on sheet "${sheet}" (${reason})`)],
    circular: circular.map((defined) => `${defined.name}${scopeText(defined)}`),
  };
}

/** The reply's sentences about the names, or "" when the workbook defines none. */
export function nameListingNote({ listed, problems, circular }: NameListing): string {
  const names = listed.length === 0 ? "" : ` Defined names: ${cappedList(listed)}.`;
  const refused = problems.length === 0 ? "" : ` These names could not be used, and formulas using them show #NAME?: ${cappedList(problems)}.`;
  const loops = circular.length === 0 ? "" : ` These names refer to themselves, and formulas using them show #REF!: ${cappedList(circular)}.`;
  return names + refused + loops;
}

/** The first NAMES_LISTED items joined, the rest counted. */
const cappedList = (items: readonly string[]): string =>
  items.slice(0, NAMES_LISTED).join("; ") + (items.length > NAMES_LISTED ? `; and ${items.length - NAMES_LISTED} more` : "");
