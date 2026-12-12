// An .ods file's named ranges and named expressions, read from its content.xml in Excel's syntax: the file's own
// defined_names.ods (fixtures/ods) recalculates through them in test_odsSaved.ts.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { odsNames } from "../../src/core/odsNames.js";

const content = (inside: string): string =>
  `<office:document-content><office:body><office:spreadsheet>${inside}</office:spreadsheet></office:body></office:document-content>`;

describe("odsNames", () => {
  it("reads the workbook's names, then each table's own with its sheet, markup decoded", () => {
    const xml = content(
      [
        `<table:table table:name="Data"><table:named-expressions><table:named-range table:name="Own" table:cell-range-address="$&apos;Data&apos;.$B$2"/></table:named-expressions></table:table>`,
        `<table:table table:name="O'Brien"><table:table-row/></table:table>`,
        `<table:named-expressions><table:named-range table:name="Span" table:base-cell-address="$Data.$A$1" table:cell-range-address="$Data.$A$1:.$B$3"/>`,
        `<table:named-expression table:name="Twice" table:expression="of:=[$Data.$A$1]*2"/></table:named-expressions>`,
      ].join(""),
    );
    assert.deepEqual(odsNames(xml, ["Data", "O'Brien"]), [
      { Name: "Span", Ref: "Data!$A$1:$B$3" },
      { Name: "Twice", Ref: "Data!$A$1*2" },
      { Name: "Own", Ref: "Data!$B$2", Sheet: 0 },
    ]);
  });

  it("reads names under any prefix the file binds the table namespace to, letters beyond ASCII included", () => {
    const xml = content(
      `<t:table t:name="Data"><t:named-range t:name="Own" t:cell-range-address="$Data.$B$2"/></t:table><t:named-expression t:name="Twice" t:expression="of:=[$Data.$A$1]*2"/><named-range name="Bare" cell-range-address="$Data.$C$3"/><表:named-expression 表:name="Rate" 表:expression="of:=1"/><t.x-y:named-range t.x-y:name="Dotted" t.x-y:cell-range-address="$Data.$D$4"/>`,
    );
    assert.deepEqual(odsNames(xml, ["Data"]), [
      { Name: "Twice", Ref: "Data!$A$1*2" },
      { Name: "Bare", Ref: "Data!$C$3" },
      { Name: "Rate", Ref: "1" },
      { Name: "Dotted", Ref: "Data!$D$4" },
      { Name: "Own", Ref: "Data!$B$2", Sheet: 0 },
    ]);
  });

  it("leaves a definition it cannot read without one, and a name of a table it does not know out", () => {
    const xml = content(
      `<table:table table:name="Gone"><table:named-range table:name="Lost" table:cell-range-address="$Gone.$A$1"/></table:table><table:named-range table:name="Ref" table:cell-range-address="#REF!"/><table:named-range table:name="Bare"/>`,
    );
    assert.deepEqual(odsNames(xml, ["Data"]), [{ Name: "Ref" }, { Name: "Bare" }]);
    assert.deepEqual(odsNames("", []), []);
    assert.deepEqual(odsNames("<table:named-range table:name=", []), []);
  });

  it("places a table's names on the first sheet of its name, as the sheets are listed", () => {
    const xml = content(`<table:table table:name="B"><table:named-range table:name="Own" table:cell-range-address="$B.$A$1"/></table:table>`);
    assert.deepEqual(odsNames(xml, ["A", "B", "B"]), [{ Name: "Own", Ref: "B!$A$1", Sheet: 1 }]);
    assert.deepEqual(odsNames(xml, ["b"]), []);
  });
});
