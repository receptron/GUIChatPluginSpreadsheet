// What an agent asked about in explain, values, dependents, goalSeek, sensitivity, scenarioSummary and solve, read with one line for each part
// that cannot be read: an agent reads silence as "nothing to report", so a malformed request is answered.

import { isRecord } from "agentcalc/internal/guards";
import { cut } from "./explainText";
import { inputProblemsText } from "./inputProblems";
import { listedFewShown } from "./listedFew";
import type { GoalSeekRequest } from "./goalSeekCells";
import type { SensitivityInput, SensitivityRequest } from "./sensitivityCells";
import type { ScenarioSummaryRequest } from "./scenarioSummary";
import type { SolveRequest } from "./solveCells";
import type { SolveGoal } from "./solver/solveGoal";
import type { SpreadsheetCellValue } from "./types";

/** How many lines about unreadable requests one reply lists; the rest are counted. */
export const ASKED_PROBLEMS_LISTED = 5;

/** The requests that can be run, and a line for each part that cannot be read. */
export interface Asked<T> {
  requests: T[];
  problems: string[];
}

const GOAL_SEEK_SHAPE = '{ "cell": "Model!C1", "value": 100, "changing": "Inputs!B1" }';

/** What a value is, as a short phrase: `the text "B1"`, `the number 5`, `an object`. */
export function describeValue(value: unknown): string {
  if (value === undefined) return "missing";
  if (value === null) return "null";
  if (typeof value === "string") return `the text "${cut(value)}"`;
  if (typeof value === "number" || typeof value === "boolean") return `${typeof value === "number" ? "the number " : ""}${String(value)}`;
  return Array.isArray(value) ? "a list" : "an object";
}

/** A list's entries with every hole read as missing, since flatMap and filter skip holes. */
const entriesOf = (list: unknown[]): unknown[] => Array.from(list);

const isAbsent = (raw: unknown): boolean => raw === undefined || raw === null;

/** What a field lists, for its problem lines: `cells`, `a cell`, `"Summary!B4"`. */
interface ListedTexts {
  plural: string;
  single: string;
  example: string;
}

/** The texts asked for in `field`: a list such as ["Summary!B4"]. */
function askedTexts(field: string, raw: unknown, { plural, single, example }: ListedTexts): Asked<string> {
  if (isAbsent(raw)) return { requests: [], problems: [] };
  if (!Array.isArray(raw)) return { requests: [], problems: [`${field} must be a list of ${plural} such as [${example}], not ${describeValue(raw)}.`] };
  const entries = entriesOf(raw);
  const problems = entries.flatMap((entry, index) =>
    typeof entry === "string" ? [] : [`${field} entry ${index + 1} is ${describeValue(entry)}, not ${single} such as ${example}.`],
  );
  return { requests: entries.filter((entry): entry is string => typeof entry === "string"), problems };
}

/** The cells asked for in `field`: a list of texts such as ["Summary!B4"]. */
export const askedCells = (field: string, raw: unknown): Asked<string> =>
  askedTexts(field, raw, { plural: "cells", single: "a cell", example: '"Summary!B4"' });

/** The ranges asked for in `values`: a list of texts such as ["Dash!A1:C10"]. */
export const askedRanges = (raw: unknown): Asked<string> => askedTexts("values", raw, { plural: "ranges", single: "a range", example: '"Dash!A1:C10"' });

/** What is wrong with each field of one goal seek entry; none when it can be run. */
function goalSeekFieldProblems(entry: Record<string, unknown>): string[] {
  const text = (key: string): string[] => (typeof entry[key] === "string" ? [] : [`"${key}" is ${describeValue(entry[key])}, not a cell name`]);
  const value = entry["value"];
  const number = typeof value === "number" && Number.isFinite(value) ? [] : [`"value" is ${describeValue(value)}, not a finite number`];
  return [...text("cell"), ...number, ...text("changing")];
}

