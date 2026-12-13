// The setSheet edit through the tool call: a saved workbook's objects set by an edit leave the very file a
// create of the whole workbook with them saves, null removes one, and a refused call writes nothing.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pluginCore } from "../../src/core/plugin.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";
import { SHEET_OBJECT_FIELDS, type SheetObjectField } from "../../src/core/sheetObjectFields.ts";
import { hostContext, memoryFiles } from "./memoryFiles.ts";

const base = (): SpreadsheetSheet[] => [
  {
    name: "Data",
    data: [
      [{ v: "Region" }, { v: "Amount" }, { v: "Total" }],
      [{ v: "West" }, { v: 10 }, { v: "=SUM(Amt)" }],
      [{ v: "East" }, { v: 20 }],
    ],
  },
  { name: "Summary", data: [[{ v: "=SUM(Sales[Amount])" }]] },
];

/** A value of each field, as a sheet of a new workbook writes it. */
const SAMPLES: Record<SheetObjectField, unknown> = {
  conditionalFormats: [{ range: "B2:B3", type: "dataBar" }],
  filterViews: [{ name: "West", filters: [{ column: "A", values: ["West"] }] }],
  activeFilterView: "West",
  slicers: [{ column: "A", title: "Region" }],
  notes: [{ cell: "B2", text: "From the ledger" }],
  validations: [{ range: "B2:B3", type: "decimal", operator: "greaterThan", value: 0 }],
  columns: [{ column: "A", width: 180 }],
  rows: [{ row: 1, height: 32 }],
  freeze: { rows: 1 },
  hidden: true,
  protection: { unlocked: ["B2:B3"] },
  merges: ["C3:D3"],
  names: [{ name: "Amt", refersTo: "=Data!$B$2:$B$3" }],
  tables: [{ name: "Sales", range: "A1:B3" }],
  pivots: [{ source: "A1:B3", at: "F1", rows: ["Region"], values: ["Amount"] }],
};

const savedPath = (message: string): string => {
  const path = /Saved to (\S+) \(version/.exec(message)?.[1];
  assert.ok(path !== undefined, message);
  return path;
};

const storedAt = (files: ReturnType<typeof memoryFiles>, path: string): unknown => JSON.parse(files.store.get(path.slice("artifacts/".length)) ?? "null");

/** The file a create of `sheets` saves. */
async function created(sheets: SpreadsheetSheet[]): Promise<unknown> {
  const files = memoryFiles();
  const result = await pluginCore.execute(hostContext(files), { title: "Book", sheets });
  return storedAt(files, savedPath(result.message));
}

/** The file `edits` leave on a saved `sheets`, and the reply; throws when refused. */
async function edited(sheets: SpreadsheetSheet[], edits: unknown[]): Promise<{ stored: unknown; message: string; files: ReturnType<typeof memoryFiles> }> {
  const files = memoryFiles();
  const path = savedPath((await pluginCore.execute(hostContext(files), { title: "Book", sheets })).message);
  const args = { title: "Book", path, edits: [] };
  Object.assign(args, { edits });
  const result = await pluginCore.execute(hostContext(files), args);
  return { stored: storedAt(files, path), message: result.message, files };
}

const withFields = (fields: Partial<Record<SheetObjectField, unknown>>): SpreadsheetSheet[] => {
  const [data, summary] = base();
  assert.ok(data !== undefined && summary !== undefined);
  const record: Record<string, unknown> = { ...data, ...fields };
  const sheet: SpreadsheetSheet = { name: data.name, data: data.data };
  Object.assign(sheet, record);
  return [sheet, summary];
};

describe("setSheet through the tool call", () => {
  SHEET_OBJECT_FIELDS.forEach((field) => {
    it(`saves the file a create gives with ${field}`, async () => {
      const after = await edited(base(), [{ op: "setSheet", sheet: "Data", [field]: SAMPLES[field] }]);
      assert.deepEqual(after.stored, await created(withFields({ [field]: SAMPLES[field] })));
      assert.match(after.message, new RegExp(`^Edited spreadsheet: Book\\.[^]*Set ${field} on sheet "Data"\\.`));
    });
  });

  it("saves the file a create gives with every field at once, and recalculates what reads them", async () => {
    const after = await edited(base(), [{ op: "setSheet", sheet: "Data", ...SAMPLES }]);
    assert.deepEqual(after.stored, await created(withFields(SAMPLES)));
    assert.doesNotMatch(after.message, /#NAME\?|#REF!/);
  });

  it("removes a field given null, as a create without it", async () => {
    const after = await edited(withFields(SAMPLES), [{ op: "setSheet", sheet: "Data", names: null, tables: null, notes: null }]);
    const kept = Object.fromEntries(Object.entries(SAMPLES).filter(([field]) => !["names", "tables", "notes"].includes(field)));
    assert.deepEqual(after.stored, await created(withFields(kept)));
    assert.match(after.message, /Removed names, tables, notes from sheet "Data"\./);
  });

  it("drops a value written into a block the edit merges, and says so, as a create does", async () => {
    const after = await edited(base(), [
      { op: "setSheet", sheet: "Data", merges: ["A2:B2"] },
      { op: "set", cell: "Data!D1", v: 1 },
    ]);
    const createdSheets = withFields({ merges: ["A2:B2"] });
    createdSheets[0]?.data[0]?.push({ v: 1 });
    assert.deepEqual(after.stored, await created(createdSheets));
    assert.match(after.message, /these covered cells' values were dropped, as a merged block keeps only its top-left cell's value: B2/);
  });

  const refusals: [string, unknown[], RegExp][] = [
    ["an unknown field on set", [{ op: "set", cell: "Data!D1", v: 1, conditionalFormats: [] }], /"conditionalFormats" is not a field of set/],
    ["a fill's values flag", [{ op: "fill", from: "Data!B2", range: "Data!B3", values: true }], /"values" is not a field of fill/],
    ["a field setSheet does not change", [{ op: "setSheet", sheet: "Data", functions: [] }], /"functions" is not a field of setSheet/],
    ["a setSheet of no sheet", [{ op: "setSheet", sheet: "Nope", names: [] }], /no sheet named "Nope"/],
    [
      "a field set twice",
      [
        { op: "setSheet", sheet: "Data", names: [] },
        { op: "setSheet", sheet: "Data", names: null },
      ],
      /both set names on sheet "Data"/,
    ],
  ];
  refusals.forEach(([label, edits, expected]) => {
    it(`refuses ${label}, writing nothing`, async () => {
      const files = memoryFiles();
      const path = savedPath((await pluginCore.execute(hostContext(files), { title: "Book", sheets: base() })).message);
      const before = files.store.get(path.slice("artifacts/".length));
      const args = { title: "Book", path, edits: [] };
      Object.assign(args, { edits });
      await assert.rejects(pluginCore.execute(hostContext(files), args), (error: Error) => {
        assert.match(error.message, /nothing was written/);
        assert.match(error.message, expected);
        return true;
      });
      assert.equal(files.store.get(path.slice("artifacts/".length)), before);
    });
  });
});
