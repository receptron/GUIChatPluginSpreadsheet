/**
 * Spreadsheet Plugin Core (Framework-agnostic)
 *
 * Contains the plugin logic without UI components.
 * Can be used by any framework (Vue, React, etc.)
 */

import type { FileOps, ToolPluginCore, ToolContext, ToolResult } from "gui-chat-protocol";
import type { SpreadsheetToolData, SpreadsheetArgs, SpreadsheetDispatchArgs, SpreadsheetEditArgs, SpreadsheetSheet } from "./types";
import { TOOL_DEFINITION, SYSTEM_PROMPT } from "./definition";
import { artifactsFileOps, executeSpreadsheetDispatch, isSpreadsheetDispatchArgs } from "./dispatch";
import { spreadsheetArtifactPath } from "./paths";
import { loadCustomFunctions } from "agentcalc/internal/customFunctions";
import { calculationErrors, calculationErrorsNote } from "./calculationErrors";
import { sheetNameNote, sheetNameProblems } from "./sheetNameRules";
import { mergedCellsNote, withWorkbookMerges } from "./mergedCells";
import { sheetProblem } from "./sheetProblems";
import { withHolesAsNull } from "./sheetGuards";
import { cutText } from "./cutText";
import { listedFew, ERROR_SAMPLES } from "./listedFew";
import { explainCells, explainCellsNote } from "./explainCells";
import { helpText } from "./helpNote";
import { rangeValuesNote } from "./rangeValuesNote";
import { precedentCells, precedentCellsNote } from "./precedentCells";
import { askedTornadoes, type TornadoRequest } from "./askedTornado";
import { tornadoCells, tornadoCellsNote } from "./tornadoCells";
import { askedSimulations, type SimulationRequest } from "./askedSimulations";
import { simulationCells, simulationCellsNote } from "./simulationCells";
import { dependentCells, dependentCellsNote } from "./dependentCells";
import { goalSeekCells, goalSeekCellsNote, type GoalSeekRequest } from "./goalSeekCells";
import { sensitivityCells, sensitivityCellsNote, type SensitivityRequest } from "./sensitivityCells";
import { solveCells, solveCellsNote, type SolveRequest } from "./solveCells";
import { askedCells, askedGoalSeeks, askedProblemsNote, askedRanges, askedScenarioSummaries, askedSensitivities, askedSolves } from "./askedRequests";
import { scenarioSummaries, scenarioSummariesNote, type ScenarioSummaryRequest } from "./scenarioSummary";
import { scenarioProblems, scenarioProblemsNote } from "./scenarioProblems";
import { askedProfile, type ProfileRequest } from "./profileRequest";
import { executeData } from "./dataTool";
import { askedStructure } from "./structureRequest";
import { askedInsights } from "./insightsRequest";
import { insightsNote } from "./insightsNote";
import { sheetInsights } from "./sheetInsights";
import { workbookStructure } from "./workbookStructure";
import { workbookStructureNote } from "./workbookStructureNote";
import { askedSheets, requestedSheets, type SheetsRequest } from "./sheetsRequest";
import { workbookAuditNote } from "./workbookAudit";
import { conditionalFormatProblems, conditionalFormatProblemsNote } from "./conditionalFormatProblems";
import { brokenValidations, brokenValidationsNote, validationProblems, validationProblemsNote } from "./validationNotes";
import { protectionProblems, protectionProblemsNote } from "./protectionProblems";
import { pivotProblems, pivotProblemsNote } from "./pivotProblems";
import { pivotAnchorValues } from "./pivotAnchorValues";
import { dataTableProblems, dataTableProblemsNote } from "./dataTableProblems";
import { styleProblems, styleProblemsNote } from "./styleProblems";
import { cellNoteProblems, cellNoteProblemsNote } from "./cellNoteProblems";
import { sheetLayoutProblems, sheetLayoutProblemsNote } from "./sheetLayoutProblems";
import { dataProfile } from "./dataProfile";
import { dataProfileNote } from "./dataProfileNote";
import { calculatedWorkbook } from "./workbookCells";
import { nameListing, nameListingNote } from "./definedNameNotes";
import { contentVersion } from "./contentVersion";
import { executeSpreadsheetEdit } from "./editExecution";
import { tableListing, tableListingNote } from "./tableNotes";
import { openedWorkbook, withOpenedSheets } from "./xlsxImport";
import { sheetsFromCsv } from "./csvImport";
import { sheetsFromJson } from "./jsonImport";
import { sheetsFromParquet } from "./parquetImport";
import { filterViewNote } from "./filterViewNote";
import { calculatedShownTexts, calculatedSpills, calculatedValues } from "./shownTexts";
import { csvFormatOfChange, givenSettingsChange, withSettingsChange } from "./workbookSettingsCall";
import type { CustomFunctionSet } from "agentcalc/internal/customFunctions";
import { exportRequests, type ExportRequest } from "./exportRequest";
import { exportTargets } from "./exportTargets";
import { madeExports, writtenMadeExports } from "./exportFiles";

