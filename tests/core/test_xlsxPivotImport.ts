// Opening an .xlsx file's pivot tables: the markup read (xlsxPivotParts.ts), each pivot as a sheet's `pivots` entry or
// why it is not kept (xlsxPivotSpec.ts), and files Excel and LibreOffice wrote opened whole.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "agentcalc/internal/functions/index";
import { MAX_PIVOT_FIELDS, MAX_PIVOT_ITEMS, pivotCacheOf, pivotTablePartOf, type PivotCache, type PivotTablePart } from "../../src/core/xlsxPivotParts.js";
import { readPivot } from "../../src/core/xlsxPivotSpec.js";
import { droppedAfterPivots, xlsxPivotNote } from "../../src/core/xlsxPivotNote.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { MAX_XLSX_PIVOTS, withImportedPivots } from "../../src/core/xlsxPivotImport.js";
import { isRecord } from "agentcalc/internal/guards";
import { bytesFiles } from "./xlsxBooks.js";

const CACHE = pivotCacheOf(
  [
    '<pivotCacheDefinition><cacheSource type="worksheet"><worksheetSource ref="A1:D5" sheet="Data &amp; More"/></cacheSource><cacheFields count="4">',
    '<cacheField name="Region"><sharedItems count="3"><s v="E"/><s v="W &lt;x&gt;"/><m/></sharedItems></cacheField>',
    '<cacheField name="Year"><sharedItems count="2"><n v="2024"/><n v="2025"/></sharedItems></cacheField>',
    '<cacheField name="Sales"><sharedItems/></cacheField>',
    '<cacheField name="Ok"><sharedItems count="1"><b v="1"/></sharedItems></cacheField>',
    "</cacheFields></pivotCacheDefinition>",
  ].join(""),
);

/** A pivot table part over CACHE with `parts` of its markup inside. */
const tableOf = (inside: string, location = "B6:D9"): PivotTablePart =>
  pivotTablePartOf(`<pivotTableDefinition name="P1" cacheId="1"><location ref="${location}" firstHeaderRow="1"/>${inside}</pivotTableDefinition>`);

const FIELDS = (yearItems: string) =>
  `<pivotFields count="4"><pivotField axis="axisRow"><items count="3"><item x="0"/><item x="1"/><item t="default"/></items></pivotField><pivotField axis="axisPage">${yearItems}</pivotField><pivotField dataField="1"/><pivotField/></pivotFields>`;
const ROWS = '<rowFields count="1"><field x="0"/></rowFields>';
// CACHE with Region's blank item left out, so FIELDS lists every item it holds (a running total needs the whole order).
const listedWhole: PivotCache = { ...CACHE, fields: CACHE.fields.map((field, at) => (at === 0 ? { ...field, items: ["E", "W <x>"] } : field)) };

const repeated = (tag: string, count: number): string => tag.repeat(count);

/** The shared items a cache field whose `<sharedItems>` holds `body` reads. */
const itemsOf = (body: string) =>
  pivotCacheOf(`<cacheFields><cacheField name="F"><sharedItems>${body}</sharedItems></cacheField></cacheFields>`).fields[0]?.items;

