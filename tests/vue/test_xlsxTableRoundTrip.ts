// Tables in the Excel download, read back (#1168, #1310): SheetJS reads the formulas and the table parts as written,
// the add-in's own import opens the file with its tables and formulas, and over generated workbooks every formula kept
// with structured references reads back as the A1 formula a file without the tables holds, and opens again as a
// formula reading the same cells with the same answer. Rerun with XLSX_TABLE_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { workbookForExcel, xlsxBytes } from "../../src/vue/excelDownload.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { engineSheetsOf } from "../../src/core/engineSheets.js";
import { withStructuredReferences } from "../../src/engine/structuredReferences.js";
import { tableSetOf } from "../../src/engine/tables.js";
import { calculateSheet } from "../../src/engine/index.js";
import { indexToColumn } from "../../src/engine/parser.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { bytesFiles } from "../core/xlsxBooks.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
const SEED = Number(process.env["XLSX_TABLE_SEED"] ?? Date.now() % 1_000_000);
const WORKBOOKS = 25;
const MAX_COLUMNS = 4;
const MAX_DATA_ROWS = 5;
const MAX_VALUE = 50;

const SHEETS: SpreadsheetSheet[] = [
  {
    name: "Data",
    tables: [{ name: "Sales", range: "A1:D5", totalsRow: true }],
    data: [
      ["Region", "Amount", "Unit Price", "Value"],
      ["East", 10, 2, "=[@Amount]*[@[Unit Price]]"],
      ["West", 30, 3, "=Sales[@Amount]*Sales[@[Unit Price]]"],
      ["North", 5, 4, "=[@Amount]*[@[Unit Price]]"],
      ["Total", "=SUBTOTAL(109,Sales[Amount])", "", "=SUBTOTAL(109,[Value])"],
    ],
  },
  { name: "My Report", data: [["=SUM(Sales[Amount])", "=SUM(Sales[Unit Price])", "=COUNTA(Sales[#Headers])", "=ROWS(Sales[#All])", '="Sales[Amount]"']] },
];