/** The line for one goal seek entry that cannot be run, or null when it can. */
function goalSeekEntryProblem(entry: unknown, index: number): string | null {
  if (!isRecord(entry)) return `goalSeek entry ${index + 1} is ${describeValue(entry)}, not an object such as ${GOAL_SEEK_SHAPE}.`;
  const problems = goalSeekFieldProblems(entry);
  return problems.length === 0 ? null : `goalSeek entry ${index + 1}: ${problems.join("; ")}.`;
}

const isGoalSeekRequest = (entry: unknown): entry is GoalSeekRequest => isRecord(entry) && goalSeekFieldProblems(entry).length === 0;

/** The goal seeks asked for: a list of { cell, value, changing }. */
export function askedGoalSeeks(raw: unknown): Asked<GoalSeekRequest> {
  if (isAbsent(raw)) return { requests: [], problems: [] };
  if (!Array.isArray(raw)) return { requests: [], problems: [`goalSeek must be a list such as [${GOAL_SEEK_SHAPE}], not ${describeValue(raw)}.`] };
  const entries = entriesOf(raw);
  const problems = entries.flatMap((entry, index) => goalSeekEntryProblem(entry, index) ?? []);
  return { requests: entries.filter(isGoalSeekRequest), problems };
}

const SENSITIVITY_SHAPE = '{ "cells": ["Model!C1"], "inputs": [{ "cell": "Inputs!B1", "values": [0.04, 0.05] }] }';

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** A value a data table writes into its input cell: a finite number, a logical, or text that would not be read as a formula. */
const isInputValue = (value: unknown): value is SpreadsheetCellValue =>
  isFiniteNumber(value) || typeof value === "boolean" || (typeof value === "string" && !value.startsWith("="));

/** What is wrong with one input of a data table; none when it can be run. */
function sensitivityInputProblems(input: unknown, index: number): string[] {
  if (!isRecord(input)) return [`input ${index + 1} is ${describeValue(input)}, not an object such as { "cell": "Inputs!B1", "values": [0.04] }`];
  const cell = typeof input["cell"] === "string" ? [] : [`input ${index + 1}'s "cell" is ${describeValue(input["cell"])}, not a cell name`];
  const values = input["values"];
  const listed = Array.isArray(values) && entriesOf(values).every(isInputValue);
  return listed
    ? cell
    : [...cell, `input ${index + 1}'s "values" is ${describeValue(values)}, not a list of finite numbers, texts not starting with = and true/false`];
}

/** What is wrong with each field of one data table entry; none when it can be run. */
function sensitivityFieldProblems(entry: Record<string, unknown>): string[] {
  const [cells, inputs] = [entry["cells"], entry["inputs"]];
  const cellsListed = Array.isArray(cells) && entriesOf(cells).every((cell) => typeof cell === "string");
  const cellProblems = cellsListed ? [] : [`"cells" is ${describeValue(cells)}, not a list of cell names`];
  if (!Array.isArray(inputs)) return [...cellProblems, `"inputs" is ${describeValue(inputs)}, not a list`];
  const inputProblems = entriesOf(inputs).flatMap(sensitivityInputProblems);
  return inputProblems.length === 0 ? cellProblems : [...cellProblems, inputProblemsText(inputProblems)];
}

/** The line for one data table entry that cannot be run, or null when it can. */
function sensitivityEntryProblem(entry: unknown, index: number): string | null {
  if (!isRecord(entry)) return `sensitivity entry ${index + 1} is ${describeValue(entry)}, not an object such as ${SENSITIVITY_SHAPE}.`;
  const problems = sensitivityFieldProblems(entry);
  return problems.length === 0 ? null : `sensitivity entry ${index + 1}: ${problems.join("; ")}.`;
}

/** An input that can be run, read with only the fields a data table uses. */
const sensitivityInput = (input: unknown): SensitivityInput[] =>
  isRecord(input) && typeof input["cell"] === "string" && Array.isArray(input["values"])
    ? [{ cell: input["cell"], values: input["values"].filter(isInputValue) }]
    : [];