describe("pivotCacheOf and pivotTablePartOf", () => {
  it("read a cache's source, fields and shared items, and a table's fields", () => {
    assert.deepEqual(CACHE.fields[0], { name: "Region", items: ["E", "W <x>", null], calculated: false, grouped: false });
    assert.deepEqual([CACHE.ref, CACHE.sheet, CACHE.fields[3]?.items], ["A1:D5", "Data & More", [true]]);
    const table = tableOf(
      `${FIELDS("")}${ROWS}<colFields><field x="-2"/></colFields><pageFields><pageField fld="1" item="1"/></pageFields><dataFields><dataField fld="2" subtotal="average" showDataAs="percentOfRow"/><dataField fld="2"/></dataFields>`,
    );
    assert.deepEqual(table.rows, [0]);
    assert.deepEqual(table.columns, [-2]);
    assert.deepEqual(table.pages, [{ field: 1, item: 1 }]);
    assert.deepEqual(table.data, [
      { field: 2, subtotal: "average", showDataAs: "percentOfRow", baseField: -1, baseItem: -1 },
      { field: 2, subtotal: "sum", showDataAs: "normal", baseField: -1, baseItem: -1 },
    ]);
  });

  it("read single-quoted items, and decode each attribute once", () => {
    const cache = pivotCacheOf(
      "<cacheSource><worksheetSource ref='A1:B2' sheet='a&amp;lt;b'/></cacheSource><cacheFields><cacheField name='x &amp;amp; y'><sharedItems><s v='East'/><n v='2'/><s v='&amp;lt;'/></sharedItems></cacheField></cacheFields>",
    );
    assert.deepEqual([cache.sheet, cache.fields[0]?.name, cache.fields[0]?.items], ["a&lt;b", "x &amp; y", ["East", 2, "&lt;"]]);
  });

  it("read a date item as the serial its source cells hold, and one that is no date as its text", () => {
    const dates = pivotCacheOf(
      '<cacheFields><cacheField name="D"><sharedItems><d v="2025-01-01T00:00:00"/><d v="2024-03-10T12:00:00"/><d v="1900-01-01T00:00:00"/><d v="1900-03-01T00:00:00"/><d v="soon"/></sharedItems></cacheField></cacheFields>',
    );
    assert.deepEqual(dates.fields[0]?.items, [45658, 45361.5, 1, 61, "soon"]);
  });

  it("read each shared item once, the member properties and tuples it holds not read as items", () => {
    assert.deepEqual(itemsOf('<s v="A"><x v="0"/></s><s v="B"/><s v="C"/>'), ["A", "B", "C"]);
    const plain = '<s v="A"/><n v="2"/><b v="1"/><d v="2025-01-01T00:00:00"/><e v="#N/A"/><m/><s v="Z"/>';
    const nested = [
      '<s v="A"><tpls c="1"><tpl fld="0" item="0"/></tpls><x v="1"/></s>',
      '<n v="2"><tpls c="1"><tpl fld="1" item="0"/></tpls><x v="0"/><x v="2"/></n>',
      '<b v="1"><x v="0"/></b>',
      '<d v="2025-01-01T00:00:00"><x v="0"/></d>',
      '<e v="#N/A"><tpls c="1"><tpl fld="0" item="1"/></tpls><x v="0"/></e>',
      '<m><tpls c="1"><tpl fld="0" item="0"/></tpls><x v="0"/></m>',
      '<s v="Z"></s>',
    ].join("");
    const expected = ["A", 2, true, 45658, null, null, "Z"];
    assert.deepEqual([itemsOf(plain), itemsOf(nested)], [expected, expected]);
    assert.deepEqual(itemsOf('<x:s v="A"><x:x v="0"/></x:s><x:n v="2"/><s v="a>b"/>'), ["A", 2, "a>b"]);
    assert.deepEqual(itemsOf('<constructor v="1"/><toString/><other v="2"/><s v="A"/>'), [null, null, null, "A"]);
  });

  it("read a broken shared items body as far as its items can be told apart", () => {
    assert.deepEqual(itemsOf(""), []);
    assert.deepEqual(itemsOf('<s v="A"><x v="0"></s><s v="B"/>'), ["A", "B"]);
    assert.deepEqual(itemsOf('</x><s v="A"/><s v="B/><s v="C"/>'), ["A", "C"]);
    const many = `<cacheFields><cacheField name="N"><sharedItems>${'<n v="1"><x v="0"/></n>'.repeat(MAX_PIVOT_ITEMS + 1)}</sharedItems></cacheField></cacheFields>`;
    assert.deepEqual(
      pivotCacheOf(many).fields[0]?.items,
      Array.from({ length: MAX_PIVOT_ITEMS }, () => 1),
    );
  });

  it("read nothing from empty or broken markup, and cap a field's items", () => {
    assert.deepEqual(pivotCacheOf(""), { ref: "", sheet: "", name: "", fields: [] });
    assert.deepEqual(pivotTablePartOf("<pivotTableDefinition"), {
      name: "",
      location: "",
      rows: [],
      columns: [],
      pages: [],
      data: [],
      items: [],
      sortTypes: [],
      totalsLast: [],
    });
    const many = `<cacheFields><cacheField name="N"><sharedItems>${"<n v='1'/>".repeat(MAX_PIVOT_ITEMS + 1)}</sharedItems></cacheField></cacheFields>`;
    assert.equal(pivotCacheOf(many).fields[0]?.items.length, MAX_PIVOT_ITEMS);
    const fields = pivotCacheOf(`<cacheFields>${'<cacheField name="F"/>'.repeat(MAX_PIVOT_FIELDS + 2)}</cacheFields>`);
    assert.equal(fields.fields.length, MAX_PIVOT_FIELDS);
  });

  it("cap a table's fields, each axis and each field's items, reading the first list of each", () => {
    const table = tableOf(
      [
        `<pivotFields>${repeated(`<pivotField><items>${repeated('<item x="0"/>', MAX_PIVOT_ITEMS + 2)}</items></pivotField>`, 1)}${repeated("<pivotField/>", MAX_PIVOT_FIELDS + 1)}</pivotFields>`,
        `<rowFields>${repeated('<field x="0"/>', MAX_PIVOT_FIELDS + 2)}</rowFields><rowFields><field x="1"/></rowFields>`,
        `<colFields>${repeated('<field x="1"/>', MAX_PIVOT_FIELDS + 2)}</colFields>`,
        `<pageFields>${repeated('<pageField fld="1"/>', MAX_PIVOT_FIELDS + 2)}</pageFields>`,
        `<dataFields>${repeated('<dataField fld="2"/>', MAX_PIVOT_FIELDS + 2)}</dataFields>`,
      ].join(""),
    );
    assert.deepEqual(
      [table.items.length, table.items[0]?.length, table.rows.length, table.columns.length, table.pages.length, table.data.length],
      [MAX_PIVOT_FIELDS, MAX_PIVOT_ITEMS, MAX_PIVOT_FIELDS, MAX_PIVOT_FIELDS, MAX_PIVOT_FIELDS, MAX_PIVOT_FIELDS],
    );
    assert.ok(table.rows.every((field) => field === 0));
    const odd = pivotCacheOf('<cacheFields><cacheField name="C" formula="A*2"/><cacheField name="D"><fieldGroup base="0"/></cacheField></cacheFields>');
    assert.deepEqual(
      odd.fields.map((field) => [field.calculated, field.grouped]),
      [
        [true, false],
        [false, true],
      ],
    );
  });
});

