// Workbooks the .ods export is checked on: one made by hand to hold each thing the file carries, and generated ones
// of numbers in the formats ODS has, logicals, texts and formulas on three sheets (formulaGenerator.ts).

import type { SpreadsheetSheet } from "../../src/core/types.js";
import { importedFormula } from "../../src/core/xlsxFormulaImport.js";
import { excelStoredFormula } from "../../src/vue/xlsxFormula.js";
import { expression } from "./formulaGenerator.js";
import { pick, type Random } from "./seededRandom.js";

/** Each thing the file carries: typed values, formats, text with spaces, tabs and lines, formulas across quoted
 *  sheets, an array formula, a spill, merged cells, widths, heights, hidden rows, columns and sheet, and names. */
export const handMadeWorkbook = (): SpreadsheetSheet[] => [
  {
    name: "Data",
    data: [
      [{ v: "Name" }, { v: 0.25, f: "0.00%" }, { v: true }, { v: "=1/0" }, { v: "=NA()" }, { v: "=A2:A3*2" }],
      [{ v: 45301, f: "yyyy-mm-dd" }, { v: "=B1*2" }, { v: "=SUM('My Sheet'!A1:A2)" }, { v: '=XLOOKUP(2,{1,2},{"a","b"})' }, { v: 0.5, f: "h:mm" }],
      [{ v: '=IF(B2>1,"x","y")' }, { v: "=ROUND(1/3,1)" }, { v: "=SEQUENCE(2)" }, { v: "=SUM(A:A)" }, { v: "=SUM(1:2)" }],
      [{ v: 1234.5, f: "#,##0.00" }, { v: 1e-5, f: "0.00E+00" }, null, { v: "=SUM(Data!B1,B2)" }, { v: "=Rate*2" }],
      [{ v: '=TEXTJOIN(",",TRUE,A1:B1)' }, { v: "=F.DIST(1,2,3,TRUE)" }, { v: "=FORMULATEXT(B2)" }, { v: "=C3#" }, { v: 45301.5, f: "m/d/yyyy h:mm" }],
      [{ v: " lead  two  spaces\nline2\ttab" }, null, { v: 7, f: "0" }, null, { v: -3.5, f: "$#,##0.00" }],
      [
        { v: 0.75, f: "0%" },
        { v: 45301.25, f: "dddd, mmmm d, yyyy" },
        { v: 1.5, f: "[h]:mm" },
        { v: "=SUM(First:Last!A1)" },
        { v: "=SUM('It''s'!A1,'2024'!A1)" },
        { v: "=Local+SUM((A4,B4))" },
      ],
    ],
    merges: ["A6:B6"],
    columns: [
      { column: "A", width: 120 },
      { column: "F", hidden: true },
    ],
    rows: [
      { row: 8, hidden: true },
      { row: 20, height: 40 },
    ],
    names: [
      { name: "Rate", refersTo: "=Data!$B$1" },
      { name: "Local", refersTo: "=0.5", scope: "sheet" },
      { name: "Span", refersTo: "=Data!$A$4:$B$4" },
    ],
    arrayFormulas: ["F1:F2"],
  },
  { name: "My Sheet", data: [[{ v: 1 }], [{ v: 2 }]], hidden: true },
  { name: "First", data: [[{ v: 3 }]] },
  { name: "Last", data: [[{ v: 4 }]] },
  { name: "It's", data: [[{ v: 5 }]] },
  { name: "2024", data: [[{ v: 6 }]] },
];

/** Formulas of each kind the .ods writer spells, one a row of the sheet Data, on sheets whose names need quoting or not. */
export const SPELLED_FORMULAS = [
  "=SUM((A1,B2))",
  "=SUM(A1:B2 B1:C3)",
  "=SUM(First:Last!A1)",
  "=SUM($A$1:B$2)",
  "=Rate*2",
  "=Data!Local+1",
  "=Local",
  '={1,-2;"a",TRUE}',
  "=@A1:A2",
  "=LAMBDA(x,x+1)(2)",
  "=LET(a,1,a+1)",
  "=MAP(A1:A2,LAMBDA(v,v*2))",
  "=50%",
  '="a""b"',
  "=IF(A1,,1)",
  "=-(-A1)",
  "=2^-1",
  "=A1:INDEX(A1:A3,2)",
  "=SUM(Data!A:A)",
  "=SUM('It''s'!B1)",
  "=SUM('2024'!A1)",
  "=SUM(Sheet.1!A1)",
  "=#N/A",
  "=ISERROR(#DIV/0!)",
  "=1E+300",
  "=.5",
  "=SORT(A1:A3)",
  "=FILTER(A1:A3,A1:A3>0)",
  '=JIS("a")',
  "=Other!C1#",
  "=CHIDIST(1,2)",
  '=SUM(INDIRECT("A1"):A2)',
  '=A1&"x"',
  "=AVERAGE(Data!$A$1:$A$3)",
  "=ROWS(Data!1:2)",
  "=TRUE",
  "=SUM(Data!B1,B2)",
  "=SUM(1:2)",
];

