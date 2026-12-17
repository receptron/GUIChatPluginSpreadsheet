// What the Download writes for a pivot as an Excel pivot table: the plan read from the pivot, its source values and
// the table it drew (xlsxPivotPlan.ts), and the parts written from it (xlsxPivotTables.ts).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readPivotTables } from "agentcalc/internal/pivotTables";
import type { PivotTable } from "agentcalc/internal/pivotSpec";
import { pivotPlan, type PivotPlan } from "../../src/vue/xlsxPivotPlan.js";
import { cacheDefinitionXml, pivotPartsPatch, pivotTableXml } from "../../src/vue/xlsxPivotTables.js";
import { pivotCacheOf, pivotTablePartOf } from "../../src/core/xlsxPivotParts.js";

const GRID = [[], ["", "Region", "Year", "Sales", ""], ["", "E", 2024, 10], ["", "W", 2025, 20], ["", "E", 2025, 5], [], []];
/** XML 1.0 allows tab, line feed and carriage return below the space; every other control character is invalid. */
const SPACE = 0x20;
const XML_CONTROLS_ALLOWED = new Set(["\t", "\n", "\r"]);
const SPILL = [{ anchor: { row: 9, col: 1 }, area: { top: 9, left: 1, bottom: 15, right: 3 } }];

const pivotOf = (raw: Record<string, unknown>): PivotTable => {
  const [pivot] = readPivotTables([{ source: "Data!A1:E7", at: "B10", rows: ["region"], values: [{ field: "Sales" }], ...raw }]).pivots;
  if (pivot === undefined) throw new Error("the test's pivot does not read");
  return pivot;
};

describe("pivotPlan", () => {
  it("trims the source, lists a placed field's items, and places the table under its filters", () => {
    const plan = pivotPlan(
      pivotOf({ filters: [{ field: "Year", items: [2025] }], values: [{ field: "Sales", function: "COUNT", showAs: "percentOfGrandTotal" }] }),
      "Data",
      GRID,
      SPILL,
    );
    assert.deepEqual(plan, {
      sourceSheet: "Data",
      sourceRef: "B2:D5",
      fields: [
        { name: "Region", items: ["E", "W"] },
        { name: "Year", items: [2024, 2025] },
        { name: "Sales", items: [] },
      ],
      rows: [0],
      columns: [],
      pages: [{ field: 1, kept: [1] }],
      data: [{ field: 2, subtotal: "countNums", showDataAs: "percentOfTotal", baseField: 0, baseItem: 0 }],
      location: "B12:D16",
    });
  });

  it("lists an axis field's items in the order the pivot draws them, which Excel keeps as the field's manual order, and a filter's in source order", () => {
    const unsorted = [[], ["", "Region", "Year", "Sales", ""], ["", "W", 2025, 10], ["", "e", 2024, 20], ["", "E", 10, 5], [], []];
    const plan = pivotPlan(pivotOf({ columns: ["Year"] }), "Data", unsorted, SPILL);
    assert.deepEqual(
      plan?.fields.map((field) => field.items),
      [["e", "W"], [10, 2024, 2025], []],
    );
    const filtered = pivotPlan(pivotOf({ filters: [{ field: "Year", items: [2025, 10] }] }), "Data", unsorted, SPILL);
    assert.deepEqual(
      filtered?.fields.map((field) => field.items),
      [["e", "W"], [2025, 2024, 10], []],
    );
  });

  it("writes a value shown against a base field with the field's place and the item's place among its items", () => {
    const columns = { columns: ["Year"] };
    const shown = [
      { field: "Sales", showAs: "runningTotalIn", baseField: "year" },
      { field: "Sales", showAs: "percentDifferenceFrom", baseField: "Region", baseItem: "w" },
      { field: "Sales", showAs: "differenceFrom", baseField: "Year", baseItem: "(next)" },
    ];
    const plan = pivotPlan(pivotOf({ ...columns, values: shown }), "Data", GRID, SPILL);
    assert.deepEqual(
      plan?.data.map(({ showDataAs, baseField, baseItem }) => [showDataAs, baseField, baseItem]),
      [
        ["runningTotal", 1, 0],
        ["percentDiff", 0, 1],
        ["difference", 1, 1048829],
      ],
    );
    const xml = pivotTableXml(plan ?? PLAN, 1, 1);
    assert.match(xml, /showDataAs="runningTotal" baseField="1" baseItem="0"\/>/);
    assert.match(xml, /showDataAs="percentDiff" baseField="0" baseItem="1"\/>/);
    assert.match(xml, /showDataAs="difference" baseField="1" baseItem="1048829"\/>/);
  });

  it("gives none for MEDIAN, a date group, a field the source lacks, a pivot that drew nothing, or a blank source", () => {
    const cases = [
      pivotPlan(pivotOf({ values: [{ field: "Sales", function: "MEDIAN" }] }), "Data", GRID, SPILL),
      pivotPlan(pivotOf({ rows: [{ field: "Year", group: "year" }] }), "Data", GRID, SPILL),
      pivotPlan(pivotOf({ rows: ["Missing"] }), "Data", GRID, SPILL),
      pivotPlan(pivotOf({}), "Data", GRID, []),
      pivotPlan(pivotOf({}), "Data", [[]], SPILL),
      pivotPlan(pivotOf({ filters: [{ field: "Year", items: [2023] }] }), "Data", GRID, SPILL),
      pivotPlan(pivotOf({ values: [{ field: "Sales", showAs: "differenceFrom", baseField: "Region", baseItem: "N" }] }), "Data", GRID, SPILL),
    ];
    assert.deepEqual(cases, [null, null, null, null, null, null, null]);
    const partly = pivotPlan(pivotOf({ filters: [{ field: "Year", items: [2023, 2025] }] }), "Data", GRID, SPILL);
    assert.deepEqual(partly?.pages, [{ field: 1, kept: [1] }]);
  });

  it("reads a source past the sheet's last column only as far as its data reaches", () => {
    const plan = pivotPlan(pivotOf({ source: "Data!A1:XFD1048576" }), "Data", GRID, SPILL);
    assert.equal(plan?.sourceRef, "B2:D5");
    assert.equal(pivotPlan(pivotOf({ source: "Data!Z1:XFD9" }), "Data", GRID, SPILL), null);
  });
});

