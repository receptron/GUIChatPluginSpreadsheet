import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { markupLayout, type MarkupLayout } from "../../src/core/xlsxLayoutMarkup.js";
import { EXCEL_COLUMNS, EXCEL_ROWS, TALLEST_ROW_PX, WIDEST_COLUMN_PX } from "../../src/core/sheetLayout.js";

const LAST_ROW = EXCEL_ROWS - 1;
const sheet = (children: string, rows = ""): string =>
  `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${children}<sheetData>${rows}</sheetData></worksheet>`;
/** An extension before the sheet data holding a `<sheetData>` of its own with `inner`. */
const inExtension = (inner: string): string => `<extLst><ext uri="u"><y:sheetData xmlns:y="e">${inner}</y:sheetData></ext></extLst>`;
const columnsOf = (xml: string): unknown => markupLayout(xml).columns;
const rowsOf = (xml: string): unknown => markupLayout(xml).rows;
const paneOf = (xml: string): Pick<MarkupLayout, "freeze" | "splitPane"> => {
  const { freeze, splitPane } = markupLayout(xml);
  return { freeze, splitPane };
};

describe("markupLayout: columns", () => {
  it("reads a width set by hand as pixels, and hidden columns, over each <col>'s span", () => {
    const xml = sheet(
      '<cols><col min="1" max="1" width="9.140625" customWidth="1"/><col min="3" max="5" width="20.7109375" customWidth="true" hidden="1"/></cols>',
    );
    assert.deepEqual(columnsOf(xml), [
      { first: 0, last: 0, size: 64 },
      { first: 2, last: 4, size: 145, hidden: true },
    ]);
  });

  it("leaves out a width not set by hand, a column that sets nothing, and one that cannot be read", () => {
    const xml = sheet(
      '<cols><col min="1" max="1" width="12" style="3"/><col min="2" max="2" width="12" customWidth="0"/><col min="3" max="3" customWidth="1"/>' +
        '<col min="4" max="4" width="wide" customWidth="1"/><col min="5" max="5" width="-3" customWidth="1"/><col min="6" max="6" width="0x10" customWidth="1"/>' +
        '<col min="0" max="2" hidden="1"/><col min="9" max="7" hidden="1"/><col min="x" max="9" hidden="1"/><col max="9" hidden="1"/></cols>',
    );
    assert.deepEqual(columnsOf(xml), []);
  });

  it("hides a column of no width, caps a width past the widest, and stops a span at the sheet's last column", () => {
    const xml = sheet(
      '<cols><col min="1" max="1" width="0" customWidth="1"/><col min="2" max="2" width="300" customWidth="1"/><col min="16000" max="99999" hidden="1"/></cols>',
    );
    assert.deepEqual(columnsOf(xml), [
      { first: 0, last: 0, hidden: true },
      { first: 1, last: 1, size: WIDEST_COLUMN_PX },
      { first: 15_999, last: EXCEL_COLUMNS - 1, hidden: true },
    ]);
  });

  it("reads every <cols>, a later <col> winning, and joins neighbours that set the same", () => {
    const xml = sheet(
      '<cols><col min="1" max="4" hidden="1"/></cols><cols><col min="3" max="3" width="9.140625" customWidth="1"/><col min="5" max="5" hidden="1"/></cols>',
    );
    assert.deepEqual(columnsOf(xml), [
      { first: 0, last: 1, hidden: true },
      { first: 2, last: 2, hidden: true, size: 64 },
      { first: 3, last: 4, hidden: true },
    ]);
  });

  it("shows the columns a later <col> writes hidden off, keeping what else it sets", () => {
    const cols = (shown: string): string => sheet(`<cols><col min="1" max="5" hidden="1"/>${shown}</cols>`);
    assert.deepEqual(columnsOf(cols('<col min="3" max="3" hidden="0"/>')), [
      { first: 0, last: 1, hidden: true },
      { first: 3, last: 4, hidden: true },
    ]);
    assert.deepEqual(columnsOf(cols('<col min="2" max="3" width="9.140625" customWidth="1" hidden=" false "/>')), [
      { first: 0, last: 0, hidden: true },
      { first: 1, last: 2, size: 64 },
      { first: 3, last: 4, hidden: true },
    ]);
    assert.deepEqual(columnsOf(cols('<col min="2" max="2" width="0" customWidth="1" hidden="0"/><col min="4" max="4"/>')), [
      { first: 0, last: 4, hidden: true },
    ]);
    assert.deepEqual(columnsOf(sheet('<cols><col min="1" max="2" hidden="0"/></cols>')), []);
  });

  it("reads only the worksheet's own <cols>, under any prefix, and none inside comments or CDATA", () => {
    const hiddenA = '<col min="1" max="1" hidden="1"/>';
    const elsewhere = sheet(`<customSheetViews><customSheetView><cols>${hiddenA}</cols></customSheetView></customSheetViews><!-- <cols>${hiddenA}</cols> -->`);
    assert.deepEqual(columnsOf(elsewhere), []);
    assert.deepEqual(columnsOf(`<x:worksheet xmlns:x="m"><x:cols><x:col min="2" max="2" hidden="1"/></x:cols><x:sheetData/></x:worksheet>`), [
      { first: 1, last: 1, hidden: true },
    ]);
    assert.deepEqual(columnsOf(`<worksheet><cols>${hiddenA}</cols></worksheet>`), [{ first: 0, last: 0, hidden: true }]);
  });
});