/** An entry that can be run, read as a request: only the fields a data table uses. */
function sensitivityRequest(entry: unknown): SensitivityRequest[] {
  if (!isRecord(entry) || sensitivityFieldProblems(entry).length > 0) return [];
  const [cells, inputs] = [entry["cells"], entry["inputs"]];
  const texts = Array.isArray(cells) ? cells.filter((cell): cell is string => typeof cell === "string") : [];
  return [{ cells: texts, inputs: Array.isArray(inputs) ? inputs.flatMap(sensitivityInput) : [] }];
}

/** The data tables asked for: a list of { cells, inputs }. */
export function askedSensitivities(raw: unknown): Asked<SensitivityRequest> {
  if (isAbsent(raw)) return { requests: [], problems: [] };
  if (!Array.isArray(raw)) return { requests: [], problems: [`sensitivity must be a list such as [${SENSITIVITY_SHAPE}], not ${describeValue(raw)}.`] };
  const entries = entriesOf(raw);
  const problems = entries.flatMap((entry, index) => sensitivityEntryProblem(entry, index) ?? []);
  return { requests: entries.flatMap(sensitivityRequest), problems };
}

const SOLVE_SHAPE = '{ "objective": "Model!D1", "goal": "max", "changing": ["Inputs!B1:B3"], "constraints": ["Model!E1 <= 100"] }';
const SOLVE_GOALS = new Set(["max", "min", "value"]);

const isTextList = (value: unknown): value is string[] => Array.isArray(value) && entriesOf(value).every((each) => typeof each === "string");
const isSolveGoal = (value: unknown): value is SolveGoal => typeof value === "string" && SOLVE_GOALS.has(value);

/** What is wrong with each field of one solve entry; none when it can be run. */
function solveFieldProblems(entry: Record<string, unknown>): string[] {
  const { objective, goal, value, changing, constraints, nonNegative, sensitivity } = entry;
  return [
    ...(typeof objective === "string" ? [] : [`"objective" is ${describeValue(objective)}, not a cell name`]),
    ...(isSolveGoal(goal) ? [] : [`"goal" is ${describeValue(goal)}, not "max", "min" or "value"`]),
    ...(value === undefined || isFiniteNumber(value) ? [] : [`"value" is ${describeValue(value)}, not a finite number`]),
    ...(isTextList(changing) ? [] : [`"changing" is ${describeValue(changing)}, not a list of cells or ranges`]),
    ...(constraints === undefined || isTextList(constraints) ? [] : [`"constraints" is ${describeValue(constraints)}, not a list of texts`]),
    ...(nonNegative === undefined || typeof nonNegative === "boolean" ? [] : [`"nonNegative" is ${describeValue(nonNegative)}, not true or false`]),
    ...(sensitivity === undefined || typeof sensitivity === "boolean" ? [] : [`"sensitivity" is ${describeValue(sensitivity)}, not true or false`]),
  ];
}

/** The line for one solve entry that cannot be run, or null when it can. */
function solveEntryProblem(entry: unknown, index: number): string | null {
  if (!isRecord(entry)) return `solve entry ${index + 1} is ${describeValue(entry)}, not an object such as ${SOLVE_SHAPE}.`;
  const problems = solveFieldProblems(entry);
  return problems.length === 0 ? null : `solve entry ${index + 1}: ${problems.join("; ")}.`;
}

/** An entry that can be run, read with only the fields a solve uses. */
function solveRequest(entry: unknown): SolveRequest[] {
  if (!isRecord(entry) || solveFieldProblems(entry).length > 0) return [];
  const { objective, goal, value, changing, constraints, nonNegative, sensitivity } = entry;
  if (typeof objective !== "string" || !isSolveGoal(goal) || !isTextList(changing)) return [];
  return [
    {
      objective,
      goal,
      changing,
      ...(isFiniteNumber(value) ? { value } : {}),
      ...(isTextList(constraints) ? { constraints } : {}),
      ...(typeof nonNegative === "boolean" ? { nonNegative } : {}),
      ...(typeof sensitivity === "boolean" ? { sensitivity } : {}),
    },
  ];
}

