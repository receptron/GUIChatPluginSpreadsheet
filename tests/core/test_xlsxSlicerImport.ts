// Opening an .xlsx reads an Excel table's slicers as slicers of the table's sheet (#1355): hand-built packages for each
// rule and each slicer not read, generated table places, and table_slicer.xlsx, saved by Excel (fixtures/xlsx-filters,
// from Formulon; see its NOTICE).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../../src/engine/functions/index.js";
import { indexToColumn } from "../../src/engine/parser.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { withImportedSlicers } from "../../src/core/xlsxSlicerImport.js";
import { droppedAfterSlicers, xlsxSlicerNote } from "../../src/core/xlsxSlicerNote.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { rewrittenPackage } from "../../src/vue/xlsxPackage.js";
import { bytesFiles } from "./xlsxBooks.js";
import { seededRandom } from "../engine/seededRandom.ts";

const TABLE_TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/table";
const SLICER_TYPE = "http://schemas.microsoft.com/office/2007/relationships/slicer";
const CACHE_TYPE = "http://schemas.microsoft.com/office/2007/relationships/slicerCache";

interface TableSpec {
  id: string;
  ref: string;
  columnIds: readonly string[];
  header?: boolean;
}
/** A slicer part's slicers: name, cache and caption (null for none). */
type SlicerSpec = readonly [name: string, cache: string, caption: string | null];
interface SheetSpec {
  name: string;
  tables?: readonly TableSpec[];
  slicers?: readonly SlicerSpec[];
}

const relationship = (id: number, type: string, target: string): string => `<Relationship Id="rId${id}" Type="${type}" Target="${target}"/>`;

const tableXml = ({ id, ref, columnIds, header = true }: TableSpec): string =>
  `<table id="${id}" name="T${id}" displayName="T${id}" ref="${ref}"${header ? "" : ' headerRowCount="0"'}><tableColumns>${columnIds
    .map((columnId) => `<tableColumn id="${columnId}" name="C${columnId}"/>`)
    .join("")}</tableColumns></table>`;

const slicerXml = (slicers: readonly SlicerSpec[]): string =>
  `<slicers xmlns="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main">${slicers
    .map(([name, cache, caption]) => `<slicer name="${name}" cache="${cache}"${caption === null ? "" : ` caption="${caption}"`} rowHeight="230716"/>`)
    .join("")}</slicers>`;

/** A table slicer cache, as Excel writes one. */
const tableCache = (name: string, tableId: string, column: string): string =>
  `<slicerCacheDefinition name="${name}" sourceName="${name}"><extLst><x:ext uri="{2F2917AC-EB37-4324-AD4E-5DD8C200BD13}" xmlns:x15="http://schemas.microsoft.com/office/spreadsheetml/2010/11/main"><x15:tableSlicerCache tableId="${tableId}" column="${column}"/></x:ext></extLst></slicerCacheDefinition>`;

/** A pivot table's slicer cache: tabular data, no table. */
const pivotCache = (name: string): string =>
  `<slicerCacheDefinition name="${name}" sourceName="${name}"><pivotTables><pivotTable tabId="1" name="P"/></pivotTables><data><tabular pivotCacheId="1"><items count="0"/></tabular></data></slicerCacheDefinition>`;

/** An OLAP slicer cache: an OLAP data source, no table. */
const olapCache = (name: string): string =>
  `<slicerCacheDefinition name="${name}" sourceName="[Date].[Year]"><data><olap pivotCacheId="2"><levels count="1"><level uniqueName="[Date].[Year].[Year]" sourceCaption="Year" count="0"/></levels></olap></data></slicerCacheDefinition>`;

/** The parts of one sheet at `index` (1-based): its worksheet, its relationships, its tables and slicer part. */
function sheetParts({ tables = [], slicers = [] }: SheetSpec, index: number): [string, string][] {
  const tableRels = tables.map((_, at) => relationship(at + 1, TABLE_TYPE, `../tables/table${index}_${at + 1}.xml`));
  const slicerRels = slicers.length === 0 ? [] : [relationship(tables.length + 1, SLICER_TYPE, `../slicers/slicer${index}.xml`)];
  const slicerPart: [string, string][] = slicers.length === 0 ? [] : [[`xl/slicers/slicer${index}.xml`, slicerXml(slicers)]];
  return [
    [`xl/worksheets/sheet${index}.xml`, "<worksheet><sheetData/></worksheet>"],
    [`xl/worksheets/_rels/sheet${index}.xml.rels`, `<Relationships>${[...tableRels, ...slicerRels].join("")}</Relationships>`],
    ...tables.map((table, at): [string, string] => [`xl/tables/table${index}_${at + 1}.xml`, tableXml(table)]),
    ...slicerPart,
  ];
}

