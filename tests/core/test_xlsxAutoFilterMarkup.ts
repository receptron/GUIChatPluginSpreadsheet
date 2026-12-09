// A worksheet's own AutoFilter read from its markup (#1321): value lists read, every other kind of filter named.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { filteredTables, sheetAutoFilterMarkup } from "../../src/core/xlsxAutoFilterMarkup.js";

const sheet = (inner: string): string =>
  `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData>${inner}</worksheet>`;
const filterOf = (ref: string, columns: string): string => sheet(`<autoFilter ref="${ref}">${columns}</autoFilter>`);
const values = (colId: number, inner: string, attributes = ""): string =>
  `<filterColumn colId="${colId}"><filters${attributes}>${inner}</filters></filterColumn>`;

describe("sheetAutoFilterMarkup", () => {
  it("reads value lists, a blank as the empty text, columns counted from the range's first column", () => {
    const markup = filterOf("B1:D9", values(0, '<filter val="West"/><filter val="a &amp; b"/>') + values(2, "", ' blank="1"'));
    assert.deepEqual(sheetAutoFilterMarkup(markup), {
      columns: [
        { col: 1, values: ["West", "a & b"] },
        { col: 3, values: [""] },
      ],
      lastRow: 8,
      problem: null,
    });
  });

  it("reads Excel's own prefixes, single quotes and a blank given as true", () => {
    const markup = `<x:worksheet xmlns:x="urn"><x:autoFilter ref='A1:A3'><x:filterColumn colId='0'><x:filters blank='true'><x:filter val='1'/></x:filters></x:filterColumn></x:autoFilter></x:worksheet>`;
    assert.deepEqual(sheetAutoFilterMarkup(markup), { columns: [{ col: 0, values: ["1", ""] }], lastRow: 2, problem: null });
  });

  it("names every kind of filter that is not a value list", () => {
    const kinds = [
      '<customFilters><customFilter operator="greaterThan" val="2"/></customFilters>',
      '<top10 val="3"/>',
      '<colorFilter dxfId="1"/>',
      '<iconFilter iconSet="3Arrows"/>',
      '<dynamicFilter type="today"/>',
      '<filters><dateGroupItem year="2024" dateTimeGrouping="year"/></filters>',
      '<extLst><ext uri="x"><filters/></ext></extLst>',
      '<filters><filter val="a"/></filters><top10 val="1"/>',
    ];
    kinds.forEach((kind) => {
      const markup = filterOf("A1:C5", values(1, '<filter val="x"/>') + `<filterColumn colId="0">${kind}</filterColumn>`);
      assert.deepEqual(sheetAutoFilterMarkup(markup), { columns: null, problem: "criteria" }, kind);
    });
  });

  it("names a column outside the range or with a colId that is not a count", () => {
    ["3", "-1", "x", ""].forEach((colId) => {
      const markup = filterOf("A1:C5", `<filterColumn colId="${colId}"><filters><filter val="x"/></filters></filterColumn>`);
      assert.deepEqual(sheetAutoFilterMarkup(markup), { columns: null, problem: "criteria" }, colId);
    });
  });

  it("names a range that does not start at row 1 or cannot be read", () => {
    ["A2:C5", "Sheet1!A1:C5", "nonsense", ""].forEach((ref) => {
      assert.deepEqual(sheetAutoFilterMarkup(filterOf(ref, values(0, '<filter val="x"/>'))), { columns: null, problem: "range" }, ref);
    });
  });

  it("reads an empty value list as a filter keeping nothing, beside a column that filters nothing", () => {
    const markup = filterOf("A1:B4", '<filterColumn colId="0" hiddenButton="1"/>' + values(1, ""));
    assert.deepEqual(sheetAutoFilterMarkup(markup), { columns: [{ col: 1, values: [] }], lastRow: 3, problem: null });
    assert.deepEqual(sheetAutoFilterMarkup(filterOf("A1:B4", '<filterColumn colId="1"><filters/></filterColumn>')), {
      columns: [{ col: 1, values: [] }],
      lastRow: 3,
      problem: null,
    });
  });

  it("reads a range of one cell", () => {
    assert.deepEqual(sheetAutoFilterMarkup(filterOf("C1", values(0, '<filter val="x"/>'))), {
      columns: [{ col: 2, values: ["x"] }],
      lastRow: 0,
      problem: null,
    });
  });

  it("has no filter without an AutoFilter, or with one filtering no column", () => {
    [
      sheet(""),
      sheet('<autoFilter ref="A1:C5"/>'),
      filterOf("A2:C5", ""),
      filterOf("A1:C5", '<filterColumn colId="1" hiddenButton="1"/>'),
      filterOf("A1:C5", '<sortState ref="A2:C5"><sortCondition ref="A2:A5"/></sortState>'),
      "",
      "<worksheet>",
      "not xml at all",
    ].forEach((markup) => assert.equal(sheetAutoFilterMarkup(markup), null, markup));
  });

  it("reads the sheet's own filter, not a custom view's, a comment's or a CDATA section's", () => {
    const view =
      '<customSheetViews><customSheetView guid="{1}"><autoFilter ref="A1:A5"><filterColumn colId="0"><top10 val="1"/></filterColumn></autoFilter></customSheetView></customSheetViews>';
    const hidden =
      '<!-- <autoFilter ref="A1:A5"/> --><![CDATA[<autoFilter ref="A1:A5"/>]]>' +
      `<extLst><ext uri="x"><autoFilter ref="A1:A5">${values(0, '<filter val="e"/>')}</autoFilter></ext></extLst>` +
      `<mc:AlternateContent><mc:Choice><autoFilter ref="A1:A5">${values(0, '<filter val="m"/>')}</autoFilter></mc:Choice></mc:AlternateContent>`;
    assert.equal(sheetAutoFilterMarkup(sheet(view + hidden)), null);
    const own = `<autoFilter ref="A1:A5">${values(0, '<filter val="k"/>')}</autoFilter>`;
    assert.deepEqual(sheetAutoFilterMarkup(sheet(hidden + own + view)), { columns: [{ col: 0, values: ["k"] }], lastRow: 4, problem: null });
  });

  it("reads a filter value holding a > and markup-like text", () => {
    const markup = filterOf("A1:A5", values(0, '<filter val="a&gt;b"/><filter val="&lt;c&gt;"/><filter val="d>e"/>'));
    assert.deepEqual(sheetAutoFilterMarkup(markup), { columns: [{ col: 0, values: ["a>b", "<c>", "d>e"] }], lastRow: 4, problem: null });
  });
});