// Re-export for convenience
export { TOOL_NAME, TOOL_DEFINITION, SYSTEM_PROMPT } from "./definition";

// ============================================================================
// Execute Function
// ============================================================================

function parseSheets(sheets: SpreadsheetArgs["sheets"] | string): SpreadsheetArgs["sheets"] {
  // Handle case where LLM accidentally stringifies the sheets array
  if (typeof sheets !== "string") return sheets;
  try {
    const parsed: SpreadsheetArgs["sheets"] = JSON.parse(sheets);
    console.warn("Sheets was provided as a string and has been parsed to an array");
    return parsed;
  } catch (error) {
    throw new Error(`Invalid sheets format: sheets must be an array, not a string. Parse error: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    });
  }
}

function validateSheets(sheets: unknown): asserts sheets is SpreadsheetSheet[] {
  if (!Array.isArray(sheets) || sheets.length === 0) {
    throw new Error("At least one sheet is required. Sheets must be an array of sheet objects, or xlsx must name an Excel file to open.");
  }
  const problems = withHolesAsNull(sheets)
    .map(sheetProblem)
    .filter((problem): problem is string => problem !== null);
  if (problems.length > 0) {
    throw new Error(
      `Invalid sheets: ${listedFew(problems, "; ")}. Each sheet is { name, data }, where data is an array of rows and each row an array of cells.`,
    );
  }
}

/** What an agent asked about: cells to explain, cells to list the dependents and precedents of, goal seeks, data tables, scenario summaries, solves, tornadoes, simulations, and sheets to profile or audit. */
interface AskedCells {
  explain: string[];
  /** Ranges whose calculated values to give. */
  values: string[];
  dependents: string[];
  precedents: string[];
  goalSeek: GoalSeekRequest[];
  sensitivity: SensitivityRequest[];
  scenarioSummary: ScenarioSummaryRequest[];
  solve: SolveRequest[];
  tornado: TornadoRequest[];
  simulate: SimulationRequest[];
  profile: ProfileRequest;
  /** Sheets to audit by Excel's error-checking rules; null for the always-on note alone. */
  audit: SheetsRequest;
  /** Sheets whose structure to give; null for none. */
  structure: SheetsRequest;
  /** Sheets whose insights to give; null for none. */
  insights: SheetsRequest;
  /** The guidance asked for, or "" for none. */
  help: string;
  /** A line for each part of what was asked that could not be read. */
  problems: string[];
}

/** What an agent asked about, with a line for each part that could not be read. */
function askedOf(args: Omit<SpreadsheetArgs, "title" | "sheets">): AskedCells {
  const [explain, dependents, goalSeek] = [askedCells("explain", args.explain), askedCells("dependents", args.dependents), askedGoalSeeks(args.goalSeek)];
  const [sensitivity, solve, profile] = [askedSensitivities(args.sensitivity), askedSolves(args.solve), askedProfile(args.profile)];
  const [scenarioSummary, precedents] = [askedScenarioSummaries(args.scenarioSummary), askedCells("precedents", args.precedents)];
  const [tornado, audit, structure] = [askedTornadoes(args.tornado), askedSheets("audit", args.audit), askedStructure(args.structure)];
  const [simulate, insights, values] = [askedSimulations(args.simulate), askedInsights(args.insights), askedRanges(args.values)];
  const problems = [explain, values, dependents, precedents, goalSeek, sensitivity, scenarioSummary, solve, tornado, simulate]
    .flatMap((asked) => asked.problems)
    .concat(profile.problems, audit.problems, structure.problems, insights.problems);
  return {
    explain: explain.requests,
    values: values.requests,
    dependents: dependents.requests,
    precedents: precedents.requests,
    goalSeek: goalSeek.requests,
    sensitivity: sensitivity.requests,
    scenarioSummary: scenarioSummary.requests,
    solve: solve.requests,
    tornado: tornado.requests,
    simulate: simulate.requests,
    profile: profile.request,
    audit: audit.request,
    structure: structure.request,
    insights: insights.request,
    help: helpText(args.help),
    problems,
  };
}

/** The structure of the sheets asked for, or "" when none was asked for. */
function structureNote(sheets: SpreadsheetSheet[], request: SheetsRequest, functions: CustomFunctionSet): string {
  if (request === null) return "";
  const workbook = calculatedWorkbook(sheets, functions);
  const { indices, unknownSheets } = requestedSheets(workbook, request);
  return workbookStructureNote(workbook, indices.length === 0 ? null : workbookStructure(workbook, indices), unknownSheets);
}

/** The insights of the sheets asked for, or "" when none were asked for. */
function sheetInsightsNote(sheets: SpreadsheetSheet[], request: SheetsRequest, functions: CustomFunctionSet): string {
  if (request === null) return "";
  const workbook = calculatedWorkbook(sheets, functions);
  const { indices, unknownSheets } = requestedSheets(workbook, request);
  return insightsNote(
    workbook,
    indices.map((sheet) => sheetInsights(workbook, sheet)),
    unknownSheets,
  );
}

/** The data profile of the sheets asked for, or "" when none was asked for. */
function profileNote(sheets: SpreadsheetSheet[], request: ProfileRequest, functions: CustomFunctionSet): string {
  return request === null ? "" : dataProfileNote(dataProfile(calculatedWorkbook(sheets, functions), request));
}

/** What the agent is told about the workbook it made, so it can fix it before the user sees it:
 *  functions it defined that cannot be used (their calls show #NAME?), and formula cells that
 *  calculate to an error; for the cells it asked about, why they have their values and which
 *  cells read them; the values its goal seeks found; its data tables and scenario summaries; and what its solves found. The workbook holds formulas, not results, so there is no other way to know. */
async function workbookNotes(sheets: SpreadsheetSheet[], asked: AskedCells): Promise<string> {
  const functions = await loadCustomFunctions(sheets);
  try {
    const problems =
      functions.problems.length === 0
        ? ""
        : ` These functions could not be used and calls to them show #NAME?: ${functions.problems
            .slice(0, ERROR_SAMPLES)
            .map(({ name, reason }) => `${cutText(name)} (${reason})`)
            .join("; ")}.`;
    const sheetNames = sheetNameNote(sheetNameProblems(sheets.map((sheet) => sheet.name)));
    const names = nameListingNote(nameListing(sheets));
    const tables = tableListingNote(tableListing(sheets));
    const errors = calculationErrorsNote(calculationErrors(sheets, functions)) + workbookAuditNote(sheets, asked.audit, functions);
    const explained = explainCellsNote(explainCells(sheets, asked.explain, functions)) + rangeValuesNote(sheets, asked.values, functions);
    const dependents = dependentCellsNote(dependentCells(sheets, asked.dependents, functions));
    const precedents = precedentCellsNote(precedentCells(sheets, asked.precedents, functions));
    const unread = askedProblemsNote(asked.problems);
    const goalSeeks = goalSeekCellsNote(goalSeekCells(sheets, asked.goalSeek, functions));
    const dataTables = sensitivityCellsNote(sensitivityCells(sheets, asked.sensitivity, functions));
    const scenarios = scenarioSummariesNote(scenarioSummaries(sheets, asked.scenarioSummary, functions));
    const solves = solveCellsNote(solveCells(sheets, asked.solve, functions));
    const tornadoes = tornadoCellsNote(tornadoCells(sheets, asked.tornado, functions));
    const simulations = simulationCellsNote(simulationCells(sheets, asked.simulate, functions));
    const styles =
      styleProblemsNote(styleProblems(sheets)) +
      conditionalFormatProblemsNote(conditionalFormatProblems(sheets)) +
      cellNoteProblemsNote(cellNoteProblems(sheets)) +
      sheetLayoutProblemsNote(sheetLayoutProblems(sheets)) +
      protectionProblemsNote(protectionProblems(sheets)) +
      pivotProblemsNote(pivotProblems(sheets, pivotAnchorValues(sheets, functions))) +
      dataTableProblemsNote(dataTableProblems(sheets)) +
      scenarioProblemsNote(scenarioProblems(sheets));
    const views = filterViewNote(
      sheets,
      (index) => calculatedShownTexts(sheets, index, functions),
      (index) => calculatedValues(sheets, index, functions),
      (index) => calculatedSpills(sheets, index, functions),
    );
    const validations = validationProblemsNote(validationProblems(sheets)) + brokenValidationsNote(brokenValidations(sheets, functions));
    return (
      sheetNames +
      problems +
      names +
      tables +
      errors +
      styles +
      views +
      validations +
      unread +
      explained +
      dependents +
      precedents +
      goalSeeks +
      dataTables +
      scenarios +
      solves +
      tornadoes +
      simulations +
      profileNote(sheets, asked.profile, functions) +
      structureNote(sheets, asked.structure, functions) +
      sheetInsightsNote(sheets, asked.insights, functions) +
      (asked.help && `\n\n${asked.help}`)
    );
  } finally {
    functions.dispose();
  }
}

/** The files a call's `export` asks for, read before anything else so a wrong entry writes nothing; a host without
 *  `files.artifacts` cannot write them. */
function askedExports(raw: unknown, artifacts: FileOps | null): ExportRequest[] {
  const requests = exportRequests(raw);
  if (requests.length > 0 && !artifacts) throw new Error("This host does not provide files.artifacts, so export cannot write files.");
  return requests;
}

const sheetNamesOf = (sheets: readonly SpreadsheetSheet[]): string[] => sheets.map((sheet) => sheet.name);

const WORKBOOK_FIELDS = ["sheets", "xlsx", "path", "edits"] as const;

const HELP_INSTRUCTIONS = "No spreadsheet was made: this is guidance for you. Use it to make or edit the workbook the user asked for.";

/** Whether a call asks for guidance alone, naming no workbook to make or change. */
const isHelpOnly = (args: SpreadsheetArgs | SpreadsheetEditArgs): boolean =>
  args.help !== undefined && args.help !== null && !WORKBOOK_FIELDS.some((field) => Object.hasOwn(args, field));

/** Whether a call asks for `data`: every entry point answers it alone, before anything else. */
const hasData = (args: object): args is { data: unknown } => "data" in args && args.data !== undefined;

/**
 * Create a spreadsheet. With the host's `files.artifacts`, the workbook is
 * saved and `data.sheets` carries its path; without it, the workbook itself.
 * A call that gives `help` and no workbook is answered with the guidance alone, without `data`.
 */
export const executeSpreadsheet = async (context: ToolContext, args: SpreadsheetArgs): Promise<ToolResult<SpreadsheetToolData, never>> => {
  if (hasData(args)) return executeDataCall(context, args);
  const { title } = args;
  if (isHelpOnly(args)) return { message: helpText(args.help), instructions: HELP_INSTRUCTIONS };
  const settingsChange = givenSettingsChange(args.settings);
  const artifacts = artifactsFileOps(context);
  const exports = askedExports(args.export, artifacts);
  const opened = await openedWorkbook(args.xlsx, artifacts);
  const given = withOpenedSheets(opened.sheets, parseSheets(args.sheets));
  const { sheets: fromParquet, note: parquetNote } = await sheetsFromParquet(Array.isArray(given) ? given : [], artifacts);
  const { sheets: fromJson, note: jsonNote } = await sheetsFromJson(fromParquet, artifacts);
  const { sheets: loaded, note: csvNote } = await sheetsFromCsv(fromJson, artifacts, csvFormatOfChange(settingsChange));
  validateSheets(loaded);
  const { sheets: merged, reports: merges } = withWorkbookMerges(loaded);
  const { sheets, note: settingsNote } = withSettingsChange(merged, settingsChange);
  const targets = exportTargets(exports, sheetNamesOf(sheets));

  const instructions = "Acknowledge that the spreadsheet has been created and is displayed to the user.";
  const functionNote = opened.note + parquetNote + jsonNote + csvNote + mergedCellsNote(merges) + settingsNote + (await workbookNotes(sheets, askedOf(args)));
  if (!artifacts) {
    return { message: `Created spreadsheet: ${title}${functionNote}`, title, data: { sheets }, instructions };
  }
  const made = await madeExports(sheets, targets);
  const { relPath, filePath } = spreadsheetArtifactPath();
  const text = JSON.stringify(sheets);
  await artifacts.write(relPath, text);
  const exported = await writtenMadeExports(artifacts, made);
  return {
    message: `Created spreadsheet: ${title}. Saved to ${filePath} (version ${await contentVersion(text)}); the user can edit cells there, so read that file for the current values. To change it, send edits with this path rather than the whole workbook again.${functionNote}${exported}`,
    title,
    data: { sheets: filePath },
    instructions,
  };
};

const isEditArgs = (args: SpreadsheetArgs | SpreadsheetEditArgs): args is SpreadsheetEditArgs => "path" in args || "edits" in args;

/**
 * Edit the workbook saved at `args.path` in place: only the cells and sheets that change, checked
 * as a create is and recalculated, the reply saying what changed and what it moved.
 */
export const executeSpreadsheetEditCall = async (context: ToolContext, args: SpreadsheetEditArgs): Promise<ToolResult<SpreadsheetToolData, never>> => {
  if (hasData(args)) return executeDataCall(context, args);
  if (Object.hasOwn(args, "sheets") || Object.hasOwn(args, "xlsx"))
    throw new Error("Give either sheets or xlsx, for a new workbook, or path and edits, to change a saved one; not both.");
  const artifacts = artifactsFileOps(context);
  if (!artifacts)
    throw new Error("This host does not provide files.artifacts, so a saved workbook cannot be edited: send the whole workbook in sheets instead.");
  const exports = askedExports(args.export, artifacts);
  return executeSpreadsheetEdit(artifacts, args, {
    // The files to write must name the edited workbook's sheets before the edit is written.
    validate: (sheets) => {
      validateSheets(sheets);
      exportTargets(exports, sheetNamesOf(sheets));
    },
    notes: (sheets) => workbookNotes(sheets, askedOf(args)),
    exports: async (sheets) => {
      const made = await madeExports(sheets, exportTargets(exports, sheetNamesOf(sheets)));
      return () => writtenMadeExports(artifacts, made);
    },
  });
};

/** A `data` call: answered alone, as `help` is, so it names no workbook to make, change, load or save. */
async function executeDataCall(context: ToolContext, args: object & { data?: unknown }): Promise<ToolResult<SpreadsheetToolData, never>> {
  const workbook = [...WORKBOOK_FIELDS, "kind"].filter((field) => Object.hasOwn(args, field));
  if (workbook.length > 0) throw new Error(`data is answered alone: call again without ${workbook.join(", ")}`);
  return executeData(args.data, artifactsFileOps(context));
}

/** The tool call creates or edits; the View's `dispatch` (which some hosts route to
 *  this same `execute`) loads and saves. */
async function execute(
  context: ToolContext,
  args: SpreadsheetArgs | SpreadsheetEditArgs | SpreadsheetDispatchArgs,
): Promise<ToolResult<SpreadsheetToolData, never>> {
  if (hasData(args)) return executeDataCall(context, args);
  if (!("kind" in args)) return isEditArgs(args) ? executeSpreadsheetEditCall(context, args) : executeSpreadsheet(context, args);
  const artifacts = artifactsFileOps(context);
  if (!artifacts) throw new Error("This host does not provide files.artifacts, so spreadsheets cannot be loaded or saved");
  if (!isSpreadsheetDispatchArgs(args)) throw new Error("Invalid spreadsheet dispatch");
  return executeSpreadsheetDispatch(artifacts, args);
}

// ============================================================================
// Core Plugin (without UI components)
// ============================================================================

/** The plugin without UI components: its tool definition, system prompt and `execute`, for any framework. */
export const pluginCore: ToolPluginCore<SpreadsheetToolData, never, SpreadsheetArgs | SpreadsheetEditArgs | SpreadsheetDispatchArgs> = {
  toolDefinition: TOOL_DEFINITION,
  execute,
  generatingMessage: "Creating spreadsheet...",
  waitingMessage: "Tell the user that the spreadsheet was created and will be presented shortly.",
  isEnabled: () => true,
  systemPrompt: SYSTEM_PROMPT,
};
