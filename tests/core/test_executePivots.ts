// Pivots through the tool (#1107): the workbook keeps them as written, the reply names one it cannot draw,
// and the reply's calculations (errors, explained cells) see the pivot's cells and GETPIVOTDATA's answers.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hostContext, memoryFiles } from "./memoryFiles.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const DATA: SpreadsheetSheet = {
  name: "Data",
  data: [
    [{ v: "Region" }, { v: "Sales" }],
    [{ v: "East" }, { v: 10 }],
    [{ v: "West" }, { v: 20 }],
    [{ v: "East" }, { v: 5 }],
  ],
};
const PIVOTS = [{ source: "Data!A1:B4", at: "A3", rows: ["Region"], values: [{ field: "Sales", function: "SUM" }] }];
const report: SpreadsheetSheet = { name: "Report", data: [[{ v: '=GETPIVOTDATA("Sales",A3,"Region","East")' }]], pivots: PIVOTS };

describe("executeSpreadsheet — pivots", () => {
  it("draws the pivot for the reply's calculations: GETPIVOTDATA reads it", async () => {
    const result = await executeSpreadsheet({}, { title: "t", sheets: [DATA, report], explain: ["Report!A1", "Report!B4"] });
    assert.match(result.message ?? "", /Report!A1 = 15, from =GETPIVOTDATA/);
    assert.match(result.message ?? "", /Report!B4 = 15\b/);
    assert.doesNotMatch(result.message ?? "", /pivot problem/);
  });

  it("names a pivot it cannot draw", async () => {
    const blocked: SpreadsheetSheet = { ...report, pivots: [...PIVOTS, { ...PIVOTS[0], at: "A1" }, { source: "Data!A1:B4" }] };
    const result = await executeSpreadsheet({}, { title: "t", sheets: [DATA, blocked] });
    assert.match(
      result.message ?? "",
      /2 pivot problem\(s\): Report: pivot 3: "at" must be one cell[^;]*; Report: pivot at A1: A1 holds something, so the pivot is not drawn\./,
    );
  });

  it("names a pivot whose anchor draws an error the stored cells cannot explain: a computed header, a blocked spill", async () => {
    const computedHeader: SpreadsheetSheet = { ...DATA, data: [[{ v: '="Region"' }, { v: "Sales" }], ...DATA.data.slice(1)] };
    const missing = await executeSpreadsheet({}, { title: "t", sheets: [computedHeader, { ...report, pivots: [{ ...PIVOTS[0], rows: ["Area"] }] }] });
    assert.match(missing.message ?? "", /1 pivot problem\(s\): Report: pivot at A3: it draws #VALUE!\./);
    const blocking: SpreadsheetSheet = { ...report, data: [...report.data, [], [], [{ v: "" }, { v: "in the way" }]] };
    const blocked = await executeSpreadsheet({}, { title: "t", sheets: [DATA, blocking] });
    assert.match(blocked.message ?? "", /Report: pivot at A3: it draws #SPILL!/);
  });

  it("keeps the pivots in the saved workbook as written, the anchor cell still empty", async () => {
    const files = memoryFiles();
    await executeSpreadsheet(hostContext(files), { title: "t", sheets: [DATA, report] });
    const saved = JSON.parse([...files.store.values()][0] ?? "[]");
    assert.deepEqual(saved[1].pivots, PIVOTS);
    assert.deepEqual(saved[1].data, report.data);
  });
});
