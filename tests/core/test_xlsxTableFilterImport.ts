// Opening an .xlsx reads an Excel table's own filter as its sheet's active filter view when it is the sheet's one
// filter (#1327): which filter a sheet opens with, and the sheets it opens as, over hand-built packages.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "../../src/engine/functions/index.js";
import { withImportedAutoFilters } from "../../src/core/xlsxAutoFilterImport.js";
import type { AutoFilterMarkup } from "../../src/core/xlsxAutoFilterMarkup.js";
import { sheetFilterChoice } from "../../src/core/xlsxSheetFilterChoice.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { pick, seededRandom } from "../engine/seededRandom.ts";
import { openingFiltered, openingHidden } from "./openingRows.js";

const READ: AutoFilterMarkup = { columns: [{ col: 0, values: ["a"] }], lastRow: 3, problem: null };
const CUSTOM: AutoFilterMarkup = { columns: null, problem: "criteria" };

describe("sheetFilterChoice", () => {
  it("opens with the sheet's own AutoFilter, setting every table filter aside", () => {
    assert.deepEqual(sheetFilterChoice(READ, []), { opening: { table: null, markup: READ }, setAside: [] });
    assert.deepEqual(sheetFilterChoice(CUSTOM, [{ table: "T", markup: READ }]), { opening: { table: null, markup: CUSTOM }, setAside: ["T"] });
  });

  it("opens with the one filtered table of a sheet without its own, whatever its kind", () => {
    assert.deepEqual(sheetFilterChoice(null, [{ table: "T", markup: CUSTOM }]), { opening: { table: "T", markup: CUSTOM }, setAside: [] });
  });

  it("opens with no filter when there is none, or when two tables filter", () => {
    assert.deepEqual(sheetFilterChoice(null, []), { opening: null, setAside: [] });
    const two = [
      { table: "T", markup: READ },
      { table: "U", markup: READ },
    ];
    assert.deepEqual(sheetFilterChoice(null, two), { opening: null, setAside: ["T", "U"] });
  });
});

const TABLE_TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/table";
const values = (colId: number, kept: readonly string[]): string =>
  `<filterColumn colId="${colId}"><filters>${kept.map((value) => `<filter val="${value}"/>`).join("")}</filters></filterColumn>`;
const tablePart = (name: string, ref: string, filterRef: string, columns: string): string =>
  `<table displayName="${name}" ref="${ref}"><autoFilter ref="${filterRef}">${columns}</autoFilter></table>`;

/** A package of one sheet "S", its own `<autoFilter>` markup `sheetFilter`, and `tables` as its table parts. */
function packageOf(tables: readonly string[], sheetFilter = ""): (part: string) => string {
  const relationships = tables.map((_, index) => `<Relationship Id="rId${index + 1}" Type="${TABLE_TYPE}" Target="../tables/table${index + 1}.xml"/>`);
  const parts: Record<string, string> = {
    "xl/workbook.xml": '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData/>${sheetFilter}</worksheet>`,
    "xl/worksheets/_rels/sheet1.xml.rels": `<Relationships>${relationships.join("")}</Relationships>`,
    ...Object.fromEntries(tables.map((table, index) => [`xl/tables/table${index + 1}.xml`, table])),
  };
  return (part) => parts[part] ?? "";
}

const hide = (rows: readonly number[]): { row: string; hidden: boolean }[] => rows.map((row) => ({ row: String(row), hidden: true }));
const SHEET: SpreadsheetSheet = {
  name: "S",
  data: [
    [{ v: "Region" }, { v: "Kind" }],
    [{ v: "a" }, { v: "x" }],
    [{ v: "b" }, { v: "y" }],
    [{ v: "c" }, { v: "x" }],
  ],
  rows: hide([3, 4]),
};
const SALES = tablePart("Sales", "A1:B4", "A1:B4", values(0, ["a"]));

