// A Scenario Summary, as Excel's Scenario Manager writes one, for the agent that asked: the result cells'
// values with the sheet as it is, then with each of the sheet's scenarios' values written into a copy of
// the sheets and calculated. The workbook itself is never changed.

import { NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "agentcalc/internal/customFunctions";
import { valueText } from "./explainText";
import { readScenarios, type Scenario, type ScenarioValue } from "./scenarios";
import { calculatedAt, locateCell, sheetIndex, type NamedCell, type Workbook } from "./workbookCells";
import { answeredRequests, fullName, requestsNote, valuesAfter } from "./whatIfValues";
import type { SpreadsheetSheet } from "./types";

/** How many summaries one reply runs; the rest are counted. */
export const SCENARIO_SUMMARY_REQUESTS = 3;
/** Each summary's bounds: result cells, and time. */
export const SCENARIO_SUMMARY_LIMITS = { results: 32, timeMs: 2_000 } as const;

/** One summary an agent asked for: the scenarios of `sheet`, and the result cells to show for each. */
export interface ScenarioSummaryRequest {
  sheet: string;
  cells: string[];
  /** Scenarios given with the request, as a sheet's `scenarios` list holds them; without them, the sheet's own. */
  scenarios?: unknown;
}

/** The located result cells, or the sentence saying which one is not found. */
function resultCells(workbook: Workbook, written: string[]): NamedCell[] | string {
  const found = written.map((cell) => locateCell(workbook, cell));
  const missing = found.find((cell) => typeof cell === "string");
  return typeof missing === "string" ? missing : found.filter((cell): cell is NamedCell => typeof cell !== "string");
}

/** `B3 = 0.04, B4 = "x"`: a scenario's values as the line names them. */
const valuesText = (scenario: Scenario): string => scenario.values.map(({ address, value }) => `${address} = ${valueText(value)}`).join(", ");

/** `Model!B5 = 1,342.05, Model!B6 = 483,139.46`: the result cells' values. */
const resultsText = (workbook: Workbook, cells: NamedCell[], values: unknown[]): string =>
  cells.map((cell, index) => `${fullName(workbook, cell)} = ${valueText(values[index])}`).join(", ");

/** One scenario's line: its name, comment, values, and the results once they are written. */
function scenarioLine(workbook: Workbook, sheet: number, cells: NamedCell[], scenario: Scenario): string {
  const ownSheet = workbook.sheets[sheet]?.name ?? "";
  const written = scenario.values.map(({ cell, value }) => ({ cell: { sheet, row: cell.row, col: cell.col, ownSheet }, value }));
  const comment = scenario.comment === "" ? "" : ` (${scenario.comment})`;
  return `"${scenario.name}"${comment}, ${valuesText(scenario)}: ${resultsText(workbook, cells, valuesAfter(workbook, written, cells))}`;
}

/** Every changing cell the scenarios name, once each, in the order first named. */
const changingCells = (scenarios: Scenario[]): ScenarioValue[] =>
  scenarios.flatMap((scenario) => scenario.values).filter((each, index, all) => all.findIndex((other) => other.address === each.address) === index);

/** The current values' line, as Excel's Current Values column: the changing cells and the result cells as the workbook stands. */
function currentLine(workbook: Workbook, sheet: number, cells: NamedCell[], scenarios: Scenario[]): string {
  const changing = changingCells(scenarios).map(({ cell, address }) => `${address} = ${valueText(calculatedAt(workbook, sheet, cell.row, cell.col))}`);
  const results = cells.map((cell) => calculatedAt(workbook, cell.sheet, cell.row, cell.col));
  return `Current values, ${changing.join(", ")}: ${resultsText(workbook, cells, results)}`;
}

/** The scenarios' lines, one per scenario until the time limit, and a line counting the rest. */
function scenarioLines(workbook: Workbook, sheet: number, cells: NamedCell[], scenarios: Scenario[], now: () => number): string[] {
  const started = now();
  const lines: string[] = [];
  scenarios.every((scenario) => {
    if (now() - started >= SCENARIO_SUMMARY_LIMITS.timeMs) return false;
    lines.push(scenarioLine(workbook, sheet, cells, scenario));
    return true;
  });
  const left = scenarios.length - lines.length;
  return left === 0 ? lines : [...lines, `${left} more scenario(s) not calculated: the time limit of ${SCENARIO_SUMMARY_LIMITS.timeMs} ms was reached.`];
}

/** Why a request cannot be summarised, or the sheet's index and its result cells. */
function located(workbook: Workbook, request: ScenarioSummaryRequest): { sheet: number; cells: NamedCell[] } | string {
  const sheet = sheetIndex(workbook, request.sheet);
  if (sheet < 0) return `the workbook has no sheet named "${request.sheet}"`;
  if (request.cells.length === 0 || request.cells.length > SCENARIO_SUMMARY_LIMITS.results)
    return `it names ${request.cells.length} result cells; a summary shows 1 to ${SCENARIO_SUMMARY_LIMITS.results}`;
  const cells = resultCells(workbook, request.cells);
  return typeof cells === "string" ? cells.replace(/\.$/, "") : { sheet, cells };
}

/** The scenarios a summary runs: those the request gives, refused whole when one cannot be read, else the sheet's own that read. */
function scenariosFor(request: ScenarioSummaryRequest, sheet: SpreadsheetSheet | undefined): Scenario[] | string {
  if (request.scenarios === undefined) return readScenarios(sheet?.scenarios).scenarios;
  const { scenarios, problems } = readScenarios(request.scenarios);
  return problems.length === 0 ? scenarios : `the scenarios given cannot be read (${problems.join("; ")})`;
}

/** One summary's text: a heading, the current values, and each scenario's results, indented under it. */
function summaryOne(workbook: Workbook, sheets: SpreadsheetSheet[], request: ScenarioSummaryRequest, now: () => number): string {
  const place = located(workbook, request);
  if (typeof place === "string") return `Scenario summary not run: ${place}.`;
  const name = workbook.sheets[place.sheet]?.name ?? request.sheet;
  const scenarios = scenariosFor(request, sheets[place.sheet]);
  if (typeof scenarios === "string") return `Scenario summary not run: ${scenarios}.`;
  if (scenarios.length === 0) return `Scenario summary not run: ${name} has no scenarios.`;
  const lines = [currentLine(workbook, place.sheet, place.cells, scenarios), ...scenarioLines(workbook, place.sheet, place.cells, scenarios, now)];
  return `Scenario summary of ${name} (the workbook is unchanged):${lines.map((line) => `\n  - ${line}`).join("")}`;
}

/** Each summary asked for, at most SCENARIO_SUMMARY_REQUESTS of them. `now` is the clock the time limit reads. */
export const scenarioSummaries = (
  sheets: SpreadsheetSheet[],
  requests: ScenarioSummaryRequest[],
  functions: CustomFunctionSet = NO_CUSTOM_FUNCTIONS,
  now: () => number = Date.now,
): string[] =>
  answeredRequests(sheets, requests, functions, { limit: SCENARIO_SUMMARY_REQUESTS, noun: "scenario summary(ies)" }, (workbook, request) =>
    summaryOne(workbook, sheets, request, now),
  );

/** The text a reply carries about them, or "" when none were asked for. */
export const scenarioSummariesNote = (lines: string[]): string => requestsNote("Scenario summaries asked for", lines);