const DATA = '<dataFields count="1"><dataField fld="2" subtotal="countNums"/></dataFields>';
const YEARS = (first: string) => `<items count="3"><item${first} x="0"/><item x="1"/><item t="default"/></items>`;
/** What readPivot made of `inside`: the spec, or why not. */
const specOf = (inside: string, cache: PivotCache = CACHE, location?: string): unknown => {
  const result = readPivot(tableOf(inside, location), cache, "Data!A1:D5");
  return typeof result === "string" ? result : result.spec;
};
const BASE = { source: "Data!A1:D5", at: "B4", rows: ["Region"], values: [{ field: "Sales", function: "COUNT" }] };

describe("readPivot", () => {
  it("reads rows, values and a one-item filter, placing `at` above the filter and the blank row", () => {
    const result = readPivot(tableOf(`${FIELDS(YEARS(""))}${ROWS}<pageFields><pageField fld="1" item="1"/></pageFields>${DATA}`), CACHE, "Data!A1:D5");
    assert.deepEqual(result, { spec: { ...BASE, filters: [{ field: "Year", items: [2025] }] }, area: { top: 3, bottom: 8, left: 1, right: 3 } });
  });

  it("reads a filter hiding items as the items it keeps, and one hiding none as keeping all", () => {
    assert.deepEqual(specOf(`${FIELDS(YEARS(' h="1"'))}${ROWS}<pageFields><pageField fld="1"/></pageFields>${DATA}`), {
      ...BASE,
      filters: [{ field: "Year", items: [2025] }],
    });
    assert.deepEqual(specOf(`${FIELDS(YEARS(""))}${ROWS}<pageFields><pageField fld="1"/></pageFields>${DATA}`), { ...BASE, filters: [{ field: "Year" }] });
  });

  it("reads columns, the values' own place left out, and each function and share", () => {
    const cols = '<colFields><field x="3"/><field x="-2"/></colFields>';
    const data = '<dataFields><dataField fld="2" subtotal="stdDevp" showDataAs="percentOfCol"/><dataField fld="2"/></dataFields>';
    assert.deepEqual(specOf(`${ROWS}${cols}${data}`, CACHE, "B4:D9"), {
      source: "Data!A1:D5",
      at: "B4",
      rows: ["Region"],
      columns: ["Ok"],
      values: [
        { field: "Sales", function: "STDEV.P", showAs: "percentOfColumnTotal" },
        { field: "Sales", function: "SUM" },
      ],
    });
  });

  it("reads a value shown against a base field, its item by place among the field's items", () => {
    const data = [
      '<dataFields><dataField fld="2" showDataAs="runningTotal" baseField="0" baseItem="0"/>',
      '<dataField fld="2" showDataAs="difference" baseField="0" baseItem="1"/>',
      '<dataField fld="2" showDataAs="percentDiff" baseField="0" baseItem="1048828"/></dataFields>',
    ].join("");
    const spec = specOf(`${FIELDS("")}${ROWS}${data}`, listedWhole, "B4:D9");
    assert.ok(isRecord(spec), String(spec));
    assert.deepEqual(spec["values"], [
      { field: "Sales", function: "SUM", showAs: "runningTotalIn", baseField: "Region" },
      { field: "Sales", function: "SUM", showAs: "differenceFrom", baseField: "Region", baseItem: "W <x>" },
      { field: "Sales", function: "SUM", showAs: "percentDifferenceFrom", baseField: "Region", baseItem: "(previous)" },
    ]);
    const offAxes = '<dataFields><dataField fld="2" showDataAs="runningTotal" baseField="1" baseItem="0"/></dataFields>';
    assert.equal(specOf(`${FIELDS("")}${ROWS}${offAxes}`), 'its value "Sales" is summarised or shown in a way a pivot here lacks');
    const caseTwins: PivotCache = { ...CACHE, fields: CACHE.fields.map((field, at) => (at === 0 ? { ...field, items: ["E", "e"] } : field)) };
    const fixed = '<dataFields><dataField fld="2" showDataAs="difference" baseField="0" baseItem="0"/></dataFields>';
    assert.equal(specOf(`${FIELDS("")}${ROWS}${fixed}`, caseTwins, "B4:D9"), 'its value "Sales" is summarised or shown in a way a pivot here lacks');
    const placeless = [' baseItem="-2"', "", ' baseItem="2"'].map((attribute) =>
      specOf(`${FIELDS("")}${ROWS}<dataFields><dataField fld="2" showDataAs="difference" baseField="0"${attribute}/></dataFields>`, listedWhole, "B4:D9"),
    );
    assert.deepEqual(
      placeless,
      Array.from({ length: 3 }, () => 'its value "Sales" is summarised or shown in a way a pivot here lacks'),
    );
    const cut = ["E", "W <x>", null, ...Array.from({ length: MAX_PIVOT_ITEMS - 3 }, (_, at) => at)];
    const cutShort: PivotCache = { ...CACHE, fields: CACHE.fields.map((field, at) => (at === 0 ? { ...field, items: cut } : field)) };
    assert.equal(specOf(`${FIELDS("")}${ROWS}${fixed}`, cutShort, "B4:D9"), 'its value "Sales" is summarised or shown in a way a pivot here lacks');
    const totalsBetween = FIELDS("").replace('<item x="0"/><item x="1"/><item t="default"/>', '<item x="0"/><item t="default"/><item x="1"/>');
    assert.equal(specOf(`${totalsBetween}${ROWS}${fixed}`, listedWhole, "B4:D9"), 'its value "Sales" is summarised or shown in a way a pivot here lacks');
    const noTotals = FIELDS("").replace('<item t="default"/>', "");
    assert.ok([FIELDS(""), noTotals].every((fields) => isRecord(specOf(`${fields}${ROWS}${fixed}`, listedWhole, "B4:D9"))));
  });

  it("counts a t=\"data\" item among a field's items, and reads each field's sortType", () => {
    const fields =
      '<pivotFields><pivotField axis="axisRow" sortType="descending"><items><item t="data" x="1"/><item x="0"/><item t="sum"/><item t="default"/></items></pivotField><pivotField/></pivotFields>';
    const table = tableOf(`${fields}${ROWS}${DATA}`);
    assert.deepEqual(table.items[0], [
      { shared: 1, hidden: false },
      { shared: 0, hidden: false },
    ]);
    assert.deepEqual(table.sortTypes, ["descending", "manual"]);
    assert.deepEqual(table.totalsLast, [true, true]);
  });

  it("keeps as values a running total or previous / next item along a field Excel sorts itself, lists out of order, or lists only in part", () => {
    const running = '<dataFields><dataField fld="2" showDataAs="runningTotal" baseField="0" baseItem="0"/></dataFields>';
    const previous = '<dataFields><dataField fld="2" showDataAs="difference" baseField="0" baseItem="1048828"/></dataFields>';
    const fixed = '<dataFields><dataField fld="2" showDataAs="difference" baseField="0" baseItem="0"/></dataFields>';
    const descending = FIELDS("").replace('<pivotField axis="axisRow">', '<pivotField axis="axisRow" sortType="descending">');
    const reordered = FIELDS("").replace('<item x="0"/><item x="1"/>', '<item x="1"/><item x="0"/>');
    const ascending = reordered.replace('<pivotField axis="axisRow">', '<pivotField axis="axisRow" sortType="ascending">');
    const LACKS = 'its value "Sales" is summarised or shown in a way a pivot here lacks';
    assert.deepEqual(
      [descending, reordered, ascending].flatMap((fields) => [running, previous].map((data) => specOf(`${fields}${ROWS}${data}`, listedWhole, "B4:D9"))),
      [LACKS, LACKS, LACKS, LACKS, LACKS, LACKS],
    );
    assert.equal(specOf(`${FIELDS("")}${ROWS}${running}`, CACHE, "B4:D9"), LACKS);
    const twice = FIELDS("").replace('<item x="0"/><item x="1"/>', '<item x="0"/><item x="0"/>');
    assert.equal(specOf(`${twice}${ROWS}${running}`, listedWhole, "B4:D9"), LACKS);
    const kept = [`${descending}${ROWS}${fixed}`, `${FIELDS("")}${ROWS}${running}`, `${FIELDS("")}${ROWS}${previous}`].map((inside) =>
      specOf(inside, listedWhole, "B4:D9"),
    );
    assert.ok(kept.every(isRecord), JSON.stringify(kept));
  });

  it("reads a base field among the column fields, and a base item through the field's item to its shared item", () => {
    const reordered = FIELDS("")
      .replace('<item x="0"/><item x="1"/>', '<item x="1"/><item x="0"/>')
      .replace("<pivotField/></pivotFields>", '<pivotField axis="axisCol"><items><item x="0"/><item t="default"/></items></pivotField></pivotFields>');
    const cols = '<colFields><field x="3"/></colFields>';
    const data = [
      '<dataFields><dataField fld="2" showDataAs="difference" baseField="0" baseItem="0"/>',
      '<dataField fld="2" showDataAs="runningTotal" baseField="3" baseItem="0"/></dataFields>',
    ].join("");
    const spec = specOf(`${reordered}${ROWS}${cols}${data}`, CACHE, "B4:D9");
    assert.ok(isRecord(spec), String(spec));
    assert.deepEqual(spec["values"], [
      { field: "Sales", function: "SUM", showAs: "differenceFrom", baseField: "Region", baseItem: "W <x>" },
      { field: "Sales", function: "SUM", showAs: "runningTotalIn", baseField: "Ok" },
    ]);
  });

  it("names each pivot a pivot here cannot hold", () => {
    const calculated = pivotCacheOf('<cacheFields><cacheField name="C" formula="1"/><cacheField name="S"/></cacheFields>');
    const cases: [unknown, string][] = [
      [specOf(`${ROWS}<dataFields><dataField fld="9"/></dataFields>`), "it places a field its cache does not hold"],
      [
        specOf('<rowFields><field x="0"/></rowFields><dataFields><dataField fld="1"/></dataFields>', calculated),
        'its field "C" is calculated, which a pivot here does not hold',
      ],
      [specOf(DATA), "it has no row field, which a pivot here needs"],
      [specOf(ROWS), "it has no value field"],
      [
        specOf(`<pivotFields><pivotField axis="axisRow"><items><item h="1" x="0"/></items></pivotField></pivotFields>${ROWS}${DATA}`),
        "a row or column field hides items, which a pivot here does not",
      ],
      [
        specOf(`${ROWS}<dataFields><dataField fld="2" showDataAs="difference"/></dataFields>`),
        'its value "Sales" is summarised or shown in a way a pivot here lacks',
      ],
      [
        specOf(`${FIELDS('<items><item x="5"/></items>')}${ROWS}<pageFields><pageField fld="1" item="0"/></pageFields>${DATA}`),
        "a report filter keeps a blank, an error or no item",
      ],
      [specOf(`${ROWS}${DATA}`, CACHE, "Q"), "its location is no range on its sheet"],
      [
        specOf(`${FIELDS(YEARS(""))}${ROWS}<pageFields><pageField fld="1"/></pageFields>${DATA}`, CACHE, "A1:B2"),
        "its report filters would sit above the sheet's first row",
      ],
    ];
    cases.forEach(([actual, expected]) => assert.deepEqual(actual, expected));
  });
});

