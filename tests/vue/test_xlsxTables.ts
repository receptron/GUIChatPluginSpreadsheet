// Tables in the Excel download (#1168): which tables become table parts, the parts' XML, the package entries that
// link them, and formulas keeping their structured references.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { tableSetOf, type Table } from "../../src/engine/tables.js";
import type { TableSpec } from "../../src/engine/types.js";
import { isWritableTable, tablePartXml, totalsCells, withTableHeaders } from "../../src/vue/xlsxTables.js";
import { tablePartsPatch, withTablePartsXml } from "../../src/vue/xlsxTableParts.js";
import { excelStoredFormulaWithTables, keptTableFormulas } from "../../src/vue/xlsxTableFormulas.js";

const HEADERS = ["Region", "Amount", "Unit Price"];

function tableOf(spec: TableSpec, headers: unknown[] = HEADERS): Table {
  const table = tableSetOf([{ name: "Data", tables: [spec], data: [headers.map((v) => ({ v }))] }]).tables.get(spec.name.toUpperCase());
  assert.ok(table);
  return table;
}

const sales = tableOf({ name: "Sales", range: "A1:C4", totalsRow: true });
const tables = new Map([["SALES", sales]]);
const written = new Set(["SALES"]);
const at = (row: number, col: number, sheet = "Data") => ({ sheet, row, col });

describe("which tables become table parts", () => {
  it("writes a table that meets no merged block, spill or data table", () => {
    assert.equal(isWritableTable(sales, []), true);
    assert.equal(isWritableTable(sales, [{ top: 5, left: 0, bottom: 6, right: 4 }]), true);
    assert.equal(isWritableTable(sales, [{ top: 3, left: 2, bottom: 5, right: 3 }]), false);
    assert.equal(isWritableTable(sales, [{ top: 0, left: 3, bottom: 9, right: 3 }]), true);
  });

  it("leaves out a table whose column names Excel cannot hold", () => {
    assert.equal(isWritableTable(tableOf({ name: "T", range: "A1:A2" }, ["line\nbreak"]), []), false);
    assert.equal(isWritableTable(tableOf({ name: "T", range: "A1:A2" }, ["x".repeat(256)]), []), false);
    assert.equal(isWritableTable(tableOf({ name: "T", range: "A1:A2" }, ["x".repeat(255)]), []), true);
    assert.equal(isWritableTable(tableOf({ name: "T", range: "A1:A2" }, ["a_x0041_"]), []), false);
    assert.equal(isWritableTable(tableOf({ name: "_x0041_", range: "A1:A2" }, ["a"]), []), false);
  });
});

