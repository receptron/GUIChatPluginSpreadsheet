// The insights as the reply writes them: per sheet, how many tests were adjusted together, then the
// correlations, trends and group differences each with its statistic, p, adjusted p and n, then what
// was left out. Every list is capped and the rest counted; sheets past a length are counted.

import { runningTotals } from "agentcalc/internal/runningTotals";
import { cut } from "./explainText";
import { listedFew } from "./listedFew";
import { INSIGHT_COLUMNS, type Correlation, type GroupDifference, type SheetInsights, type SheetInsightsResult, type Trend } from "./sheetInsights";
import type { Workbook } from "./workbookCells";

/** The note stops adding sheets past this many characters; the first sheet is always written. */
const INSIGHTS_CHAR_LIMIT = 4000;
/** How many results of each kind a sheet lists; the rest are counted. */
const INSIGHTS_LISTED = 5;
/** How many of a list of names a sheet lists. */
const NAMES_LISTED = 5;
/** An adjusted p below this is called significant. */
const SIGNIFICANCE = 0.05;
/** A p value below this is written in exponent form. */
const SMALL_P = 0.001;
/** Statistics are written to this many significant digits. */
const DIGITS = 3;

const short = (value: number): string => String(Number(value.toPrecision(DIGITS)));

/** A p value: small ones in exponent form, so their digits are not lost among zeros. */
const pText = (p: number): string => (p !== 0 && p < SMALL_P ? p.toExponential(DIGITS - 1) : short(p));

const verdict = (adjusted: number, quiet: string): string => (adjusted < SIGNIFICANCE ? "significant" : quiet);

const testText = (p: number, adjusted: number, n: number): string => `p ${pText(p)}, adjusted ${pText(adjusted)}, n ${n}`;

/** A column's name: its header in quotes. */
const named = (insights: SheetInsights, col: number): string => `"${cut(insights.headers.get(col) ?? "")}"`;

function correlationText(insights: SheetInsights, { first, second, r, rho, rhoP, p, adjusted, n }: Correlation): string {
  const pair = `${named(insights, first)} and ${named(insights, second)}`;
  return `${pair}: r ${short(r)} (Spearman ${short(rho)}, p ${pText(rhoP)}), ${testText(p, adjusted, n)}, ${verdict(adjusted, "not significant")}`;
}

function trendText(insights: SheetInsights, { col, slopePerDay, rSquared, p, adjusted, n }: Trend): string {
  const fit = `slope ${short(slopePerDay)} per day, r² ${short(rSquared)}, ${testText(p, adjusted, n)}`;
  return adjusted < SIGNIFICANCE ? `${named(insights, col)}: ${fit}, significant` : `${named(insights, col)}: no clear trend (${fit})`;
}

function groupText(insights: SheetInsights, { by, col, means, f, p, adjusted, n }: GroupDifference): string {
  const levels = listedFew(
    means.map(({ level, mean }) => `${cut(level)} ${short(mean)}`),
    ", ",
  );
  return `${named(insights, col)} by ${named(insights, by)}: means ${levels}; ${fText(f)}, ${testText(p, adjusted, n)}, ${verdict(adjusted, "not significant")}`;
}

const fText = (f: number): string => (f === Number.POSITIVE_INFINITY ? "F infinite (no spread within each level)" : `F ${short(f)}`);

/** A line of results, the first INSIGHTS_LISTED of them and the rest counted, or "" for none. */
function resultsLine<Result>(head: string, results: Result[], show: (result: Result) => string): string {
  if (results.length === 0) return "";
  const shown = listedFew(results.map(show), "; ", INSIGHTS_LISTED, (more) => `; and ${more} more`);
  return `\n  - ${head}: ${shown}.`;
}

const namesListed = (names: string[]): string => listedFew(names, ", ", NAMES_LISTED);

const namesText = (insights: SheetInsights, cols: number[]): string => namesListed(cols.map((col) => named(insights, col)));

/** What was left out of the tests, or "". */
function leftOutLine(insights: SheetInsights): string {
  const parts = [
    insights.constant.length > 0 ? `columns holding one value: ${namesText(insights, insights.constant)}` : "",
    insights.derived.length > 0
      ? `pairs where one column's formulas read the other: ${listedFew(
          insights.derived.map(([a, b]) => `${named(insights, a)} and ${named(insights, b)}`),
          "; ",
          NAMES_LISTED,
        )}`
      : "",
    insights.idColumns.length > 0 ? `text columns with a different value on every row: ${namesText(insights, insights.idColumns)}` : "",
    insights.untested > 0 ? `${insights.untested} tests with fewer than 3 rows in common or nothing varying` : "",
    insights.moreColumns > 0 ? `${insights.moreColumns} columns past the first ${INSIGHT_COLUMNS}` : "",
  ].filter((part) => part !== "");
  return parts.length === 0 ? "" : `\n  - Left out: ${parts.join("; ")}.`;
}

const MISSING: Record<"empty" | "no header", string> = {
  empty: "nothing in it",
  "no header": "no header row naming its columns, so its table cannot be read",
};

/** One sheet's text. */
function sheetText(workbook: Workbook, result: SheetInsightsResult): string {
  const name = `\n- Sheet "${cut(workbook.sheets[result.sheet]?.name ?? "")}"`;
  if ("missing" in result) return `${name}: ${MISSING[result.missing]}.`;
  const dates = result.dateCol === null ? "" : ` over ${named(result, result.dateCol)}`;
  const body = [
    resultsLine("Correlations, largest first", result.correlations, (each) => correlationText(result, each)),
    resultsLine(`Trends${dates}`, result.trends, (each) => trendText(result, each)),
    resultsLine("Group differences (one-way ANOVA)", result.groups, (each) => groupText(result, each)),
    leftOutLine(result),
  ].join("");
  return result.tests === 0 ? `${name}: nothing to test.${body}` : `${name}: ${result.tests} tests, adjusted together.${body}`;
}

/** Sheet texts while they fit under INSIGHTS_CHAR_LIMIT, the first always; the rest counted. */
function sheetTexts(texts: string[]): string {
  const fitting = runningTotals(texts.map((text) => text.length)).findIndex((end) => end > INSIGHTS_CHAR_LIMIT);
  const shown = texts.slice(0, fitting < 0 ? texts.length : Math.max(1, fitting));
  const left = texts.length - shown.length;
  return shown.join("") + (left > 0 ? `\n- And ${left} more sheets, past the length a reply allows; ask for them by name.` : "");
}

const HEAD = `\nInsights (relationships in each sheet's table: Pearson correlations with Spearman's beside them, trends per day, and one-way ANOVAs; p values adjusted by Holm's method for the tests run on the sheet, significant meaning adjusted p below ${SIGNIFICANCE}; the workbook is not changed):`;

/** The reply's insights, or "" when none were asked for. */
export function insightsNote(workbook: Workbook, results: SheetInsightsResult[], unknownSheets: readonly string[]): string {
  const unknown = unknownSheets.length === 0 ? "" : `\n- No sheet is named ${namesListed(unknownSheets.map((name) => `"${cut(name)}"`))}.`;
  if (results.length === 0) return unknown === "" ? "" : `\nInsights:${unknown}`;
  return `${HEAD}${sheetTexts(results.map((result) => sheetText(workbook, result)))}${unknown}`;
}
