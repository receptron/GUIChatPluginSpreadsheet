// What the sheet sources that load a sheet's cells from a file (json, parquet) share: each sheet giving the source's
// key becomes an ordinary sheet holding the cells loaded, without that key, and a problem in loading names the sheet.
// Other sheets, and holes, are passed on as they are.

import { isRecord } from "agentcalc/internal/guards";
import { cutText } from "./cutText";
import { sheetSentences } from "./listedFew";
import { withHolesAsNull } from "./sheetGuards";

export interface SheetSource<Request> {
  /** The sheet key that names this source: `json`, `parquet`. */
  key: string;
  /** What a sheet asks for; throws a sentence that already names the sheet. */
  requestOf: (sheet: Record<string, unknown>, name: string) => Request;
  /** The cells a request loads for sheet `name`, and the reply's sentence about them. */
  load: (request: Request, name: string) => Promise<{ data: unknown; note: string }>;
  /** The reply's sentence for the sheets past those it names one by one. */
  more: (count: number) => string;
}

/** A sheet filled by its source, without the source's key, and the reply's sentence about it. */
async function loadedSheet<Request>(sheet: Record<string, unknown>, name: string, source: SheetSource<Request>): Promise<{ sheet: unknown; note: string }> {
  const request = source.requestOf(sheet, name);
  try {
    const { data, note } = await source.load(request, name);
    const rest = Object.fromEntries(Object.entries(sheet).filter(([key]) => key !== source.key));
    return { sheet: { ...rest, data }, note };
  } catch (error) {
    throw new Error(`Sheet "${cutText(name)}": ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

/** The sheets with each sheet of `source` filled, and the reply's sentences about them ("" for none). */
export async function sheetsFrom<Request>(sheets: unknown[], source: SheetSource<Request>): Promise<{ sheets: unknown[]; note: string }> {
  const loaded = await Promise.all(
    withHolesAsNull(sheets).map(async (sheet) => {
      if (!isRecord(sheet) || sheet[source.key] === undefined) return { sheet, note: "" };
      return loadedSheet(sheet, typeof sheet["name"] === "string" ? sheet["name"] : "", source);
    }),
  );
  return {
    sheets: loaded.map((entry) => entry.sheet),
    note: sheetSentences(
      loaded.map((entry) => entry.note),
      source.more,
    ),
  };
}