/** A package of `sheets` and the slicer caches `caches`, as a part's text. */
function packageOf(sheets: readonly SheetSpec[], caches: readonly string[]): (part: string) => string {
  const sheetRels = sheets.map((_, index) => relationship(index + 1, "worksheet", `worksheets/sheet${index + 1}.xml`));
  const cacheRels = caches.map((_, index) => relationship(sheets.length + index + 1, CACHE_TYPE, `slicerCaches/slicerCache${index + 1}.xml`));
  const parts = new Map<string, string>([
    [
      "xl/workbook.xml",
      `<workbook><sheets>${sheets.map(({ name }, index) => `<sheet name="${name}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("")}</sheets></workbook>`,
    ],
    ["xl/_rels/workbook.xml.rels", `<Relationships>${[...sheetRels, ...cacheRels].join("")}</Relationships>`],
    ...sheets.flatMap((sheet, index) => sheetParts(sheet, index + 1)),
    ...caches.map((cache, index): [string, string] => [`xl/slicerCaches/slicerCache${index + 1}.xml`, cache]),
  ]);
  return (part) => parts.get(part) ?? "";
}

const sheetsNamed = (...names: string[]): SpreadsheetSheet[] => names.map((name) => ({ name, data: [[{ v: "h" }]] }));
const SALES: TableSpec = { id: "1", ref: "A1:B3", columnIds: ["1", "2"] };