describe("a table part", () => {
  it("writes its header cells as the column names, growing the range to the table", () => {
    const blankHeader = tableOf({ name: "T", range: "A1:C5" }, [2024, "", "=1+1"]);
    const sheet = withTableHeaders({ A1: { t: "n", v: 2024 }, C1: { t: "n", v: 2, f: "1+1" }, "!ref": "A1:C2" }, [blankHeader]);
    assert.deepEqual(
      [sheet["A1"], sheet["B1"], sheet["C1"]],
      [
        { t: "s", v: "2024" },
        { t: "s", v: "Column2" },
        { t: "s", v: "Column3" },
      ],
    );
    assert.equal(sheet["!ref"], "A1:C5");
  });

  it("reads each totals cell as a formula, a label, or nothing", () => {
    const sheet: XLSX.WorkSheet = { A4: { t: "s", v: "Total" }, B4: { t: "n", v: 9, f: "SUBTOTAL(109,Sales[Amount])" }, C4: { t: "n", v: 3 } };
    assert.deepEqual(totalsCells(sheet, sales), [{ label: "Total" }, { formula: "SUBTOTAL(109,Sales[Amount])" }, null]);
    assert.deepEqual(totalsCells(sheet, tableOf({ name: "Sales", range: "A1:C4" })), [null, null, null]);
  });

  it("writes Excel's table part: name, range, filter over header and data, columns, totals and style", () => {
    const xml = tablePartXml(sales, 3, [{ label: "Total <all>" }, { formula: 'SUBTOTAL(109,Sales[Amount])&"x"' }, null]);
    assert.match(xml, /<table xmlns="[^"]+" id="3" name="Sales" displayName="Sales" ref="A1:C4" totalsRowCount="1">/);
    assert.match(xml, /<autoFilter ref="A1:C3"\/>/);
    assert.match(xml, /<tableColumn id="1" name="Region" totalsRowLabel="Total &lt;all&gt;"\/>/);
    assert.match(
      xml,
      /<tableColumn id="2" name="Amount" totalsRowFunction="custom"><totalsRowFormula>SUBTOTAL\(109,Sales\[Amount\]\)&amp;&quot;x&quot;<\/totalsRowFormula><\/tableColumn>/,
    );
    assert.match(xml, /<tableColumn id="3" name="Unit Price"\/><\/tableColumns><tableStyleInfo name="TableStyleMedium2"/);
    assert.match(tablePartXml(tableOf({ name: "Plain", range: "A1:C2" }), 1, []), /ref="A1:C2" totalsRowShown="0"><autoFilter ref="A1:C2"\/>/);
  });
});

describe("the package entries for table parts", () => {
  const sheetXml = '<?xml version="1.0"?><worksheet xmlns="main" xmlns:r="rel"><sheetData/><legacyDrawing r:id="rId1"/></worksheet>';
  const types = '<?xml version="1.0"?><Types xmlns="ct"><Default Extension="xml" ContentType="application/xml"/></Types>';
  const relationships =
    '<Relationships xmlns="pr"><Relationship Id="rId1" Type="vml" Target="../drawings/vmlDrawing1.vml"/><Relationship Id="rId2" Type="c" Target="x"/></Relationships>';

  it("links each part from its sheet past the relationships it has, and adds its content type", () => {
    const parts = [
      {
        sheetIndex: 1,
        parts: [
          { id: 1, xml: "<table/>" },
          { id: 2, xml: "<table2/>" },
        ],
      },
    ];
    const files: Record<string, string> = {
      "[Content_Types].xml": types,
      "xl/worksheets/sheet2.xml": sheetXml,
      "xl/worksheets/_rels/sheet2.xml.rels": relationships,
    };
    const patch = tablePartsPatch((path) => files[path] ?? null, parts);
    assert.deepEqual([...patch.keys()].toSorted(), [
      "[Content_Types].xml",
      "xl/tables/table1.xml",
      "xl/tables/table2.xml",
      "xl/worksheets/_rels/sheet2.xml.rels",
      "xl/worksheets/sheet2.xml",
    ]);
    assert.match(
      patch.get("xl/worksheets/sheet2.xml") ?? "",
      /<legacyDrawing r:id="rId1"\/><tableParts count="2"><tablePart r:id="rId3"\/><tablePart r:id="rId4"\/><\/tableParts><\/worksheet>$/,
    );
    assert.match(
      patch.get("xl/worksheets/_rels/sheet2.xml.rels") ?? "",
      /<Relationship Id="rId4" Type="[^"]+\/table" Target="..\/tables\/table2.xml"\/><\/Relationships>$/,
    );
    assert.match(
      patch.get("[Content_Types].xml") ?? "",
      /<Override PartName="\/xl\/tables\/table2.xml" ContentType="application\/vnd.openxmlformats-officedocument.spreadsheetml.table\+xml"\/><\/Types>$/,
    );
    assert.equal(patch.get("xl/tables/table2.xml"), "<table2/>");
  });

  it("starts a sheet's relationships when it has none, and writes nothing without tables", () => {
    const files: Record<string, string> = { "[Content_Types].xml": types, "xl/worksheets/sheet1.xml": sheetXml };
    const patch = tablePartsPatch((path) => files[path] ?? null, [{ sheetIndex: 0, parts: [{ id: 1, xml: "<table/>" }] }]);
    assert.match(
      patch.get("xl/worksheets/_rels/sheet1.xml.rels") ?? "",
      /^<\?xml[^>]+>\n<Relationships xmlns="[^"]+"><Relationship Id="rId1" [^>]+\/><\/Relationships>$/,
    );
    assert.equal(tablePartsPatch(() => null, [{ sheetIndex: 0, parts: [] }]).size, 0);
    assert.throws(() => tablePartsPatch(() => null, [{ sheetIndex: 0, parts: [{ id: 1, xml: "" }] }]), /\[Content_Types\]\.xml/);
  });

  it("puts <tableParts> before <extLst>, declaring the relationship namespace when the sheet lacks it", () => {
    assert.equal(
      withTablePartsXml('<worksheet xmlns="m"><a/><extLst/></worksheet>', ["rId1"]),
      `<worksheet xmlns="m" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><a/><tableParts count="1"><tablePart r:id="rId1"/></tableParts><extLst/></worksheet>`,
    );
  });
});

