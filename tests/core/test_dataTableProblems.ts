// The reply's sentences about data tables not drawn, the tables moving with inserted and deleted rows and
// columns, and the tool's reply over a workbook drawing one (#1091).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dataTableProblems, dataTableProblemsNote } from "../../src/core/dataTableProblems.ts";
import { shiftedDataTables } from "../../src/core/dataTableShift.ts";
import { withAxisChange } from "../../src/core/axisEdit.ts";
import { executeSpreadsheet } from "../../src/core/plugin.ts";
import { DATA_TABLE_LIMITS } from "../../src/engine/dataTables.ts";
import type { SheetAxisChange } from "../../src/engine/referenceShift.ts";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";

const MODEL: StorableCell[][] = [[null, { v: "=C1*2" }], [1], [2]];
const sheetWith = (dataTables: unknown, data: StorableCell[][] = MODEL): SpreadsheetSheet => ({ name: "S", data, dataTables });

describe("dataTableProblems", () => {
  it("is nothing for drawn tables and for sheets without any", () => {
    assert.deepEqual(dataTableProblems([sheetWith([{ range: "A1:B3", columnInput: "C1" }]), { name: "T", data: [] }]), { count: 0, samples: [] });
    assert.equal(dataTableProblemsNote({ count: 0, samples: [] }), "");
  });

  it("names a table that cannot be read, one whose results are written, one overlapping, one past the bound", () => {
    const rows = DATA_TABLE_LIMITS.substitutions + 1;
    const long: StorableCell[][] = Array.from({ length: rows + 1 }, (_, index): StorableCell[] => (index === 0 ? [null, { v: "=C1" }] : [index]));
    const sheets = [
      sheetWith([{ range: "A1:B3" }, { range: "A1:B3", columnInput: "C1" }, { range: "A2:B3", columnInput: "C1" }], [...MODEL.slice(0, 2), [2, "x"]]),
      { name: "Long", data: long, dataTables: [{ range: `A1:B${rows + 1}`, columnInput: "C1" }] },
    ];
    const found = dataTableProblems(sheets);
    assert.deepEqual(found.samples, [
      'S: data table 1: give "rowInput", "columnInput" or both',
      "S: data table at A1:B3: its result cells B2:B3 must be blank, but B3 holds something",
      "S: data table at A2:B3: its result cells B3 must be blank, but B3 holds something",
      `Long: data table at A1:B${rows + 1}: it takes ${rows} calculations, past the workbook's ${DATA_TABLE_LIMITS.substitutions} for data tables`,
    ]);
    const overlapping = dataTableProblems([
      sheetWith([
        { range: "A1:B3", columnInput: "C1" },
        { range: "A2:B3", columnInput: "C1" },
      ]),
    ]);
    assert.deepEqual(overlapping.samples, ["S: data table at A2:B3: it overlaps the data table at A1:B3"]);
    assert.match(dataTableProblemsNote(found), /^ 4 data table problem\(s\): S: data table 1: /);
  });
});

const change = (kind: SheetAxisChange["kind"], axis: SheetAxisChange["axis"], at: number, count = 1): SheetAxisChange => ({
  sheet: "S",
  kind,
  axis,
  at,
  count,
});
const ON_S = { sheet: "S", sheetNames: ["S"] };

describe("shiftedDataTables", () => {
  it("moves the block and the input cells with inserted rows and columns", () => {
    const table = { range: "C2:D5", rowInput: "B4", columnInput: "B3" };
    assert.deepEqual(shiftedDataTables([table], ON_S, change("insert", "row", 1, 2)), [{ range: "C4:D7", rowInput: "B6", columnInput: "B5" }]);
    assert.deepEqual(shiftedDataTables([table], ON_S, change("insert", "column", 3)), [{ range: "D2:E5", rowInput: "B4", columnInput: "B3" }]);
  });

  it("removes a table whose block is deleted, and marks a deleted input cell so the reply names it", () => {
    assert.deepEqual(shiftedDataTables([{ range: "C2:D5", columnInput: "B3" }], ON_S, change("delete", "column", 3, 2)), []);
    const [kept] = [shiftedDataTables([{ range: "C2:D5", columnInput: "B3" }], ON_S, change("delete", "column", 2))].flat();
    assert.deepEqual(kept, { range: "B2:C5", columnInput: "#REF!" });
  });

  it("keeps what is not a list or not an object", () => {
    assert.equal(shiftedDataTables("x", ON_S, change("insert", "row", 1)), "x");
    assert.deepEqual(shiftedDataTables([7], ON_S, change("insert", "row", 1)), [7]);
  });

  it("is what a row inserted through the workbook does to a sheet's tables, and a sheet without them gains none", () => {
    const sheets = withAxisChange([sheetWith([{ range: "A1:B3", columnInput: "C1" }]), { name: "T", data: [] }], change("insert", "row", 1));
    assert.ok(Array.isArray(sheets));
    assert.deepEqual(sheets[0]?.dataTables, [{ range: "A2:B4", columnInput: "C2" }]);
    assert.equal("dataTables" in (sheets[1] ?? {}), false);
  });
});

describe("executeSpreadsheet — data tables", () => {
  it("draws the table for the reply's calculations and names one it cannot draw", async () => {
    const drawn = await executeSpreadsheet({}, { title: "t", sheets: [sheetWith([{ range: "A1:B3", columnInput: "C1" }])], explain: ["S!B3"] });
    assert.match(drawn.message ?? "", /S!B3 = 4\b/);
    assert.doesNotMatch(drawn.message ?? "", /data table problem/);
    const blocked = await executeSpreadsheet({}, { title: "t", sheets: [sheetWith([{ range: "A1:B3", rowInput: "A2" }])] });
    assert.match(blocked.message ?? "", /1 data table problem\(s\): S: data table 1: the input cell A2 lies inside the table\./);
  });
});
