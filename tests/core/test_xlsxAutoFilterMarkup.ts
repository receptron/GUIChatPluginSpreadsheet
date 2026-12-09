// A worksheet's own AutoFilter (#1321) and an Excel table's (#1327) read from their markup: value lists read, every
// other kind of filter named.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sheetAutoFilterMarkup, tableAutoFilterMarkup } from "../../src/core/xlsxAutoFilterMarkup.js";

const sheet = (inner: string): string =>
  `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData>${inner}</worksheet>`;
const filterOf = (ref: string, columns: string): string => sheet(`<autoFilter ref="${ref}">${columns}</autoFilter>`);
const values = (colId: number, inner: string, attributes = ""): string =>
  `<filterColumn colId="${colId}"><filters${attributes}>${inner}</filters></filterColumn>`;

const custom = (inner: string, attributes = ""): string => `<filterColumn colId="1"><customFilters${attributes}>${inner}</customFilters></filterColumn>`;
const columnsOf = (column: string) => sheetAutoFilterMarkup(filterOf("A1:C5", column))?.columns;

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

  it("names every kind of filter that is neither a value list nor a custom filter it can read", () => {
    const kinds = [
      '<customFilters><customFilter operator="greaterThan" val="2"/><customFilter val="3"/><customFilter val="4"/></customFilters>',
      '<customFilters><customFilter operator="between" val="2"/></customFilters>',
      "<customFilters/>",
      '<customFilters><customFilter val="2"/><top10 val="1"/></customFilters>',
      '<customFilters><customFilter val="2"/></customFilters><filters><filter val="a"/></filters>',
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

  it("reads a value a filter codes as _xHHHH_ as the character it codes, in a value list and in a custom filter", () => {
    assert.deepEqual(columnsOf(values(1, '<filter val="a_x0001_b"/>')), [{ col: 1, values: ["a\u0001b"] }]);
    assert.deepEqual(columnsOf(custom('<customFilter val="a_x0001_b"/>')), [
      { col: 1, values: [], condition: { first: { operator: "=", value: "a\u0001b" }, second: null } },
    ]);
  });

  it("reads a custom filter's one or two tests, Excel's operator names, `equal` when none is given, and `and`", () => {
    assert.deepEqual(columnsOf(custom('<customFilter operator="greaterThan" val="20"/>')), [
      { col: 1, values: [], condition: { first: { operator: ">", value: "20" }, second: null } },
    ]);
    assert.deepEqual(columnsOf(custom('<customFilter val="a &amp; *"/><customFilter operator="notEqual"/>', ' and="1"')), [
      {
        col: 1,
        values: [],
        condition: { first: { operator: "=", value: "a & *" }, second: { join: "and", test: { operator: "<>", value: "" } } },
      },
    ]);
    const names = { lessThan: "<", lessThanOrEqual: "<=", greaterThanOrEqual: ">=", equal: "=" };
    Object.entries(names).forEach(([name, operator]) =>
      assert.deepEqual(
        columnsOf(custom(`<customFilter operator="${name}" val="1"/><customFilter val="2"/>`, ' and="0"'))?.[0]?.condition?.first.operator,
        operator,
        name,
      ),
    );
    assert.equal(columnsOf(custom('<customFilter val="1"/><customFilter val="2"/>', ' and="0"'))?.[0]?.condition?.second?.join, "or");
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

describe("tableAutoFilterMarkup", () => {
  it("reads a table's value list as a sheet's, named by the table's display name", () => {
    assert.deepEqual(tableAutoFilterMarkup(table("Sales", values(1, '<filter val="x"/>')), "xl/tables/table1.xml"), {
      table: "Sales",
      markup: { columns: [{ col: 1, values: ["x"] }], lastRow: 4, problem: null },
    });
  });

  it("names a filter of another kind, or a range below row 1, as not read", () => {
    assert.deepEqual(tableAutoFilterMarkup(table("Top", '<filterColumn colId="1"><top10 val="2"/></filterColumn>'), "p")?.markup, {
      columns: null,
      problem: "criteria",
    });
    const below = `<table displayName="Low" ref="B3:C9"><autoFilter ref="B3:C9">${values(0, '<filter val="x"/>')}</autoFilter></table>`;
    assert.deepEqual(tableAutoFilterMarkup(below, "p")?.markup, { columns: null, problem: "range" });
  });

  it("is null for a table filtering no column, one with no filter, and a part that is not a table", () => {
    assert.equal(tableAutoFilterMarkup(table("Plain", ""), "p"), null);
    assert.equal(tableAutoFilterMarkup(table("Buttons", '<filterColumn colId="0" hiddenButton="1"/>'), "p"), null);
    assert.equal(tableAutoFilterMarkup('<table displayName="None" ref="A1:B5"/>', "p"), null);
    assert.equal(tableAutoFilterMarkup("", "p"), null);
    assert.equal(tableAutoFilterMarkup(`<notTable><autoFilter ref="A1:B2">${values(0, "")}</autoFilter></notTable>`, "p"), null);
  });

  it("falls back to the table's name and then its part", () => {
    assert.equal(tableAutoFilterMarkup(`<table name="Named"><autoFilter ref="A1:B2">${values(0, "")}</autoFilter></table>`, "p")?.table, "Named");
    assert.equal(
      tableAutoFilterMarkup(`<table><autoFilter ref="A1:B2">${values(0, "")}</autoFilter></table>`, "xl/tables/table2.xml")?.table,
      "xl/tables/table2.xml",
    );
  });
});
