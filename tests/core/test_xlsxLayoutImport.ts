// Ground truth: files Excel, openpyxl, Google Sheets and LibreOffice saved (fixtures/xlsx-layout, see its NOTICE),
// opened with their sheet layout; the frozen panes are those IronCalc's own tests expect of the same files.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "agentcalc/internal/functions/index";
import { openedWorkbook, type OpenedWorkbook } from "../../src/core/xlsxImport.js";
import { splitPanesNote, withImportedLayout } from "../../src/core/xlsxLayoutImport.js";
import { xlsxImportNote } from "../../src/core/xlsxImportNote.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { bytesFiles } from "./xlsxBooks.js";

const FIXTURES = new URL("./fixtures/xlsx-layout/", import.meta.url);
const LAST_ROW = 1_048_576;

async function opened(file: string): Promise<OpenedWorkbook> {
  const bytes = new Uint8Array(readFileSync(new URL(file, FIXTURES)));
  return openedWorkbook({ file: `artifacts/${file}` }, bytesFiles({ [file]: bytes }));
}

const layoutOf = ({ columns, rows, freeze }: SpreadsheetSheet): Record<string, unknown> => ({
  ...(columns === undefined ? {} : { columns }),
  ...(rows === undefined ? {} : { rows }),
  ...(freeze === undefined ? {} : { freeze }),
});

async function layouts(file: string): Promise<Record<string, Record<string, unknown>>> {
  return Object.fromEntries((await opened(file)).sheets.map((sheet) => [sheet.name, layoutOf(sheet)]));
}

describe("opening files with a sheet layout", () => {
  it("reads Excel's frozen panes, and leaves a split pane out, saying so", async () => {
    assert.deepEqual(await layouts("freeze.xlsx"), { Sheet1: { freeze: { rows: 2, columns: 3 } } });
    const split = await opened("split.xlsx");
    assert.deepEqual(layoutOf(split.sheets[0] ?? { name: "", data: [] }), {});
    assert.match(split.note, /Split panes are not kept, only frozen ones: "Sheet1"\./);
  });

  it("reads openpyxl's frozenSplit panes as frozen, and Google Sheets' decimal splits and default row", async () => {
    assert.deepEqual(await layouts("FROZEN_SPLIT_issue_1839.xlsx"), {
      rows: { freeze: { rows: 2, columns: 0 } },
      columns: { freeze: { rows: 0, columns: 1 } },
      both: { freeze: { rows: 2, columns: 3 } },
      "plain frozen": { freeze: { rows: 1, columns: 1 } },
      split: {},
    });
    assert.deepEqual(await layouts("freeze_google_sheets.xlsx"), {
      Tabellenblatt1: { rows: [{ row: `1:${LAST_ROW}`, height: 21 }], freeze: { rows: 2, columns: 1 } },
    });
  });

  it("reads widths and heights Excel set by hand, and not those it stores for a styled column", async () => {
    const sheets = await layouts("example.xlsx");
    // <col min="5" width="38.33203125" customWidth="1"/>, <col min="6" width="9.1640625" style="1"/>, <col min="8" width="4" customWidth="1"/>;
    // rows 7 to 9 at 13, 20 and 29.5 points.
    assert.deepEqual(sheets["Sheet1"], {
      columns: [
        { column: "E", width: 268 },
        { column: "H", width: 28 },
      ],
      rows: [
        { row: "7", height: 17 },
        { row: "8", height: 27 },
        { row: "9", height: 39 },
      ],
    });
    assert.deepEqual([sheets["Frozen"], sheets["Split"]], [{ freeze: { rows: 3, columns: 2 } }, {}]);
  });

  it("reads LibreOffice's row heights, and its re-save of a download as Excel reads it", async () => {
    assert.deepEqual((await layouts("libreoffice_888_example.xlsx"))["Sheet1"], { rows: [{ row: "1:17", height: 21 }] });
    // The download had A 140, B:C 70, D hidden, F 200 pixels; LibreOffice rewrote the widths in its own font's characters and
    // set its default row (12.8 points) by hand. Heights, hidden spans and the frozen pane are as downloaded.
    assert.deepEqual(await layouts("download_resaved_by_libreoffice.xlsx"), {
      Layout: {
        columns: [
          { column: "A", width: 125 },
          { column: "B:C", width: 62 },
          { column: "D", width: 65, hidden: true },
          { column: "F", width: 178 },
        ],
        rows: [
          { row: "1", height: 32 },
          { row: "3", hidden: true },
          { row: "5:7", height: 17 },
          { row: "8", height: 45 },
          { row: `9:${LAST_ROW}`, height: 17 },
        ],
        freeze: { rows: 1, columns: 1 },
      },
      Tail: { rows: [{ row: `4:${LAST_ROW}`, height: 20, hidden: true }] },
    });
  });

  it("says the layout was kept", async () => {
    assert.match(
      (await opened("freeze.xlsx")).note,
      /cell styles \(fonts, bold, italic, underline, colours, fills, borders, alignment, indent, rotation\), rich text and each sheet's layout \(column widths, row heights, hidden rows and columns, frozen panes\) are kept\./,
    );
  });
});

describe("withImportedLayout", () => {
  const workbook = '<workbook><sheets><sheet name="A" r:id="rId1"/><sheet name="B" r:id="rId2"/></sheets></workbook>';
  const rels =
    '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/missing.xml"/></Relationships>';
  const sheetXml = '<worksheet><sheetViews><sheetView><pane xSplit="5" state="split"/></sheetView></sheetViews><sheetData/></worksheet>';
  const parts: Record<string, string> = { "xl/workbook.xml": workbook, "xl/_rels/workbook.xml.rels": rels, "xl/worksheets/sheet1.xml": sheetXml };
  const partText = (part: string): string => parts[part] ?? "";

  it("replaces what SheetJS read with the markup's layout, and keeps it for a sheet without a part", () => {
    const sheets: SpreadsheetSheet[] = [
      { name: "A", data: [[1]], rows: [{ row: 2, hidden: true }], freeze: { rows: 1 } },
      { name: "B", data: [[2]], columns: [{ column: "C", hidden: true }] },
      { name: "C", data: [[3]], rows: [{ row: 4, hidden: true }] },
    ];
    const { sheets: read, splitPanes } = withImportedLayout(sheets, partText);
    assert.deepEqual(read, [{ name: "A", data: [[1]] }, sheets[1], sheets[2]]);
    assert.deepEqual(splitPanes, ["A"]);
  });

  it("changes nothing for a package without parts, as an .xls or .ods opens", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "A", data: [[1]], columns: [{ column: "A", hidden: true }] }];
    assert.deepEqual(
      withImportedLayout(sheets, () => ""),
      { sheets, splitPanes: [] },
    );
  });
});

describe("the reply's sentences about the layout", () => {
  it("names the sheets whose split panes were left out", () => {
    assert.equal(splitPanesNote([]), "");
    assert.equal(splitPanesNote(["A", 'B"']), ' Split panes are not kept, only frozen ones: "A", "B\\"".');
  });

  it("says the layout is kept only for a file it was read from", () => {
    const report = { sheets: [], leftOut: [], keptAsValues: { external: 0, table: 0, name: 0 }, definedNames: [], namesRead: [], date1904: false };
    assert.match(
      xlsxImportNote("f.xlsx", report, [], undefined, true),
      /Values, formulas, number formats, cell styles \(fonts, bold, italic, underline, colours, fills, borders, alignment, indent, rotation\), rich text and each sheet's layout/,
    );
    assert.match(xlsxImportNote("f.ods", report, []), /Cell styles \(fonts, fills, borders\) and column widths are not kept/);
  });
});
