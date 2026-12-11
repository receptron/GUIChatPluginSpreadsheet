// Times calculation and the tool reply over generated workbooks of growing size. Run on demand,
// not in CI, and compare a change against its base under the same machine load (`uptime`):
//   yarn bench [shape|all] [rows,rows,…] [calculate|reply|both]
//   node --cpu-prof --import tsx/esm tests/bench/largeWorkbooks.ts lookups 1000 calculate

import { calculateWorkbook } from "../../src/engine/index.ts";
import type { SourceCell, SpreadsheetCell } from "../../src/engine/types.ts";
import { executeSpreadsheet } from "../../src/core/plugin.ts";

const DEFAULT_SIZES = "250,500,1000,2000";
const CHAINED_SHEETS = 4;
const VALUE_MODULUS = 13;
const VALUE_STEP = 7;

/** A sheet both the engine and the tool read: a name and its cells. */
interface BenchSheet {
  name: string;
  data: SourceCell[][];
}

const formula = (text: string): SpreadsheetCell => ({ v: text });
const rowNumbers = (rows: number): number[] => Array.from({ length: rows }, (_, index) => index + 1);

/** A running total, a sum per row and a SUMIFS over the whole column. */
const columnFormulas = (rows: number): BenchSheet[] => [
  {
    name: "S",
    data: rowNumbers(rows).map((r) => [
      r,
      (r * VALUE_STEP) % VALUE_MODULUS,
      formula(r === 1 ? "=B1" : `=C${r - 1}+B${r}`),
      formula(`=SUM(A${r}:B${r})`),
      formula(`=SUMIFS(B$1:B$${rows},A$1:A$${rows},">"&A${r})`),
    ]),
  },
];

/** Sheet L: each row's key, from the last down, looked up by VLOOKUP and XLOOKUP in sheet T's table. */
const lookupSheet = (rows: number): BenchSheet => ({
  name: "L",
  data: rowNumbers(rows).map((r) => [
    `k${rows - r + 1}`,
    formula(`=VLOOKUP(A${r},T!A$1:B$${rows},2,FALSE)`),
    formula(`=XLOOKUP(A${r},T!A$1:A$${rows},T!B$1:B$${rows})`),
  ]),
});

/** VLOOKUP and XLOOKUP per row over a table on another sheet. */
const lookups = (rows: number): BenchSheet[] => [{ name: "T", data: rowNumbers(rows).map((r) => [`k${r}`, r * 2]) }, lookupSheet(rows)];

const KEY_GROUPS = 50;

/** COUNTIF, SUMIFS and AVERAGEIFS per row, each matching the row's own key exactly. */
const criteriaPerRow = (rows: number): BenchSheet[] => [
  {
    name: "C",
    data: rowNumbers(rows).map((r) => [
      `g${r % KEY_GROUPS}`,
      r,
      formula(`=COUNTIF(A$1:A$${rows},A${r})`),
      formula(`=SUMIFS(B$1:B$${rows},A$1:A$${rows},A${r})`),
      formula(`=AVERAGEIFS(B$1:B$${rows},A$1:A$${rows},A${r})`),
    ]),
  },
];

/** VLOOKUP and XLOOKUP per row over a table whose keys are formulas. */
const formulaKeyLookups = (rows: number): BenchSheet[] => [
  { name: "T", data: rowNumbers(rows).map(() => [formula('="k"&ROW()'), formula("=ROW()*2")]) },
  lookupSheet(rows),
];

/** COUNTIF and SUMIFS per row over keys and amounts that are formulas. */
const formulaKeyCriteria = (rows: number): BenchSheet[] => [
  { name: "K", data: rowNumbers(rows).map(() => [formula(`="g"&MOD(ROW(),${KEY_GROUPS})`), formula("=ROW()*2")]) },
  {
    name: "Q",
    data: rowNumbers(rows).map((r) => [
      `g${r % KEY_GROUPS}`,
      formula(`=COUNTIF(K!A$1:A$${rows},A${r})`),
      formula(`=SUMIFS(K!B$1:B$${rows},K!A$1:A$${rows},A${r})`),
    ]),
  },
];

/** A chain of sheets, each reading the one before. */
const crossSheets = (rows: number): BenchSheet[] =>
  Array.from({ length: CHAINED_SHEETS }, (_, s) => ({
    name: `P${s}`,
    data: rowNumbers(rows).map((r) => [s === 0 ? r : formula(`=P${s - 1}!A${r}*2`), formula(`=A${r}+1`)]),
  }));

/** Spilled tables read through `#`. */
const spills = (rows: number): BenchSheet[] => [
  {
    name: "Sp",
    data: rowNumbers(rows).map((r) =>
      r === 1 ? [formula(`=SEQUENCE(${rows})`), formula("=A1#*2"), formula("=SORT(B1#,1,-1)"), formula("=SUM(C1#)")] : [null, null, null, null],
    ),
  },
];

const LAST_ROW = 1_048_576;
const fullColumn = (letter: string): string => `${letter}1:${letter}${LAST_ROW}`;

/** SUMPRODUCT over expressions of full-height columns, the data filling only the first rows. */
const hugeExpressions = (rows: number): BenchSheet[] => [
  {
    name: "H",
    data: rowNumbers(rows).map((r) =>
      [
        [`g${r % KEY_GROUPS}`, (r * VALUE_STEP) % VALUE_MODULUS],
        r === 1
          ? [
              formula(`=SUMPRODUCT(--(${fullColumn("A")}="g1"),${fullColumn("B")})`),
              formula(`=SUMPRODUCT((${fullColumn("B")}>5)*${fullColumn("B")})`),
              formula(`=SUMPRODUCT(--ISBLANK(${fullColumn("A")}))`),
            ]
          : [],
      ].flat(),
    ),
  },
];