describe("the reply about pivots", () => {
  it("names the pivots not kept, and leaves pivot tables out of the dropped list once read", () => {
    const report = { found: true, notKept: [{ sheet: "R", pivot: "P1", reason: "it has no value field" }] };
    assert.equal(xlsxPivotNote(report), ' Pivot tables not kept, their saved values left as cells: "R"!P1 (it has no value field).');
    assert.equal(xlsxPivotNote({ found: true, notKept: [] }), "");
    assert.deepEqual(droppedAfterPivots(["charts", "pivot tables"], report), ["charts"]);
    assert.deepEqual(droppedAfterPivots(["pivot tables"], { found: false, notKept: [] }), ["pivot tables"]);
  });
});

const fixture = (path: string): Uint8Array => new Uint8Array(readFileSync(new URL(path, import.meta.url)));
const valueAt = (cell: unknown): unknown => (isRecord(cell) ? cell["v"] : cell);

describe("opening files with pivot tables", () => {
  it("keeps the pivot Excel saved in example.xlsx and clears its saved cells", async () => {
    const book = await openedWorkbook({ file: "artifacts/e.xlsx" }, bytesFiles({ "e.xlsx": fixture("fixtures/xlsx-layout/example.xlsx") }));
    const sheet = book.sheets.find((each) => each.name === "Sheet4");
    assert.deepEqual(sheet?.pivots, [{ source: "Table!A1:D4", at: "A3", rows: ["Cars", "Make", "Other"], values: [{ field: "Year", function: "SUM" }] }]);
    assert.ok((sheet?.data ?? []).slice(2, 13).every((row) => row.slice(0, 2).every((cell) => valueAt(cell) === null || valueAt(cell) === undefined)));
    assert.doesNotMatch(book.note, /pivot tables/);
  });

  it("keeps the pivots LibreOffice rebuilt from a download's definitions, and when a shared item holds a member property", async () => {
    const pivotsOf = async (name: string): Promise<unknown> => {
      const book = await openedWorkbook({ file: "artifacts/l.xlsx" }, bytesFiles({ "l.xlsx": fixture(`fixtures/xlsx-pivots/${name}`) }));
      return book.sheets[1]?.pivots;
    };
    const resaved = await pivotsOf("download_resaved_by_libreoffice.xlsx");
    assert.deepEqual(await pivotsOf("member_property_in_shared_item.xlsx"), resaved);
    assert.deepEqual(resaved, [
      {
        source: "Data!A1:D5",
        at: "B4",
        rows: ["Region"],
        columns: ["Item"],
        values: [
          { field: "Sales", function: "SUM" },
          { field: "Sales", function: "AVERAGE" },
        ],
        filters: [{ field: "Year" }],
      },
      {
        source: "Data!A1:D5",
        at: "B20",
        rows: ["Item", "Region"],
        values: [{ field: "Sales", function: "COUNT" }],
        filters: [{ field: "Year", items: [2025] }],
      },
    ]);
  });
});