/** The workbook SPELLED_FORMULAS are written in. */
export const spellingWorkbook = (): SpreadsheetSheet[] => [
  {
    name: "Data",
    data: SPELLED_FORMULAS.map((v) => [{ v }]),
    names: [
      { name: "Rate", refersTo: "=Data!$B$1" },
      { name: "Local", refersTo: "=0.5", scope: "sheet" },
    ],
  },
  { name: "First", data: [[{ v: 1 }]] },
  { name: "Last", data: [[{ v: 2 }]] },
  { name: "It's", data: [[{ v: 3 }]] },
  { name: "2024", data: [[{ v: 4 }]] },
  { name: "Sheet.1", data: [[{ v: 5 }]] },
  { name: "Other", data: [[null, null, { v: "=SEQUENCE(2)" }]] },
];

const FORMATS = [
  "",
  "",
  "0",
  "0.00",
  "#,##0",
  "#,##0.00",
  "0%",
  "0.00%",
  "0.00E+00",
  "yyyy-mm-dd",
  "m/d/yyyy",
  "h:mm:ss",
  "d-mmm-yy",
  "$#,##0.00",
  "0.0#",
  "[Red]0",
];
export const GENERATED_TEXTS = ["Region", "007", "1,200", "TRUE", 'a"b', "=not a formula", "東京", "a  b", " lead", "x\ny", "\tt", "  "];
const ROWS = 6;
const COLUMNS = 6;
const MAX_TRIES = 50;
const MONEY_CENTS = 100;
const LARGEST_CENTS = 1e7;

// A logical before `:` and a sheet: Excel's grammar reads `FALSE:Sheet2!D4` as a span of sheets from one named FALSE
// (#REF!), the engine as a range from the logical (#VALUE!).
const LOGICAL_SHEET_SPAN = /\b(TRUE|FALSE):[A-Za-z_']/;

const NO_NAMES: ReadonlySet<string> = new Set();

/** `formula` in Excel's stored spelling, which the .ods writer starts from, as a cell holds it; null when Excel could not store it. */
export function reprinted(formula: string): string | null {
  const stored = excelStoredFormula(formula);
  const read = stored === null ? null : importedFormula(stored, NO_NAMES);
  return read !== null && "formula" in read ? read.formula : null;
}

const isKept = (form: string | null): form is string => form !== null && !LOGICAL_SHEET_SPAN.test(form);

/**
 * A generated formula Excel can store, already in its stored spelling. That spelling drops redundant brackets, and the
 * engine can answer differently with and without them (receptron/agentcalc#265, closed as not to be fixed).
 */
function storableFormula(random: Random): string {
  const tries = Array.from({ length: MAX_TRIES }, () => `=${expression(random)}`);
  const kept = tries.find((formula) => isKept(reprinted(formula)));
  const form = kept === undefined ? null : reprinted(kept);
  return isKept(form) ? form : "=1";
}

const generatedCell = (random: Random): SpreadsheetSheet["data"][number][number] =>
  pick(random, [
    () => ({ v: Math.round(random() * LARGEST_CENTS) / MONEY_CENTS, f: pick(random, FORMATS) }),
    () => ({ v: random() < 0.5 }),
    () => ({ v: pick(random, GENERATED_TEXTS) }),
    () => ({ v: storableFormula(random), f: pick(random, FORMATS) }),
    () => ({ v: storableFormula(random) }),
    () => null,
  ])();

/** A workbook of the three sheets the formula generator refers to. */
export function generatedWorkbook(random: Random): SpreadsheetSheet[] {
  const data = (): SpreadsheetSheet["data"] => Array.from({ length: ROWS }, () => Array.from({ length: COLUMNS }, () => generatedCell(random)));
  return ["Sheet1", "Sheet2", "My Sheet"].map((name) => ({ name, data: data() }));
}