describe("withImportedSlicers", () => {
  it("reads a table slicer as a slicer of its table's sheet, titled with its caption", () => {
    const partText = packageOf(
      [{ name: "S", tables: [SALES], slicers: [["Product 1", "Slicer_Product", "Product"]] }],
      [tableCache("Slicer_Product", "1", "1")],
    );
    const { sheets, report } = withImportedSlicers(sheetsNamed("S"), partText);
    assert.deepEqual(sheets[0]?.slicers, [{ column: "A", title: "Product" }]);
    assert.deepEqual(report, { read: [{ slicer: "Product", sheet: "S", column: "A", cache: "Slicer_Product" }], notRead: [] });
  });

  it("finds the column by its id, from the table's first column, and writes no title without a caption, naming it by its name", () => {
    const wide: TableSpec = { id: "4", ref: "C1:E9", columnIds: ["3", "7", "9"] };
    const partText = packageOf([{ name: "S", tables: [wide], slicers: [["Units", "Slicer_Units", null]] }], [tableCache("Slicer_Units", "4", "7")]);
    const { sheets, report } = withImportedSlicers(sheetsNamed("S"), partText);
    assert.deepEqual(sheets[0]?.slicers, [{ column: "D" }]);
    assert.deepEqual(report.read, [{ slicer: "Units", sheet: "S", column: "D", cache: "Slicer_Units" }]);
  });

  it("writes no title for a slicer with neither caption nor name", () => {
    const partText = packageOf([{ name: "S", tables: [SALES], slicers: [["", "c", null]] }], [tableCache("c", "1", "2")]);
    assert.deepEqual(withImportedSlicers(sheetsNamed("S"), partText).sheets[0]?.slicers, [{ column: "B" }]);
  });

  it("puts a slicer drawn on another sheet on its table's sheet, which it filters", () => {
    const partText = packageOf(
      [
        { name: "Data", tables: [SALES] },
        { name: "Board", slicers: [["Product", "c", "Product"]] },
      ],
      [tableCache("c", "1", "1")],
    );
    const { sheets, report } = withImportedSlicers(sheetsNamed("Data", "Board"), partText);
    assert.deepEqual(sheets[0]?.slicers, [{ column: "A", title: "Product" }]);
    assert.equal(sheets[1]?.slicers, undefined);
    assert.deepEqual(report.read, [{ slicer: "Product", sheet: "Data", column: "A", cache: "c" }]);
  });

  it("reads every slicer of every sheet, in order, each on its own column", () => {
    const partText = packageOf(
      [
        {
          name: "S",
          tables: [SALES],
          slicers: [
            ["P", "c1", "P"],
            ["A", "c2", "A"],
          ],
        },
      ],
      [tableCache("c1", "1", "1"), tableCache("c2", "1", "2")],
    );
    assert.deepEqual(withImportedSlicers(sheetsNamed("S"), partText).sheets[0]?.slicers, [
      { column: "A", title: "P" },
      { column: "B", title: "A" },
    ]);
  });

  it("does not read a slicer of a pivot table or an OLAP source", () => {
    const partText = packageOf([{ name: "S", tables: [SALES], slicers: [["Region", "p", "Region"]] }], [pivotCache("p")]);
    const { sheets, report } = withImportedSlicers(sheetsNamed("S"), partText);
    assert.equal(sheets[0]?.slicers, undefined);
    assert.deepEqual(report, { read: [], notRead: [{ slicer: "Region", problem: "source" }] });
    const olap = packageOf([{ name: "S", slicers: [["Year", "o", "Year"]] }], [olapCache("o")]);
    assert.deepEqual(withImportedSlicers(sheetsNamed("S"), olap).report.notRead, [{ slicer: "Year", problem: "source" }]);
  });

  it("does not read a slicer whose cache, table or column the file does not hold", () => {
    const partText = packageOf(
      [
        {
          name: "S",
          tables: [SALES],
          slicers: [
            ["NoCache", "gone", null],
            ["NoTable", "c1", null],
            ["NoColumn", "c2", null],
          ],
        },
      ],
      [tableCache("c1", "9", "1"), tableCache("c2", "1", "5"), "<slicerCacheDefinition/>", "not xml at all"],
    );
    const { sheets, report } = withImportedSlicers(sheetsNamed("S"), partText);
    assert.equal(sheets[0]?.slicers, undefined);
    assert.deepEqual(
      report.notRead,
      ["NoCache", "NoTable", "NoColumn"].map((slicer) => ({ slicer, problem: "missing" })),
    );
  });

  it("does not read a slicer of a table whose header is not on row 1", () => {
    const below: TableSpec = { id: "1", ref: "A3:B6", columnIds: ["1", "2"] };
    const headless: TableSpec = { id: "2", ref: "D1:E4", columnIds: ["1", "2"], header: false };
    const partText = packageOf(
      [
        {
          name: "S",
          tables: [below, headless],
          slicers: [
            ["Below", "c1", null],
            ["Headless", "c2", null],
          ],
        },
      ],
      [tableCache("c1", "1", "1"), tableCache("c2", "2", "1")],
    );
    const { sheets, report } = withImportedSlicers(sheetsNamed("S"), partText);
    assert.equal(sheets[0]?.slicers, undefined);
    assert.deepEqual(report.notRead, [
      { slicer: "Below", problem: "header" },
      { slicer: "Headless", problem: "header" },
    ]);
  });

  it("keeps the first slicer on a column, the sheet's own included", () => {
    const partText = packageOf(
      [
        {
          name: "S",
          tables: [SALES],
          slicers: [
            ["One", "c", null],
            ["Two", "c", null],
          ],
        },
      ],
      [tableCache("c", "1", "1")],
    );
    const twice = withImportedSlicers(sheetsNamed("S"), partText);
    assert.deepEqual(twice.sheets[0]?.slicers, [{ column: "A" }]);
    assert.deepEqual(twice.report.notRead, [{ slicer: "Two", problem: "taken" }]);
    const own: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: "h" }]], slicers: [{ column: "A", title: "Mine" }] }];
    assert.deepEqual(withImportedSlicers(own, partText).sheets[0]?.slicers, [{ column: "A", title: "Mine" }]);
  });

  it("leaves the sheets as they are for a package with no slicer, or none at all", () => {
    const sheets = sheetsNamed("S");
    const tablesOnly = withImportedSlicers(sheets, packageOf([{ name: "S", tables: [SALES] }], []));
    assert.deepEqual(tablesOnly, { sheets, report: { read: [], notRead: [] } });
    assert.deepEqual(
      withImportedSlicers(sheets, () => ""),
      { sheets, report: { read: [], notRead: [] } },
    );
    assert.deepEqual(
      withImportedSlicers([], () => ""),
      { sheets: [], report: { read: [], notRead: [] } },
    );
  });
});

describe("withImportedSlicers over generated table places", () => {
  const CASES = 300;
  const SEED = 1355;
  const MAX_FIRST = 5;
  const MAX_COLUMNS = 4;
  const ID_STEP = 3;
  const random = seededRandom(SEED);
  const below = (limit: number): number => Math.floor(random() * limit);

  it(`reads a slicer exactly when its table's header is on row 1, on the column of its id (seed ${SEED})`, () => {
    Array.from({ length: CASES }).forEach((_, round) => {
      const firstRow = below(2) === 0 ? 0 : below(MAX_FIRST);
      const firstCol = below(MAX_FIRST);
      const header = below(MAX_FIRST) > 0;
      const columnIds = Array.from({ length: 1 + below(MAX_COLUMNS) }, (__, at) => String(at * ID_STEP + below(ID_STEP) + 1));
      const index = below(columnIds.length);
      const ref = `${indexToColumn(firstCol)}${firstRow + 1}:${indexToColumn(firstCol + columnIds.length - 1)}${firstRow + MAX_FIRST + 1}`;
      const table: TableSpec = { id: "7", ref, columnIds, header };
      const partText = packageOf([{ name: "S", tables: [table], slicers: [["X", "c", "X"]] }], [tableCache("c", "7", columnIds[index] ?? "")]);
      const { sheets, report } = withImportedSlicers(sheetsNamed("S"), partText);
      const readable = header && firstRow === 0;
      const expected = readable ? [{ column: indexToColumn(firstCol + index), title: "X" }] : undefined;
      assert.deepEqual(sheets[0]?.slicers, expected, `case ${round}: ${ref} header=${header}`);
      assert.equal(report.read.length + report.notRead.length, 1);
    });
  });
});