describe("markupLayout: rows", () => {
  it("reads a height set by hand as pixels, and hidden rows", () => {
    const rows = '<row r="2" ht="30" customHeight="1"><c r="A2"/></row><row r="3" hidden="1"/><row r="4" ht="12.75" customHeight="true" hidden="true"/>';
    assert.deepEqual(rowsOf(sheet("", rows)), [
      { first: 1, last: 1, size: 40 },
      { first: 2, last: 2, hidden: true },
      { first: 3, last: 3, size: 17, hidden: true },
    ]);
  });

  it("leaves out a height Excel fitted to the content, and hides a row of no height", () => {
    assert.deepEqual(rowsOf(sheet("", '<row r="1" ht="30"/><row r="2" ht="0" customHeight="1"/><row r="3" ht="900" customHeight="1"/>')), [
      { first: 1, last: 1, hidden: true },
      { first: 2, last: 2, size: TALLEST_ROW_PX },
    ]);
  });

  it("reads the rows of the worksheet's own <sheetData>, not of one an element before it holds", () => {
    const own = '<row r="2" ht="30" customHeight="1"/>';
    assert.deepEqual(rowsOf(sheet(inExtension('<row r="5" hidden="1"/>'), own)), [{ first: 1, last: 1, size: 40 }]);
    assert.deepEqual(rowsOf(sheet(inExtension('<x:row r="5" hidden="1"/><x:c/>'), own)), [{ first: 1, last: 1, size: 40 }]);
    assert.deepEqual(rowsOf(sheet('<dimension ref="A1"/><sheetViews><sheetView/></sheetViews>', own)), [{ first: 1, last: 1, size: 40 }]);
  });

  it("numbers a row without r after the row before it, and skips a row off the sheet", () => {
    assert.deepEqual(rowsOf(sheet("", '<row r="4" hidden="1"/><row hidden="1"/><row r="1048577" hidden="1"/><row r="x" hidden="1"/><row r="7" hidden="1"/>')), [
      { first: 3, last: 4, hidden: true },
      { first: 6, last: 6, hidden: true },
    ]);
  });

  it("gives every row the file leaves out the default row's height and hidden flag", () => {
    const format = '<sheetFormatPr defaultRowHeight="22.5" customHeight="1" zeroHeight="1"/>';
    assert.deepEqual(rowsOf(sheet(format, '<row r="2"><c r="A2"/></row><row r="5" ht="15" hidden="1"/>')), [
      { first: 0, last: 0, size: 30, hidden: true },
      { first: 1, last: 1, size: 30 },
      { first: 2, last: 3, size: 30, hidden: true },
      { first: 4, last: 4, hidden: true },
      { first: 5, last: LAST_ROW, size: 30, hidden: true },
    ]);
  });

  it("reads a default row's height only when set by hand, and its zero height as hidden", () => {
    assert.deepEqual(rowsOf(sheet('<sheetFormatPr defaultRowHeight="12.8" customHeight="false" zeroHeight="false"/>', '<row r="1" ht="12.8"/>')), []);
    assert.deepEqual(rowsOf(sheet('<sheetFormatPr defaultRowHeight="15" zeroHeight="1"/>', '<row r="1"/>')), [{ first: 1, last: LAST_ROW, hidden: true }]);
    assert.deepEqual(rowsOf(sheet('<sheetFormatPr defaultRowHeight="15.75" customHeight="1"/>', '<row r="1"/><row r="2" ht="15.75" customHeight="1"/>')), [
      { first: 0, last: LAST_ROW, size: 21 },
    ]);
  });

  it("lets a later <row> for the same row win, and reads rows only inside the worksheet's sheet data", () => {
    assert.deepEqual(rowsOf(sheet("", '<row r="2" hidden="1"/><row r="2" ht="30" customHeight="1"/>')), [{ first: 1, last: 1, size: 40 }]);
    assert.deepEqual(
      rowsOf(sheet('<extLst><ext><sheetFormatPr defaultRowHeight="30" customHeight="1"/></ext></extLst>', '<!-- <row r="1" hidden="1"/> -->')),
      [],
    );
  });
});