describe("withImportedPivots source sheet", () => {
  const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const packageOver = (sheet: string): Record<string, string> => ({
    "xl/workbook.xml": '<workbook><sheets><sheet name="Data" sheetId="1" r:id="rId1"/><sheet name="P" sheetId="2" r:id="rId2"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Type="${RELATIONSHIPS}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${RELATIONSHIPS}/worksheet" Target="worksheets/sheet2.xml"/></Relationships>`,
    "xl/worksheets/_rels/sheet2.xml.rels": `<Relationships><Relationship Id="rId1" Type="${RELATIONSHIPS}/pivotTable" Target="../pivotTables/pivotTable1.xml"/></Relationships>`,
    "xl/pivotTables/_rels/pivotTable1.xml.rels": `<Relationships><Relationship Id="rId1" Type="${RELATIONSHIPS}/pivotCacheDefinition" Target="../pivotCache/pivotCacheDefinition1.xml"/></Relationships>`,
    "xl/pivotTables/pivotTable1.xml": `<pivotTableDefinition name="P1" cacheId="1"><location ref="B6:D9" firstHeaderRow="1"/>${FIELDS(YEARS(""))}${ROWS}${DATA}</pivotTableDefinition>`,
    "xl/pivotCache/pivotCacheDefinition1.xml": [
      `<pivotCacheDefinition><cacheSource type="worksheet"><worksheetSource ref="A1:D5" sheet="${sheet}"/></cacheSource><cacheFields count="4">`,
      '<cacheField name="Region"><sharedItems count="2"><s v="E"/><s v="W"/></sharedItems></cacheField>',
      '<cacheField name="Year"><sharedItems count="2"><n v="2024"/><n v="2025"/></sharedItems></cacheField>',
      '<cacheField name="Sales"><sharedItems/></cacheField><cacheField name="Ok"><sharedItems/></cacheField>',
      "</cacheFields></pivotCacheDefinition>",
    ].join(""),
  });
  const opened = (sheet: string) => {
    const parts = packageOver(sheet);
    return withImportedPivots(
      [
        { name: "Data", data: [] },
        { name: "P", data: [] },
      ],
      (part) => parts[part] ?? "",
    );
  };

  it("reads a source sheet named in another case as the sheet Excel reads, spelled as the workbook names it", () => {
    ["Data", "data", "DATA"].forEach((written) => {
      const { sheets, report } = opened(written);
      assert.deepEqual(report.notKept, [], written);
      const pivots: unknown = sheets[1]?.pivots;
      const first: unknown = Array.isArray(pivots) ? pivots[0] : undefined;
      assert.equal(isRecord(first) ? first["source"] : undefined, "Data!A1:D5", written);
    });
  });

  it("names a pivot whose source sheet is not opened", () => {
    const { sheets, report } = opened("Other");
    assert.equal(sheets[1]?.pivots, undefined);
    assert.deepEqual(
      report.notKept.map(({ reason }) => reason),
      ["its source is no range or table on an opened sheet"],
    );
  });
});