/** The package's parts as text, by path. */
function packageParts(bytes: Uint8Array): Map<string, string> {
  const files: unknown = Reflect.get(XLSX.read(bytes, { type: "array", bookFiles: true }), "files");
  const decoded = Object.entries(files ?? {}).map(([path, entry]): [string, string] => {
    const content: unknown = Reflect.get(entry ?? {}, "content");
    return [path.replace(/^\//, ""), content instanceof Uint8Array ? new TextDecoder().decode(content) : ""];
  });
  return new Map(decoded);
}

const readFormulas = (bytes: Uint8Array): XLSX.WorkBook => XLSX.read(bytes, { type: "array", cellFormula: true });

describe("tables in the Excel download, read back by SheetJS", () => {
  const bytes = xlsxBytes(SHEETS, OPTIONS);

  it("keeps each structured reference in the cells' formulas, with their answers", () => {
    const book = readFormulas(bytes);
    const cell = (sheet: string, address: string) => ({ v: book.Sheets[sheet]?.[address]?.v, f: book.Sheets[sheet]?.[address]?.f });
    assert.deepEqual(cell("Data", "D2"), { v: 20, f: "Sales[[#This Row],[Amount]]*Sales[[#This Row],[Unit Price]]" });
    assert.deepEqual(cell("Data", "D3"), { v: 90, f: "Sales[[#This Row],[Amount]]*Sales[[#This Row],[Unit Price]]" });
    assert.deepEqual(cell("Data", "B5"), { v: 45, f: "SUBTOTAL(109,Sales[Amount])" });
    assert.deepEqual(cell("Data", "D5"), { v: 130, f: "SUBTOTAL(109,Sales[Value])" });
    assert.deepEqual(cell("My Report", "A1"), { v: 45, f: "SUM(Sales[Amount])" });
    assert.deepEqual(cell("My Report", "B1"), { v: 9, f: "SUM(Sales[[Unit Price]])" });
    assert.deepEqual(cell("My Report", "C1"), { v: 4, f: "COUNTA(Sales[#Headers])" });
    assert.deepEqual(cell("My Report", "D1"), { v: 5, f: "ROWS(Sales[#All])" });
    assert.deepEqual(cell("My Report", "E1"), { v: "Sales[Amount]", f: '"Sales[Amount]"' });
  });

  it("writes the table part, linked from its sheet and typed in the package", () => {
    const parts = packageParts(bytes);
    const table = parts.get("xl/tables/table1.xml") ?? "";
    assert.match(table, /name="Sales" displayName="Sales" ref="A1:D5" totalsRowCount="1"/);
    assert.match(
      table,
      /<tableColumn id="1" name="Region" totalsRowLabel="Total"\/><tableColumn id="2" name="Amount" totalsRowFunction="custom"><totalsRowFormula>SUBTOTAL\(109,Sales\[Amount\]\)<\/totalsRowFormula>/,
    );
    assert.match(table, /<tableColumn id="3" name="Unit Price"\/>/);
    assert.match(parts.get("xl/worksheets/_rels/sheet1.xml.rels") ?? "", /Type="[^"]+\/relationships\/table" Target="..\/tables\/table1.xml"/);
    assert.match(parts.get("xl/worksheets/sheet1.xml") ?? "", /<tableParts count="1"><tablePart r:id="rId\d+"\/><\/tableParts><\/worksheet>$/);
    assert.match(parts.get("[Content_Types].xml") ?? "", /PartName="\/xl\/tables\/table1.xml" ContentType="[^"]+table\+xml"/);
    assert.equal(parts.has("xl/worksheets/_rels/sheet2.xml.rels"), false);
  });

  it("writes no table where Excel could not hold it: a reference to it stays A1", () => {
    const merged: SpreadsheetSheet[] = [{ ...SHEETS[0], name: "Data", data: SHEETS[0]?.data ?? [], merges: ["C2:C3"] }, SHEETS[1] ?? { name: "x", data: [] }];
    const out = xlsxBytes(merged, OPTIONS);
    assert.equal(
      [...packageParts(out).keys()].some((path) => path.startsWith("xl/tables/")),
      false,
    );
    assert.equal(readFormulas(out).Sheets["My Report"]?.["A1"]?.f, "SUM(Data!B2:B4)");
  });
});

/** `items` without the trailing ones `isBlank` holds. */
const trimmed = <T>(items: readonly T[], isBlank: (item: T) => boolean): T[] => items.slice(0, items.findLastIndex((item) => !isBlank(item)) + 1);

/** Every sheet's calculated values, a blank and "" read alike, and blank cells and rows past the last value left off. */
function values(sheets: SpreadsheetSheet[]): unknown[][][] {
  const engineSheets = engineSheetsOf(sheets);
  return engineSheets.map((sheet) => {
    const rows = calculateSheet(sheet, engineSheets, { skipFormatting: true }).data.map((row) =>
      trimmed(
        row.map((value) => (value === "" ? null : value)),
        (value) => value === null,
      ),
    );
    return trimmed(rows, (row) => row.length === 0);
  });
}

describe("tables beside defined names in the Excel download", () => {
  it("keeps a formula using both, and leaves out a name spelled like a table, which the formulas read as the table", () => {
    const [data, report] = SHEETS;
    assert.ok(data && report);
    const named: SpreadsheetSheet[] = [
      {
        ...data,
        names: [
          { name: "Rate", refersTo: "=0.5" },
          { name: "sales", refersTo: "=Data!$B$2" },
        ],
      },
      { ...report, data: [["=Rate*SUM(Sales[Amount])", "=SUM(sales)"]] },
    ];
    const book = XLSX.read(xlsxBytes(named, OPTIONS), { type: "array", cellFormula: true });
    assert.deepEqual(
      (book.Workbook?.Names ?? []).map((name) => name.Name),
      ["Rate"],
    );
    assert.equal(book.Sheets["My Report"]?.["A1"]?.f, "Rate*SUM(Sales[Amount])");
    assert.equal(book.Sheets["My Report"]?.["B1"]?.f, "SUM(Sales[#Data])");
  });
});

/** `sheets` downloaded and opened again through the add-in's own import. */
const reopened = async (sheets: SpreadsheetSheet[]): Promise<{ sheets: SpreadsheetSheet[]; note: string }> =>
  openedWorkbook({ file: "artifacts/uploads/book.xlsx" }, bytesFiles({ "uploads/book.xlsx": xlsxBytes(sheets, OPTIONS) }));

/** Each formula of `sheets` written with its structured references as A1 references, by `sheet!row,col`. */
function resolvedFormulas(sheets: SpreadsheetSheet[]): Map<string, string> {
  const engineSheets = engineSheetsOf(sheets);
  const { tables } = tableSetOf(engineSheets);
  return new Map(
    engineSheets.flatMap((sheet) =>
      sheet.data.flatMap((row, rowIndex) =>
        row.flatMap((cell, col): [string, string][] => {
          const v = typeof cell === "object" && cell !== null ? cell.v : cell;
          return typeof v === "string" && v.startsWith("=")
            ? [[`${sheet.name}!${rowIndex},${col}`, withStructuredReferences(v, tables, { sheet: sheet.name, row: rowIndex, col })]]
            : [];
        }),
      ),
    ),
  );
}

describe("tables in the Excel download, opened again", () => {
  it("reads the tables back and keeps every formula reading them, each reading the same cells with the same answer", async () => {
    const opened = await reopened(SHEETS);
    assert.deepEqual(
      opened.sheets.map((sheet) => sheet.tables),
      [[{ name: "Sales", range: "A1:D5", totalsRow: true }], undefined],
    );
    assert.deepEqual(opened.sheets[0]?.data[1]?.[3], { v: "=Sales[[#This Row],[Amount]]*Sales[[#This Row],[Unit Price]]" });
    assert.deepEqual(resolvedFormulas(opened.sheets), resolvedFormulas(SHEETS));
    assert.deepEqual(values(opened.sheets), values(SHEETS));
    assert.match(opened.note, /Excel tables read as the sheets' tables: "Sales"\./);
    assert.doesNotMatch(opened.note, /could not be kept as formulas|Not kept from the file/);
  });

  it(`opens generated workbooks with the same tables, formulas and answers (seed ${SEED})`, async () => {
    const random = seededRandom(SEED);
    const workbooks = Array.from({ length: WORKBOOKS }, () => generatedWorkbook(random));
    const reopenedBooks = await Promise.all(workbooks.map(reopened));
    workbooks.forEach((sheets, index) => {
      const opened = reopenedBooks[index] ?? { sheets: [], note: "" };
      const label = `seed ${SEED} ${JSON.stringify(sheets)}`;
      assert.deepEqual(
        opened.sheets[0]?.tables,
        sheets[0]?.tables?.map((table) => (table.totalsRow ? table : { name: table.name, range: table.range })),
        label,
      );
      // A reference no table holds (`[@x]` below T) answers #NAME? and is downloaded as that answer, so only the others are compared.
      const resolved = [...resolvedFormulas(sheets)].filter(([, formula]) => !formula.includes("["));
      const reread = resolvedFormulas(opened.sheets);
      assert.deepEqual(
        resolved.map(([at]) => [at, reread.get(at)]),
        resolved,
        label,
      );
      assert.deepEqual(values(opened.sheets), values(sheets), label);
    });
  });
});

const a1 = (row: number, col: number): string => `${indexToColumn(col)}${row + 1}`;
const typed = (name: string): string => `[${name.replace(/['[\]#@]/gu, "'$&")}]`;

/** A formula reading table T (whose columns are `columns`) by a random structured reference or two. */
function generatedFormula(random: Random, columns: readonly string[]): string {
  const reference = (): string =>
    pick(random, [
      `T${typed(pick(random, columns))}`,
      "T",
      "T[#All]",
      "T[#Totals]",
      `T[@${typed(pick(random, columns))}]`,
      `[@${typed(pick(random, columns))}]`,
      "T[#Headers]",
    ]);
  return `=${pick(random, ["SUM", "COUNTA", "ROWS"])}(${reference()})${random() < 0.3 ? `+SUM(${reference()})` : ""}`;
}

/** Where a generated table T is: its corner, columns, data rows and whether it has a totals row. */
interface Shape {
  top: number;
  left: number;
  columns: string[];
  dataRows: number;
  totals: boolean;
}

function shapeOf(random: Random): Shape {
  const [top, left] = [Math.floor(random() * 3), Math.floor(random() * 3)];
  const columns = Array.from(
    { length: 1 + Math.floor(random() * MAX_COLUMNS) },
    (_, index) => `${pick(random, ["Amount", "Unit Price", "Q'#", "Net"])}${index}`,
  );
  return { top, left, columns, dataRows: 1 + Math.floor(random() * MAX_DATA_ROWS), totals: random() < 0.5 };
}

/** One cell of the generated sheet: T's header, a number or a formula inside T, formulas beside and below it. */
function generatedCell(random: Random, shape: Shape, row: number, col: number): string | number {
  const { top, left, columns, dataRows } = shape;
  const inColumns = col >= left && col < left + columns.length;
  if (row === top && inColumns) return columns[col - left] ?? "";
  if (row > top && row <= top + dataRows && inColumns) return random() < 0.3 ? generatedFormula(random, columns) : Math.floor(random() * MAX_VALUE);
  return row >= top && col >= left && row > top ? generatedFormula(random, columns) : "";
}

/** A sheet with table T at a random place, a totals row or not, and formulas reading it there and on a second sheet. */
function generatedWorkbook(random: Random): SpreadsheetSheet[] {
  const shape = shapeOf(random);
  const last = shape.top + shape.dataRows + (shape.totals ? 1 : 0);
  const width = shape.left + shape.columns.length + 1;
  const data = Array.from({ length: last + 2 }, (_, row) => Array.from({ length: width }, (__, col) => generatedCell(random, shape, row, col)));
  const range = `${a1(shape.top, shape.left)}:${a1(last, shape.left + shape.columns.length - 1)}`;
  return [
    { name: "Data", tables: [{ name: "T", range, totalsRow: shape.totals }], data },
    { name: "Other sheet", data: [[generatedFormula(random, shape.columns), generatedFormula(random, shape.columns)]] },
  ];
}

describe("a formula kept with its structured references", () => {
  it(`reads back as the A1 formula a file without the tables holds, with the same answer (seed ${SEED})`, () => {
    const random = seededRandom(SEED);
    Array.from({ length: WORKBOOKS }).forEach(() => {
      const sheets = generatedWorkbook(random);
      const tables = tableSetOf(engineSheetsOf(sheets)).tables;
      const [kept, plain] = [
        readFormulas(xlsxBytes(sheets, OPTIONS)),
        XLSX.read(XLSX.write(workbookForExcel(sheets, OPTIONS), { type: "array", bookType: "xlsx" }), { cellFormula: true }),
      ];
      plain.SheetNames.forEach((name) => {
        const [withTables, without] = [kept.Sheets[name] ?? {}, plain.Sheets[name] ?? {}];
        Object.keys(without)
          .filter((address) => !address.startsWith("!"))
          .forEach((address) => {
            const { r, c } = XLSX.utils.decode_cell(address);
            const [ours, theirs] = [withTables[address], without[address]];
            const label = `seed ${SEED} ${name}!${address} ${JSON.stringify(sheets[0]?.data)}`;
            const readBack = typeof ours?.f === "string" ? withStructuredReferences(ours.f, tables, { sheet: name, row: r, col: c }) : undefined;
            assert.equal(readBack, theirs?.f, label);
            assert.equal(ours?.v, theirs?.v, label);
          });
      });
    });
  });
});
