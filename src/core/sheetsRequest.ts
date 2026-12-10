// What an agent asked for over the workbook's sheets, as `profile` and `audit` take it: every sheet
// (`true`), the sheets it names, or none. Anything else is answered with a line, since an agent reads
// silence as "nothing to report".

import { describeValue } from "./askedRequests";
import { sheetIndex, type Workbook } from "./workbookCells";

/** Which sheets: every one, the ones named, or none. */
export type SheetsRequest = { sheets: "all" } | { sheets: string[] } | null;

export interface AskedSheets {
  request: SheetsRequest;
  problems: string[];
}

const SHEETS_SHAPE = 'true, or a list of sheet names such as ["Sales"]';

/** The sheet names in a list, with a line for each entry that is not one. */
function namedSheets(field: string, list: unknown[]): AskedSheets {
  const entries = Array.from(list);
  const names = entries.filter((entry): entry is string => typeof entry === "string");
  const problems = entries.flatMap((entry, index) =>
    typeof entry === "string" ? [] : [`${field} entry ${index + 1} is ${describeValue(entry)}, not a sheet name.`],
  );
  return { request: names.length > 0 ? { sheets: names } : null, problems };
}

/** The sheets asked for in `raw`, the argument named `field`. */
export function askedSheets(field: string, raw: unknown): AskedSheets {
  if (raw === undefined || raw === null || raw === false) return { request: null, problems: [] };
  if (raw === true) return { request: { sheets: "all" }, problems: [] };
  if (Array.isArray(raw) && raw.length === 0) return { request: null, problems: [`${field} is an empty list; give ${SHEETS_SHAPE}.`] };
  if (Array.isArray(raw)) return namedSheets(field, raw);
  return { request: null, problems: [`${field} must be ${SHEETS_SHAPE}, not ${describeValue(raw)}.`] };
}

/** The indices of the sheets asked for, each once in workbook order, and the names that are no sheet. */
export function requestedSheets(workbook: Workbook, request: Exclude<SheetsRequest, null>): { indices: number[]; unknownSheets: string[] } {
  if (request.sheets === "all") return { indices: workbook.sheets.map((_, index) => index), unknownSheets: [] };
  const found = request.sheets.map((name) => ({ name, index: sheetIndex(workbook, name) }));
  const indices = [...new Set(found.flatMap(({ index }) => (index < 0 ? [] : [index])))].toSorted((left, right) => left - right);
  return { indices, unknownSheets: found.filter(({ index }) => index < 0).map(({ name }) => name) };
}