/** SUMPRODUCT over expressions of full-height columns whose blank rows add a fraction, in the first rows. */
const FRACTIONAL_FORMULAS = 5;
const fractionalExpressions = (rows: number): BenchSheet[] => [
  {
    name: "Fr",
    data: rowNumbers(rows).map((r) => [
      r,
      (r * VALUE_STEP) % VALUE_MODULUS,
      r <= FRACTIONAL_FORMULAS ? formula(`=SUMPRODUCT((${fullColumn("A")}+0.${r})*(${fullColumn("B")}+0.5))`) : null,
    ]),
  },
];

/** SUMPRODUCT over expressions of full-height columns on a sheet with a circular reference: the last row
 *  holds one such SUMPRODUCT inside its own range, and another sheet reads the first. */
const loopedExpressions = (rows: number): BenchSheet[] => [
  {
    name: "Lp",
    data: rowNumbers(rows).map((r) => [
      r === rows ? formula(`=SUMPRODUCT(--(${fullColumn("A")}>0))`) : r,
      (r * VALUE_STEP) % VALUE_MODULUS,
      r === 1 ? formula(`=SUMPRODUCT((${fullColumn("A")}>5)*${fullColumn("B")})`) : null,
    ]),
  },
  { name: "Lr", data: [[formula("=Lp!C1")]] },
];

/** FILTERs over full columns keeping only rows above the sheet's end: the filtered rows spilled, summed and counted. */
const filteredColumns = (rows: number): BenchSheet[] => [
  {
    name: "F",
    data: rowNumbers(rows).map((r) => [
      `g${r % KEY_GROUPS}`,
      (r * VALUE_STEP) % VALUE_MODULUS,
      r === 1 ? formula(`=SUM(FILTER(${fullColumn("B")},${fullColumn("A")}="g1"))`) : null,
      r === 1 ? formula(`=ROWS(FILTER(${fullColumn("A")},${fullColumn("B")}>5,0))`) : null,
      r === 1 ? formula(`=FILTER(${fullColumn("B")},${fullColumn("B")}>${VALUE_MODULUS - 2})`) : null,
    ]),
  },
];

/** Whole-column references on another sheet, read for their size, at one place, and summed, per row. */
const wholeColumns = (rows: number): BenchSheet[] => [
  { name: "W", data: rowNumbers(rows).map((r) => [r, (r * VALUE_STEP) % VALUE_MODULUS]) },
  {
    name: "R",
    data: rowNumbers(rows).map((r) => [
      formula("=ROWS(W!A:A)-COUNTBLANK(W!A:A)"),
      formula(`=INDEX(W!B:B,${r})+INDEX(W!A:B,${r},2)`),
      formula("=SUM(W!A:A)"),
      formula("=SUMPRODUCT(W!A:A,W!B:B)"),
    ]),
  },
];

/** Running totals, a running count of each key, and its first match, each over the rows from the first to its own. */
const expandingRanges = (rows: number): BenchSheet[] => [
  {
    name: "E",
    data: rowNumbers(rows).map((r) => [
      `g${r % KEY_GROUPS}`,
      (r * VALUE_STEP) % VALUE_MODULUS,
      formula(`=SUM(B$1:B${r})`),
      formula(`=COUNTIF(A$1:A${r},A${r})`),
      formula(`=MATCH(A${r},A$1:A${r},0)`),
    ]),
  },
];

/** Each row's share of its column's total, which reads the whole column on every row. */
const columnShares = (rows: number): BenchSheet[] => [{ name: "Sh", data: rowNumbers(rows).map((r) => [r, formula(`=A${r}/SUM(A:A)`)]) }];

const SHAPES: Record<string, (rows: number) => BenchSheet[]> = {
  columnFormulas,
  lookups,
  criteriaPerRow,
  formulaKeyLookups,
  formulaKeyCriteria,
  crossSheets,
  spills,
  hugeExpressions,
  loopedExpressions,
  fractionalExpressions,
  filteredColumns,
  wholeColumns,
  expandingRanges,
  columnShares,
};

const elapsed_ms = async (run: () => unknown): Promise<string> => {
  const start = performance.now();
  await run();
  return (performance.now() - start).toFixed(0);
};

const measure = async (name: string, rows: number, mode: string): Promise<string> => {
  const sheets = SHAPES[name]?.(rows) ?? [];
  const parts = [name, `rows=${rows}`];
  if (mode !== "reply") parts.push(`calculate=${await elapsed_ms(() => calculateWorkbook(sheets))}ms`);
  if (mode !== "calculate") parts.push(`reply=${await elapsed_ms(() => executeSpreadsheet({}, { title: "bench", sheets }))}ms`);
  return parts.join("\t");
};

const main = async (): Promise<void> => {
  const [only = "all", sizes = DEFAULT_SIZES, mode = "both"] = process.argv.slice(2);
  const names = Object.keys(SHAPES).filter((name) => only === "all" || only === name);
  const runs = names.flatMap((name) => sizes.split(",").map((rows) => ({ name, rows: Number(rows) })));
  await runs.reduce(async (previous, { name, rows }) => {
    await previous;
    console.log(await measure(name, rows, mode));
  }, Promise.resolve());
};

void main();