const view = (pane: string, attributes = ""): string =>
  sheet(`<sheetViews><sheetView workbookViewId="0"${attributes}>${pane}<selection/></sheetView></sheetViews>`);

describe("markupLayout: frozen panes", () => {
  it("reads a frozen pane's rows and columns, as Excel, openpyxl and Google Sheets write it", () => {
    assert.deepEqual(paneOf(view('<pane xSplit="3" ySplit="2" topLeftCell="D3" activePane="bottomRight" state="frozen"/>')), {
      freeze: { rows: 2, columns: 3 },
      splitPane: false,
    });
    assert.deepEqual(paneOf(view('<pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozenSplit"/>')), {
      freeze: { rows: 2, columns: 0 },
      splitPane: false,
    });
    assert.deepEqual(paneOf(view('<pane xSplit="1.0" ySplit="2.0" state="frozen"/>')), { freeze: { rows: 2, columns: 1 }, splitPane: false });
  });

  it("freezes from the view's top-left cell, and as far as the sheet goes", () => {
    assert.deepEqual(paneOf(view('<pane xSplit="1" ySplit="2" state="frozen"/>', ' topLeftCell="C5"')).freeze, { rows: 6, columns: 3 });
    assert.deepEqual(paneOf(view('<pane xSplit="9" ySplit="9" state="frozen"/>', ' topLeftCell="XFD1048576"')).freeze, {
      rows: EXCEL_ROWS - 1,
      columns: EXCEL_COLUMNS - 1,
    });
  });

  it("names a split pane, which is not frozen, and reads no freeze from a split it cannot read", () => {
    assert.deepEqual(paneOf(view('<pane xSplit="19600" ySplit="8120" topLeftCell="U28"/>')), { freeze: { rows: 0, columns: 0 }, splitPane: true });
    assert.deepEqual(paneOf(view('<pane xSplit="3000" state="split"/>')), { freeze: { rows: 0, columns: 0 }, splitPane: true });
    assert.deepEqual(paneOf(view('<pane xSplit="1.5" ySplit="1" state="frozen"/>')), { freeze: { rows: 0, columns: 0 }, splitPane: false });
    assert.deepEqual(paneOf(view('<pane ySplit="-1" state="frozen"/>')), { freeze: { rows: 0, columns: 0 }, splitPane: false });
  });

  it("reads only the first sheet view's own pane", () => {
    const second = sheet('<sheetViews><sheetView workbookViewId="0"/><sheetView workbookViewId="1"><pane ySplit="1" state="frozen"/></sheetView></sheetViews>');
    const nested = view('<extLst><ext><pane ySplit="1" state="frozen"/></ext></extLst>');
    const custom = sheet('<customSheetViews><customSheetView><pane ySplit="1" state="frozen"/></customSheetView></customSheetViews>');
    [second, nested, custom, sheet("")].forEach((xml) => assert.deepEqual(paneOf(xml), { freeze: { rows: 0, columns: 0 }, splitPane: false }, xml));
  });
});