describe("xlsxSlicerNote and droppedAfterSlicers", () => {
  const read = { slicer: "Product", sheet: "S", column: "A", cache: "Slicer_Product" };

  it("names the slicers read and those not read, with why", () => {
    assert.equal(xlsxSlicerNote({ read: [read], notRead: [] }), ' Excel table slicers open as slicers of their table\'s sheet: "Product" on "S" column A.');
    assert.equal(
      xlsxSlicerNote({ read: [], notRead: [{ slicer: "Region", problem: "source" }] }),
      ' Slicers not read: "Region" (it filters a pivot table or other source, not a table; a slicer here filters a sheet\'s column).',
    );
    assert.equal(xlsxSlicerNote({ read: [], notRead: [] }), "");
  });

  it("leaves slicers out of the features not kept once a slicer was found, and keeps them otherwise", () => {
    const dropped = ["charts", "slicers", "macros"];
    assert.deepEqual(droppedAfterSlicers(dropped, { read: [read], notRead: [] }), ["charts", "macros"]);
    assert.deepEqual(droppedAfterSlicers(dropped, { read: [], notRead: [{ slicer: "R", problem: "source" }] }), ["charts", "macros"]);
    assert.deepEqual(droppedAfterSlicers(dropped, { read: [], notRead: [] }), dropped);
    assert.deepEqual(droppedAfterSlicers([], { read: [read], notRead: [] }), []);
  });
});

describe("an Excel-saved workbook with a table slicer", () => {
  const bytes = new Uint8Array(readFileSync(new URL("./fixtures/xlsx-filters/table_slicer.xlsx", import.meta.url)));

  it("opens with the slicer on the table's column, and no longer names slicers as left behind", async () => {
    const { sheets, note } = await openedWorkbook({ file: "artifacts/book.xlsx" }, bytesFiles({ "book.xlsx": bytes }));
    assert.deepEqual(
      sheets.map(({ name, slicers }) => ({ name, slicers })),
      [{ name: "Sheet1", slicers: [{ column: "A", title: "Product" }] }],
    );
    assert.match(note, /Excel table slicers open as slicers of their table's sheet: "Product" on "Sheet1" column A\./);
    assert.doesNotMatch(note, /Not kept from the file: [^.]*slicers/);
    assert.doesNotMatch(note, /defined names not kept/);
  });

  /** The fixture's note with its part `path` rewritten by `rewrite`. */
  async function noteWithPart(path: string, rewrite: (xml: string) => string): Promise<string> {
    const changed = rewrittenPackage(bytes, (read) => new Map([[path, rewrite(read(path) ?? "")]]));
    return (await openedWorkbook({ file: "artifacts/book.xlsx" }, bytesFiles({ "book.xlsx": changed }))).note;
  }

  const noteWithCache = (rewrite: (cache: string) => string): Promise<string> => noteWithPart("xl/slicerCaches/slicerCache1.xml", rewrite);

  it("still names a sheet's own name not kept spelled otherwise than the cache, listed before the cache's", async () => {
    const own = '<definedName name="スライサー_PRODUCT" localSheetId="0">[1]Sheet1!$A$1</definedName>';
    const note = await noteWithPart("xl/workbook.xml", (xml) => xml.replace("<definedNames>", `<definedNames>${own}`));
    assert.match(note, /The workbook's defined names not kept: "スライサー_PRODUCT" \(it reads another workbook\)\./);
  });

  it("still names the cache's defined name as not kept when its slicer is not read", async () => {
    const missingTable = await noteWithCache((cache) => cache.replace('tableId="1"', 'tableId="9"'));
    assert.match(missingTable, /Slicers not read: "Product" \(the file does not hold its cache, table or column\)/);
    assert.match(missingTable, /The workbook's defined names not kept: "スライサー_Product" \(it holds only #N\/A\)\./);
    const pivot = await noteWithCache(() => pivotCache("スライサー_Product"));
    assert.match(pivot, /Slicers not read: "Product" \(it filters a pivot table/);
    assert.match(pivot, /The workbook's defined names not kept: "スライサー_Product" \(it holds only #N\/A\)\./);
  });
});