const stored = (body: string, cell = at(9, 9)): string | null => excelStoredFormulaWithTables(body, tables, written, cell);

describe("a formula in a file carrying its tables", () => {
  it("keeps each structured reference in Excel's spelling, the rest as any formula is stored", () => {
    assert.equal(stored("SUM(Sales[Amount])"), "SUM(Sales[Amount])");
    assert.equal(stored("[@Amount]*[@[Unit Price]]", at(1, 2)), "Sales[[#This Row],[Amount]]*Sales[[#This Row],[Unit Price]]");
    assert.equal(stored("xlookup(1,Sales[Amount],Sales[Region])"), "_xlfn.XLOOKUP(1,Sales[Amount],Sales[Region])");
    assert.equal(stored('Sales[#Totals]&"Sales[Amount]"'), 'Sales[#Totals]&"Sales[Amount]"');
    assert.equal(stored("@Sales[Amount]"), "_xlfn.SINGLE(Sales[Amount])");
  });

  it("keeps a reference that answers an error as that error, and none when the formula keeps no reference", () => {
    assert.equal(stored("Sales[@Amount]+SUM(Sales[Amount])"), "#VALUE!+SUM(Sales[Amount])");
    assert.equal(stored("Sales[Price]"), null);
    assert.equal(stored("SUM(A1:A3)"), null);
    assert.equal(excelStoredFormulaWithTables("SUM(Sales[Amount])", tables, new Set(), at(9, 9)), null);
  });

  it("answers null where Excel would not read the formula, so the A1 form or the value is written", () => {
    assert.equal(stored("LET(x,Sales[Amount],SUM(x))"), null);
    assert.equal(stored("Sales[Amount]:C9"), null);
    assert.equal(stored(`SUM(Sales[Amount])+${"1+".repeat(4100)}1`), null);
  });

  it("builds its stand-in names from a stem the formula does not hold", () => {
    assert.equal(stored('SUM(Sales[Amount])&"_XLTABLEREF0_"'), 'SUM(Sales[Amount])&"_XLTABLEREF0_"');
    assert.equal(stored("_xltableref0_+SUM(Sales[Amount])"), null);
  });

  it("collects each kept formula of a sheet by row and column, bare formulas included", () => {
    const cells = [[{ v: "Region" }], [{ v: "=SUM(Sales[Amount])" }, "=Sales[@Amount]", 3], ["=A1"]];
    assert.deepEqual(
      [...keptTableFormulas(cells, "Data", { tables, written })],
      [
        ["1,0", "SUM(Sales[Amount])"],
        ["1,1", "Sales[[#This Row],[Amount]]"],
      ],
    );
    assert.equal(keptTableFormulas(cells, "Data", { tables, written: new Set() }).size, 0);
  });
});