describe("an Excel table's own filter, opened", () => {
  it("opens as the sheet's active view named after the table, its rows no longer hidden by hand", () => {
    const { sheets, report } = withImportedAutoFilters([SHEET], packageOf([SALES]));
    assert.deepEqual(sheets[0]?.filterViews, [{ name: "Sales", filters: [{ column: "A", values: ["a"] }] }]);
    assert.equal(sheets[0]?.activeFilterView, "Sales");
    assert.equal(sheets[0]?.rows, undefined);
    assert.deepEqual(report, { read: [], notRead: [], tablesRead: [{ table: "Sales", sheet: "S" }], tablesNotRead: [] });
  });

  it("is set aside beside the sheet's own AutoFilter, which opens instead", () => {
    const own = `<autoFilter ref="A1:B4">${values(1, ["x"])}</autoFilter>`;
    const { sheets, report } = withImportedAutoFilters([{ ...SHEET, rows: hide([3]) }], packageOf([SALES], own));
    assert.equal(sheets[0]?.activeFilterView, "AutoFilter");
    assert.deepEqual(report, { read: ["S"], notRead: [], tablesRead: [], tablesNotRead: [{ table: "Sales", problem: "another" }] });
  });

  it("is set aside when another table on the sheet filters too, the rows kept hidden by hand", () => {
    const other = tablePart("Kinds", "B1:B4", "B1:B4", values(0, ["x"]));
    const { sheets, report } = withImportedAutoFilters([SHEET], packageOf([SALES, other]));
    assert.equal(sheets[0], SHEET);
    assert.deepEqual(report.tablesNotRead, [
      { table: "Sales", problem: "another" },
      { table: "Kinds", problem: "another" },
    ]);
  });

  it("is not read when it is not a value list, or when its view would hide a row below the table's filter", () => {
    const custom = tablePart(
      "Sales",
      "A1:B4",
      "A1:B4",
      '<filterColumn colId="0"><customFilters><customFilter operator="greaterThan" val="20"/></customFilters></filterColumn>',
    );
    const short = tablePart("Sales", "A1:B3", "A1:B3", values(0, ["a"]));
    const results = [custom, short].map((table) => withImportedAutoFilters([SHEET], packageOf([table])));
    results.forEach(({ sheets }) => assert.equal(sheets[0], SHEET));
    assert.deepEqual(
      results.map(({ report }) => report.tablesNotRead),
      [[{ table: "Sales", problem: "criteria" }], [{ table: "Sales", problem: "range" }]],
    );
  });

  it("is not read for a sheet that cannot open with a view, as a sheet's own", () => {
    const merged: SpreadsheetSheet = { ...SHEET, merges: ["A2:A3"] };
    const { sheets, report } = withImportedAutoFilters([merged], packageOf([SALES]));
    assert.equal(sheets[0], merged);
    assert.deepEqual(report.tablesNotRead, [{ table: "Sales", problem: "view" }]);
  });
});

describe("a table filter opened over generated sheets", () => {
  const SEED = 1327;
  const CASES = 60;
  const WORDS = ["a", "b", "c", ""];

  it(`opens showing the rows the file shows, a view hiding only rows within the table (seed ${SEED})`, () => {
    const random = seededRandom(SEED);
    const outcomes = Array.from({ length: CASES }, (_, index) => index).map((index) => {
      const body = Array.from({ length: 1 + Math.floor(random() * 8) }, () => [{ v: pick(random, WORDS) }, { v: pick(random, WORDS) }]);
      const tableRows = 1 + Math.floor(random() * body.length);
      const hidden = body.map((_, row) => row + 1).filter(() => random() < 0.3);
      const sheet: SpreadsheetSheet = {
        name: "S",
        data: [[{ v: "H" }, { v: "K" }], ...body],
        ...(hidden.length === 0 ? {} : { rows: hide(hidden.map((row) => row + 1)) }),
      };
      const ref = `A1:B${tableRows + 1}`;
      const table = tablePart(
        "T",
        ref,
        ref,
        values(
          Math.floor(random() * 2),
          WORDS.filter(() => random() < 0.5),
        ),
      );
      const { sheets, report } = withImportedAutoFilters([sheet], packageOf([table]));
      const label = `case ${index}: ${JSON.stringify({ sheet, ref })}`;
      assert.deepEqual(openingHidden(sheets, 0), hidden, label);
      assert.ok(
        [...openingFiltered(sheets, 0)].every((row) => row <= tableRows),
        label,
      );
      assert.equal(report.tablesRead.length + report.tablesNotRead.length, 1, label);
      return report.tablesRead.length === 1 ? "read" : (report.tablesNotRead[0]?.problem ?? "");
    });
    assert.ok(outcomes.includes("read") && outcomes.includes("range"), outcomes.join(" "));
  });
});