/** The solves asked for: a list of { objective, goal, value?, changing, constraints?, nonNegative?, sensitivity? }. */
export function askedSolves(raw: unknown): Asked<SolveRequest> {
  if (isAbsent(raw)) return { requests: [], problems: [] };
  if (!Array.isArray(raw)) return { requests: [], problems: [`solve must be a list such as [${SOLVE_SHAPE}], not ${describeValue(raw)}.`] };
  const entries = entriesOf(raw);
  const problems = entries.flatMap((entry, index) => solveEntryProblem(entry, index) ?? []);
  return { requests: entries.flatMap(solveRequest), problems };
}

/** The text a reply carries about the requests it could not read, or "" when there are none. */
export function askedProblemsNote(problems: string[]): string {
  if (problems.length === 0) return "";
  const listed = listedFewShown(
    problems,
    (line) => `- ${line}`,
    "\n",
    ASKED_PROBLEMS_LISTED,
    (more) => `\n- and ${more} more.`,
  );
  return `\nWhat was asked that could not be read, so it is not answered below:\n${listed}`;
}

const SCENARIO_SUMMARY_SHAPE = '{ "sheet": "Model", "cells": ["Model!B5"], "scenarios": { "Best case": { "B2": 0.04 } } }';

/** What is wrong with each field of one scenario summary entry; none when it can be run. */
function scenarioSummaryFieldProblems(entry: Record<string, unknown>): string[] {
  const [sheet, cells, scenarios] = [entry["sheet"], entry["cells"], entry["scenarios"]];
  const sheetProblem = typeof sheet === "string" ? [] : [`"sheet" is ${describeValue(sheet)}, not a sheet name`];
  const listed = Array.isArray(cells) && entriesOf(cells).every((cell) => typeof cell === "string");
  const named = isAbsent(scenarios) || isRecord(scenarios) ? [] : [`"scenarios" is ${describeValue(scenarios)}, not an object of names and their values`];
  return [...sheetProblem, ...(listed ? [] : [`"cells" is ${describeValue(cells)}, not a list of cell names`]), ...named];
}

/** The line for one scenario summary entry that cannot be run, or null when it can. */
function scenarioSummaryEntryProblem(entry: unknown, index: number): string | null {
  if (!isRecord(entry)) return `scenarioSummary entry ${index + 1} is ${describeValue(entry)}, not an object such as ${SCENARIO_SUMMARY_SHAPE}.`;
  const problems = scenarioSummaryFieldProblems(entry);
  return problems.length === 0 ? null : `scenarioSummary entry ${index + 1}: ${problems.join("; ")}.`;
}

/** A summary that can be run, read with only the fields it uses. */
function scenarioSummaryRequest(entry: unknown): ScenarioSummaryRequest[] {
  if (!isRecord(entry) || scenarioSummaryFieldProblems(entry).length > 0) return [];
  const [sheet, cells, scenarios] = [entry["sheet"], entry["cells"], entry["scenarios"]];
  const texts = Array.isArray(cells) ? cells.filter((cell): cell is string => typeof cell === "string") : [];
  const given = isRecord(scenarios) ? { scenarios: Object.entries(scenarios).map(([name, values]) => ({ name, values })) } : {};
  return typeof sheet === "string" ? [{ sheet, cells: texts, ...given }] : [];
}

/** The scenario summaries asked for: a list of { sheet, cells }. */
export function askedScenarioSummaries(raw: unknown): Asked<ScenarioSummaryRequest> {
  if (isAbsent(raw)) return { requests: [], problems: [] };
  if (!Array.isArray(raw))
    return { requests: [], problems: [`scenarioSummary must be a list such as [${SCENARIO_SUMMARY_SHAPE}], not ${describeValue(raw)}.`] };
  const entries = entriesOf(raw);
  const problems = entries.flatMap((entry, index) => scenarioSummaryEntryProblem(entry, index) ?? []);
  return { requests: entries.flatMap(scenarioSummaryRequest), problems };
}
