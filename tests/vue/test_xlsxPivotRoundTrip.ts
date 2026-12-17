// A downloaded workbook's pivots are written as Excel pivot tables (xlsxPivotTables.ts) that open again as the same
// `pivots`, over generated pivots; a pivot Excel's pivot table cannot describe stays as its values. Rerun one run with
// XLSX_PIVOTS_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import "agentcalc/internal/functions/index";
import { NO_CUSTOM_FUNCTIONS } from "agentcalc/internal/customFunctions";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { isRecord } from "agentcalc/internal/guards";
import { bytesFiles } from "../core/xlsxBooks.js";
import { pick, seededRandom, type Random } from "../core/seededRandom.js";

const SEED = Number(process.env["XLSX_PIVOTS_SEED"] ?? "1539");
const TRIALS = 12;
const ROWS = 12;
const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
const AXES = ["Region", "Item", "Year"];
const ITEMS: Record<string, (string | number)[]> = { Region: ["East", "West", "North"], Item: ["a", "b"], Year: [2024, 2025, 2026] };
const FUNCTIONS = ["SUM", "COUNT", "COUNTA", "AVERAGE", "MAX", "MIN", "PRODUCT", "STDEV.S", "STDEV.P", "VAR.S", "VAR.P"];
const SHOWN = [null, null, "percentOfGrandTotal", "percentOfColumnTotal", "percentOfRowTotal", "runningTotalIn", "differenceFrom", "percentDifferenceFrom"];
const RELATIVE_ITEMS = ["(previous)", "(next)"];

/** A value's Show Values As, with a base field among `axes` (and a base item, for a difference) when it reads one. */
function shownAs(random: Random, axes: readonly string[]): Record<string, unknown> {
  const showAs = pick(random, SHOWN);
  if (showAs === null) return {};
  if (!["runningTotalIn", "differenceFrom", "percentDifferenceFrom"].includes(showAs)) return { showAs };
  const baseField = pick(random, axes);
  if (showAs === "runningTotalIn") return { showAs, baseField };
  return { showAs, baseField, baseItem: pick(random, [...(ITEMS[baseField] ?? []), ...RELATIVE_ITEMS]) };
}

/** Source rows: every Region, Item and Year at least once, with sales. */
function sourceData(random: Random): (string | number)[][] {
  const rows = Array.from({ length: ROWS }, (_, at) => [
    ITEMS["Region"]?.[at % 3] ?? "East",
    ITEMS["Item"]?.[at % 2] ?? "a",
    ITEMS["Year"]?.[at % 3] ?? 2024,
    Math.round(random() * 1000) / 10,
  ]);
  return [["Region", "Item", "Year", "Sales"], ...rows];
}

/** `count` distinct entries of `list`, in its order. */
const some = (random: Random, list: readonly string[], count: number): string[] =>
  list
    .filter(() => random() < 0.5)
    .concat(list)
    .filter((each, at, all) => all.indexOf(each) === at)
    .slice(0, count);

/** A generated pivot: rows, maybe columns, one or two values, maybe a filter keeping some but not all of its items. */
function generatedPivot(random: Random): Record<string, unknown> {
  const placed = some(random, AXES, 1 + Math.floor(random() * 3));
  const [rows, columns, filter] = [
    placed.slice(0, 1 + Math.floor(random() * 2)),
    placed.slice(2, 3),
    placed.length === 3 ? null : AXES.find((axis) => !placed.includes(axis)),
  ];
  const values = Array.from({ length: 1 + Math.floor(random() * 2) }, () => ({
    field: "Sales",
    function: pick(random, FUNCTIONS),
    ...shownAs(random, [...rows, ...columns]),
  }));
  const items = filter === null || filter === undefined ? [] : keptSome(random, ITEMS[filter] ?? []);
  const filters = items.length === 0 || filter === undefined || filter === null ? {} : { filters: [{ field: filter, items }] };
  return { source: "Data!A1:D13", at: "B4", rows, ...(columns.length === 0 ? {} : { columns }), values, ...filters };
}

/** Some but not all of `items`: a filter keeping every item opens as one keeping all, as Excel shows it. */
const keptSome = (random: Random, items: readonly (string | number)[]): (string | number)[] => items.slice(0, 1 + Math.floor(random() * (items.length - 1)));

const reopened = async (sheets: SpreadsheetSheet[]): Promise<SpreadsheetSheet[]> =>
  (await openedWorkbook({ file: "artifacts/p.xlsx" }, bytesFiles({ "p.xlsx": xlsxBytes(sheets, OPTIONS) }))).sheets;

describe("pivots through the Download and back", () => {
  it(`open as the pivots written (XLSX_PIVOTS_SEED=${SEED})`, async () => {
    console.log(`XLSX_PIVOTS_SEED=${SEED}`);
    const random = seededRandom(SEED);
    const books = Array.from({ length: TRIALS }, () => [
      { name: "Data", data: sourceData(random) },
      { name: "Report", data: [], pivots: [generatedPivot(random)] },
    ]);
    const opened = await Promise.all(books.map(reopened));
    books.forEach((book, at) => assert.deepEqual(opened[at]?.[1]?.pivots, book[1]?.pivots, JSON.stringify(book[1]?.pivots)));
  });

  it("writes a pivot Excel's pivot table cannot describe as its values alone", async () => {
    const data = sourceData(seededRandom(SEED));
    const median = { source: "Data!A1:D13", at: "B4", rows: ["Region"], values: [{ field: "Sales", function: "MEDIAN" }] };
    const sheets = [
      { name: "Data", data },
      { name: "Report", data: [], pivots: [median] },
    ];
    const bytes = xlsxBytes(sheets, OPTIONS);
    const zip: unknown = XLSX.CFB.read(bytes, { type: "array" });
    const paths = isRecord(zip) && Array.isArray(zip["FullPaths"]) ? zip["FullPaths"].map(String) : [];
    assert.ok(paths.length > 0 && !paths.some((path) => path.includes("pivotTables")));
    const opened = await reopened(sheets);
    assert.equal(opened[1]?.pivots, undefined);
    const header = opened[1]?.data[3]?.[1];
    assert.equal(isRecord(header) ? header["v"] : header, "Region");
  });
});