const relationship = (n: number): string =>
  `<Relationship Id="rId${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/pivotTable" Target="../pivotTables/pivotTable${n}.xml"/>`;

describe("withImportedPivots past the limit", () => {
  it("reads no pivot part past a sheet's limit, and names each by its part", () => {
    const count = MAX_XLSX_PIVOTS + 2;
    const parts: Record<string, string> = {
      "xl/workbook.xml": '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels":
        '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      "xl/worksheets/_rels/sheet1.xml.rels": `<Relationships>${Array.from({ length: count }, (_, n) => relationship(n + 1)).join("")}</Relationships>`,
    };
    const read: string[] = [];
    const { report } = withImportedPivots([{ name: "S", data: [] }], (part) => {
      read.push(part);
      return parts[part] ?? "";
    });
    assert.equal(read.filter((part) => /^xl\/pivotTables\/pivotTable\d+\.xml$/.test(part)).length, MAX_XLSX_PIVOTS);
    assert.equal(report.notKept.length, count);
    assert.deepEqual(report.notKept.slice(MAX_XLSX_PIVOTS), [
      { sheet: "S", pivot: `xl/pivotTables/pivotTable${MAX_XLSX_PIVOTS + 1}.xml`, reason: `a sheet keeps at most ${MAX_XLSX_PIVOTS} pivot tables` },
      { sheet: "S", pivot: `xl/pivotTables/pivotTable${count}.xml`, reason: `a sheet keeps at most ${MAX_XLSX_PIVOTS} pivot tables` },
    ]);
  });
});