const PLAN: PivotPlan = {
  sourceSheet: "Q1 & Data",
  sourceRef: "A1:C9",
  fields: [
    { name: "Region", items: ["E", 'W "x"'] },
    { name: "Year", items: [2024, 2025, true] },
    { name: "Sales", items: [] },
  ],
  rows: [0],
  columns: [],
  pages: [{ field: 1, kept: [0, 2] }],
  data: [
    { field: 2, subtotal: "sum", showDataAs: null, baseField: 0, baseItem: 0 },
    { field: 2, subtotal: "average", showDataAs: "percentOfRow", baseField: 0, baseItem: 0 },
  ],
  location: "B5:E9",
};

const firstDataRow = (plan: PivotPlan): string | undefined => /firstDataRow="(\d+)"/.exec(pivotTableXml(plan, 1, 1))?.[1];

const firstDataCol = (rows: number[]): string | undefined => /firstDataCol="(\d+)"/.exec(pivotTableXml({ ...PLAN, rows }, 1, 1))?.[1];

describe("the pivot parts written", () => {
  it("read back as the plan: source, fields and items, axes, filter and data fields", () => {
    const cache = pivotCacheOf(cacheDefinitionXml(PLAN));
    assert.deepEqual([cache.sheet, cache.ref, cache.fields.map((field) => field.items)], ["Q1 & Data", "A1:C9", [["E", 'W "x"'], [2024, 2025, true], []]]);
    const table = pivotTablePartOf(pivotTableXml(PLAN, 3, 3));
    assert.deepEqual(table.rows, [0]);
    assert.deepEqual(table.columns, [-2]);
    assert.deepEqual(table.pages, [{ field: 1, item: null }]);
    assert.deepEqual(
      table.items[1]?.map((item) => item.hidden),
      [false, true, false],
    );
    assert.deepEqual(table.data, [
      { field: 2, subtotal: "sum", showDataAs: "normal", baseField: 0, baseItem: 0 },
      { field: 2, subtotal: "average", showDataAs: "percentOfRow", baseField: 0, baseItem: 0 },
    ]);
    assert.match(pivotTableXml(PLAN, 3, 3), /name="Sum of Sales".*name="Average of Sales"/);
    assert.match(pivotTableXml({ ...PLAN, pages: [{ field: 1, kept: [1] }] }, 1, 1), /<pageField fld="1" item="1" hier="-1"\/>/);
  });

  it("starts the data below a header row per column field, as LibreOffice and Excel write it", () => {
    const [sum] = PLAN.data;
    assert.ok(sum);
    assert.equal(firstDataRow({ ...PLAN, columns: [], data: [sum] }), "1");
    assert.equal(firstDataRow(PLAN), "2");
    assert.equal(firstDataRow({ ...PLAN, columns: [1] }), "3");
  });

  it("puts every row field in one label column, as the compact layout it declares does", () => {
    assert.deepEqual([firstDataCol([]), firstDataCol([0]), firstDataCol([0, 1])], ["0", "1", "1"]);
  });

  it("adds the parts, relationships, caches and content types, and nothing without a pivot", () => {
    const parts = new Map([
      ["[Content_Types].xml", "<Types></Types>"],
      ["xl/workbook.xml", "<workbook><sheets/><calcPr/></workbook>"],
      ["xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId3" Target="x"/></Relationships>'],
      ["xl/worksheets/sheet2.xml", "<worksheet/>"],
    ]);
    const read = (path: string): string | null => parts.get(path) ?? null;
    const written = pivotPartsPatch(read, [
      { sheetIndex: 0, pivots: [] },
      { sheetIndex: 1, pivots: [PLAN, PLAN] },
    ]);
    assert.deepEqual([...written.keys()].toSorted(), [
      "[Content_Types].xml",
      "xl/_rels/workbook.xml.rels",
      "xl/pivotCache/pivotCacheDefinition1.xml",
      "xl/pivotCache/pivotCacheDefinition2.xml",
      "xl/pivotTables/_rels/pivotTable1.xml.rels",
      "xl/pivotTables/_rels/pivotTable2.xml.rels",
      "xl/pivotTables/pivotTable1.xml",
      "xl/pivotTables/pivotTable2.xml",
      "xl/workbook.xml",
      "xl/worksheets/_rels/sheet2.xml.rels",
    ]);
    assert.match(
      written.get("xl/workbook.xml") ?? "",
      /<calcPr\/><pivotCaches><pivotCache cacheId="1" r:id="rId4"\/><pivotCache cacheId="2" r:id="rId5"\/><\/pivotCaches><\/workbook>/,
    );
    assert.match(written.get("xl/pivotTables/pivotTable2.xml") ?? "", /cacheId="2"/);
    assert.equal(pivotPartsPatch(read, [{ sheetIndex: 1, pivots: [] }]).size, 0);
    assert.throws(() => pivotPartsPatch(() => null, [{ sheetIndex: 1, pivots: [PLAN] }]));
  });
});

describe("a pivot's parts with characters XML cannot hold", () => {
  it("writes a control character in a field name, an item, a sheet name or a value's name as Excel's _xHHHH_", () => {
    const plan: PivotPlan = {
      sourceSheet: "Da\u0003ta",
      sourceRef: "A1:B3",
      fields: [
        { name: "A\u0001B", items: ["x\u0002y", "z"] },
        { name: "Sales", items: [] },
      ],
      rows: [0],
      columns: [],
      pages: [],
      data: [{ field: 1, subtotal: "sum", showDataAs: "normal", baseField: 0, baseItem: 0 }],
      location: "D1:E4",
    };
    const parts = [cacheDefinitionXml(plan), pivotTableXml(plan, 1, 1)].join("");
    const xmlInvalid = [...parts].filter((char) => char.charCodeAt(0) < SPACE && !XML_CONTROLS_ALLOWED.has(char));
    assert.deepEqual(xmlInvalid, []);
    ["A_x0001_B", "x_x0002_y", "Da_x0003_ta"].forEach((written) => assert.ok(parts.includes(written), written));
    const cache = pivotCacheOf(cacheDefinitionXml(plan));
    assert.deepEqual([cache.fields[0]?.name, cache.fields[0]?.items], ["A\u0001B", ["x\u0002y", "z"]]);
  });
});