const table = (displayName: string, filter: string): string =>
  `<table xmlns="urn" id="1" name="T_${displayName}" displayName="${displayName}" ref="A1:B5"><autoFilter ref="A1:B5">${filter}</autoFilter></table>`;

describe("filteredTables", () => {
  it("names the tables whose own filter holds a criterion, in part order", () => {
    const parts: Record<string, string> = {
      "xl/tables/table1.xml": table("Plain", ""),
      "xl/tables/table2.xml": table("Sales", values(0, '<filter val="x"/>')),
      "xl/tables/table3.xml": table("Buttons", '<filterColumn colId="0" hiddenButton="1"/>'),
      "xl/tables/table4.xml": table("Top", '<filterColumn colId="1"><top10 val="2"/></filterColumn>'),
      "xl/worksheets/sheet1.xml": table("NotATable", values(0, "")),
      "xl/tables/_rels/table1.xml.rels": table("Rels", values(0, "")),
    };
    assert.deepEqual(
      filteredTables(Object.keys(parts), (part) => parts[part] ?? ""),
      ["Sales", "Top"],
    );
  });

  it("falls back to the table's name and then its part, and skips a part that is not a table", () => {
    const parts: Record<string, string> = {
      "xl/tables/table1.xml": `<table name="Named"><autoFilter ref="A1:B2">${values(0, "")}</autoFilter></table>`,
      "xl/tables/table2.xml": `<table><autoFilter ref="A1:B2">${values(0, "")}</autoFilter></table>`,
      "xl/tables/table3.xml": "",
      "xl/tables/table4.xml": "<notTable/>",
    };
    assert.deepEqual(
      filteredTables(Object.keys(parts), (part) => parts[part] ?? ""),
      ["Named", "xl/tables/table2.xml"],
    );
  });
});
