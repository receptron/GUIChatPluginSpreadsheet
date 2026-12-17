// The workbook downloaded as an Excel file: each sheet's values typed, formulas Excel reads kept
// with their answers, and each number in the format the card shows it in (xlsxCells.ts).

import * as XLSX from "xlsx";
import type { SpreadsheetSheet } from "../core/types";
import { calculateSheet, normalizeData, type SheetData } from "agentcalc/internal/index";
import { engineSheetsOf } from "../core/engineSheets";
import { calculateWith, type CustomFunctionSet } from "agentcalc/internal/customFunctions";
import { errorMessage as formatErrorMessage } from "agentcalc/internal/guards";
import { xlsxCells, type SheetForExport } from "./xlsxCells";
import { writtenNames } from "./xlsxNames";
import { readCellStyle, type CellStyle } from "../core/cellStyle";
import { isRecord } from "agentcalc/internal/guards";
import { withCellStylesXml, type SheetStyles } from "./xlsxStyles";
import { plainTextOf, sheetRunsXml, withRunsXml, type InlineCell } from "./xlsxRuns";
import { codedTextCells, readsAsCode } from "./xlsxCodedText";
import { rewrittenPackage } from "./xlsxPackage";
import { withMerges } from "./worksheetMerges";
import { readConditionalFormats, type ConditionalFormat } from "../core/conditionalFormat";
import { withConditionalFormatsXml } from "./xlsxConditionalFormats";
import { withIterationCalcPr } from "./xlsxCalcPr";
import { workbookIterationSettings, type IterationSettings } from "agentcalc/internal/iterationSettings";
import type { ViewColumnFilter } from "../core/viewColumnFilter";
import { shownTexts } from "../core/shownTexts";
import { filtersInForm } from "../core/filterTextForms";
import { autoFilterOf, filterBesideTables, sheetsAsWritten, withAutoFilter, withFilterColumnsXml, type SheetAutoFilter } from "./xlsxAutoFilter";
import { lastColOf, tableSetOf, type Table } from "agentcalc/internal/tables";
import { cellsWithTablesWritten } from "agentcalc/internal/structuredReferences";
import { withNotes } from "./xlsxNotes";
import { readCellNotes } from "../core/cellNotes";
import { readValidations, type DataValidation } from "../core/dataValidation";
import { withValidationsXml } from "./xlsxValidations";
import { readSheetLayout, type SheetLayout } from "../core/sheetLayout";
import { columnInfos, withFrozenPane } from "./xlsxSheetLayout";
import { rowLayout, defaultRowSpan, withDefaultRow } from "./xlsxDefaultRow";
import { hasOutline, withOutline } from "./xlsxOutline";
import { writtenHiddenCodes } from "../core/sheetVisibility";
import { withDataTablesXml } from "./xlsxDataTables";
import { withScenariosXml } from "./xlsxScenarios";
import { readScenarios, type Scenario } from "../core/scenarios";
import type { DataTable } from "agentcalc/internal/dataTables";
import { sheetProtect, withUnlocked } from "./xlsxProtection";
import { allowedActionsOf, protectionOf } from "../core/sheetProtection";
import { tableArea, tablePartXml, totalsCells, withTableHeaders, type CellArea } from "./xlsxTables";
import { keptTableFormulas } from "./xlsxTableFormulas";
import { withoutTableNames } from "./xlsxTableNames";
import { tablePartsPatch, type SheetTableParts } from "./xlsxTableParts";
import { slicerPartsPatch, type SheetSlicers } from "./xlsxSlicers";
import { slicerPlan } from "../core/slicerExport";
import { pivotPartsPatch, type SheetPivots } from "./xlsxPivotTables";
import { sheetPivots } from "./xlsxPivotSheets";
import { drawnTables, obstaclesOn, writtenTables } from "../core/writtenTables";

const STYLES_PATH = "xl/styles.xml";
const WORKBOOK_PATH = "xl/workbook.xml";

export interface DownloadOptions {
  customFunctions: CustomFunctionSet;
  preferDDMMYYYY: boolean;
  /** Each sheet's active filter, by sheet position, in the workbook's form (filterTextForms.ts), written as its autoFilter (xlsxAutoFilter.ts). */
  filters?: readonly (readonly ViewColumnFilter[])[];
}

const filtersAt = (options: DownloadOptions, index: number): readonly ViewColumnFilter[] => options.filters?.[index] ?? [];

/** One sheet calculated twice, without and with display formatting, beside what it stores, a formula's structured
 *  references written as the A1 references they stand for (a file carrying the tables keeps them: xlsxTableFormulas.ts). */
export function sheetForExport(sheet: SheetData, sheets: SheetData[], options: DownloadOptions): SheetForExport {
  const { customFunctions } = options;
  // The workbook's own date order, when it sets one, reads its dates as the calculation does.
  const preferDDMMYYYY = sheet.preferDDMMYYYY ?? options.preferDDMMYYYY;
  const calculate = (skipFormatting: boolean) => calculateWith(customFunctions, () => calculateSheet(sheet, sheets, { skipFormatting, preferDDMMYYYY }));
  const raw = calculate(true);
  const stored = cellsWithTablesWritten(sheet.data, sheet.name, tableSetOf(sheets).tables);
  const exported = { stored, values: raw.data, shown: calculate(false).data, spills: raw.spills ?? [], preferDDMMYYYY };
  return sheet.arrayFormulas === undefined ? exported : { ...exported, arrayFormulas: sheet.arrayFormulas };
}

/** `sheet`'s text as the download writes it, with dates in `preferDDMMYYYY`'s order. */
const textsOf = (sheet: SheetData, sheets: SheetData[], customFunctions: CustomFunctionSet, preferDDMMYYYY: boolean): string[][] =>
  shownTexts(calculateWith(customFunctions, () => calculateSheet(sheet, sheets, { preferDDMMYYYY }).data));

/** `options` with each filter's texts as the file shows its cells: a day-first download shows dates day-first. */
function withFiltersShown(sheets: SpreadsheetSheet[], options: DownloadOptions): DownloadOptions {
  if (!options.preferDDMMYYYY || options.filters === undefined) return options;
  const engineSheets = engineSheetsOf(sheets);
  const filters = engineSheets.map((sheet, index) => {
    const kept = filtersAt(options, index);
    if (kept.length === 0) return kept;
    return filtersInForm(kept, textsOf(sheet, engineSheets, options.customFunctions, false), textsOf(sheet, engineSheets, options.customFunctions, true));
  });
  return { ...options, filters };
}

/** A worksheet's column widths, row heights and hidden flags, past its used range too (xlsxSheetLayout.ts); a span that is most
 *  of the sheet is left to its default row (xlsxDefaultRow.ts). */
function layoutEntries(layout: SheetLayout): Pick<XLSX.WorkSheet, "!cols" | "!rows"> {
  const [cols, rows] = [columnInfos(layout.columns), rowLayout(layout.rows).rows];
  return { ...(cols.length === 0 ? {} : { "!cols": cols }), ...(rows.length === 0 ? {} : { "!rows": rows }) };
}

/** A SheetJS workbook ready to write, with the tables it carries as table parts and the filter columns each sheet's
 *  AutoFilter lists, each sheet's in sheet order. */
interface ExcelWorkbook {
  workbook: XLSX.WorkBook;
  tables: Table[][];
  filters: (readonly ViewColumnFilter[])[];
  pivots: SheetPivots[];
}

/** A sheet's active filter as the file can hold it beside the tables written on it (xlsxAutoFilter.ts). */
const writtenFilter = (exported: SheetForExport, filters: readonly ViewColumnFilter[], tables: readonly Table[]): SheetAutoFilter | null =>
  filterBesideTables(autoFilterOf(shownTexts(exported.shown), filters, exported.values), tables.map(tableArea));

/** One sheet as a worksheet: its cells, its written tables' header cells, notes (xlsxNotes.ts), layout, protection, merges and filter. */
function worksheetOf(sheet: SpreadsheetSheet | undefined, exported: SheetForExport, tables: readonly Table[], filter: SheetAutoFilter | null): XLSX.WorkSheet {
  const { cells, range } = xlsxCells(exported);
  const noted = withNotes(withTableHeaders({ ...cells, "!ref": range ?? "A1" }, tables), readCellNotes(sheet?.notes).notes);
  const layout = layoutEntries(readSheetLayout(sheet ?? {}).layout);
  const protect = protectionOf(sheet) === null ? {} : { "!protect": sheetProtect(allowedActionsOf(sheet)) };
  const worksheet = withMerges({ ...noted, ...layout, ...protect }, sheet?.merges);
  return filter === null ? worksheet : withAutoFilter(worksheet, filter);
}

/** What a table on each sheet must not meet to be written (writtenTables.ts), the spills as `exports` calculated them. */
function obstaclesOf(sheets: SpreadsheetSheet[], exports: readonly SheetForExport[]): CellArea[][] {
  const dataTables = drawnTables(sheets);
  return sheets.map((sheet, index) =>
    obstaclesOn(
      sheet,
      (exports[index]?.spills ?? []).map((spill) => spill.area),
      dataTables[index] ?? [],
    ),
  );
}

/** Each sheet calculated for the file, beside the tables and the filter written on it. */
interface SheetsForExport {
  engineSheets: SheetData[];
  exports: SheetForExport[];
  tables: Table[][];
  filters: (SheetAutoFilter | null)[];
}

/** `sheets` calculated for the file: a filter matches the texts calculated with no row filtered, and the answers
 *  written are calculated with the rows the written filters hide left out (sheetsAsWritten). */
function sheetsForExport(sheets: SpreadsheetSheet[], options: DownloadOptions, withTables: boolean): SheetsForExport {
  const unfiltered: SheetData[] = engineSheetsOf(sheets);
  const unfilteredExports = unfiltered.map((sheet) => sheetForExport(sheet, unfiltered, options));
  const tables = withTables ? writtenTables(unfiltered, obstaclesOf(sheets, unfilteredExports)) : unfiltered.map((): Table[] => []);
  const filters = unfilteredExports.map((exported, index) => writtenFilter(exported, filtersAt(options, index), tables[index] ?? []));
  const engineSheets = sheetsAsWritten(unfiltered, filters);
  const filtered = engineSheets.some((sheet, index) => sheet !== unfiltered[index]);
  const exports = filtered ? engineSheets.map((sheet) => sheetForExport(sheet, engineSheets, options)) : unfilteredExports;
  return { engineSheets, exports, tables, filters };
}

/** `sheets` as a SheetJS workbook, with the defined names Excel reads as this engine does (xlsxNames.ts), and with their
 *  tables when `withTables` (written as table parts by xlsxBytes alone). */
function excelWorkbook(sheets: SpreadsheetSheet[], options: DownloadOptions, withTables: boolean): ExcelWorkbook {
  const workbook = XLSX.utils.book_new();
  const { engineSheets, exports, tables, filters } = sheetsForExport(sheets, options, withTables);
  const written = new Set(tables.flat().map((table) => table.name.toUpperCase()));
  const { names, seen, lambdas } = withoutTableNames(writtenNames(engineSheets), written);
  const all = tableSetOf(engineSheets).tables;
  engineSheets.forEach((sheet, index) => {
    const exported = exports[index];
    if (exported === undefined) return;
    const [definedNames, lambdaArities] = [seen[index], lambdas[index]];
    const tableFormulas = keptTableFormulas(sheet.data, sheet.name, { tables: all, written, definedNames, lambdaArities });
    const worksheet = worksheetOf(sheets[index], { ...exported, definedNames, lambdaArities, tableFormulas }, tables[index] ?? [], filters[index] ?? null);
    XLSX.utils.book_append_sheet(workbook, worksheet, sheet.name);
  });
  if (names.length > 0) workbook.Workbook = { ...workbook.Workbook, Names: names };
  const hiddenCodes = writtenHiddenCodes(sheets);
  if (hiddenCodes.some((code) => code > 0)) workbook.Workbook = { ...workbook.Workbook, Sheets: hiddenCodes.map((Hidden) => ({ Hidden })) };
  return { workbook, tables, filters: filters.map((filter) => filter?.filters ?? []), pivots: sheetPivots(engineSheets, exports) };
}

/** `sheets` as a SheetJS workbook ready to write, with its defined names and active filters, carrying no tables: a structured reference is written as its A1 reference. */
export const workbookForExcel = (sheets: SpreadsheetSheet[], options: DownloadOptions): XLSX.WorkBook =>
  excelWorkbook(sheets, withFiltersShown(sheets, options), false).workbook;

/** A file name's stem from `title`: letters and digits kept, lowercased, anything else `_`; "spreadsheet" without one. */
export const fileStem = (title: string | undefined): string => (title ? title.replace(/[^a-z0-9]/gi, "_").toLowerCase() : "spreadsheet");

/** Each styled or unlocked cell of `sheet` by A1 address, and those of them `worksheet` leaves blank. */
function stylesOf(sheet: SpreadsheetSheet | undefined, worksheet: XLSX.WorkSheet | undefined): SheetStyles {
  const stored = normalizeData(sheet?.data);
  const styled = new Map<string, CellStyle>();
  stored.forEach((row, r) =>
    (Array.isArray(row) ? row : []).forEach((cell: unknown, c) => {
      const style = isRecord(cell) ? readCellStyle(cell["s"]).style : null;
      if (style) styled.set(XLSX.utils.encode_cell({ r, c }), style);
    }),
  );
  const looks = withUnlocked(styled, protectionOf(sheet));
  // A stub carrying only a note (xlsxNotes.ts) has no value either.
  const isBlank = (ref: string): boolean => worksheet?.[ref] === undefined || worksheet[ref].t === "z";
  return { styled: looks, blanks: new Set([...looks.keys()].filter(isBlank)) };
}

/** `worksheet` with a placeholder in each styled blank, which the style patch empties, and its range grown to hold them; a blank's note stays on it. */
function withPlaceholders(worksheet: XLSX.WorkSheet, blanks: ReadonlySet<string>): XLSX.WorkSheet {
  const range = XLSX.utils.decode_range(worksheet["!ref"] ?? "A1");
  blanks.forEach((ref) => {
    const { r, c } = XLSX.utils.decode_cell(ref);
    range.e = { r: Math.max(range.e.r, r), c: Math.max(range.e.c, c) };
  });
  const placeholders = Object.fromEntries([...blanks].map((ref) => [ref, { ...worksheet[ref], t: "n", v: 0 }]));
  return { ...worksheet, ...placeholders, "!ref": XLSX.utils.encode_range(range) };
}

/** `worksheet` with an empty text in each table's first result cell it leaves blank, for the data-table formula to stand in. */
function withTableAnchors(worksheet: XLSX.WorkSheet, tables: readonly DataTable[]): XLSX.WorkSheet {
  const range = XLSX.utils.decode_range(worksheet["!ref"] ?? "A1");
  const anchors = tables
    .map((table) => ({ r: table.block.top + 1, c: table.block.left + 1 }))
    .filter((cell) => worksheet[XLSX.utils.encode_cell(cell)] === undefined);
  anchors.forEach(({ r, c }) => {
    range.e = { r: Math.max(range.e.r, r), c: Math.max(range.e.c, c) };
  });
  const cells = Object.fromEntries(anchors.map((cell) => [XLSX.utils.encode_cell(cell), { t: "s", v: "" }]));
  return { ...worksheet, ...cells, "!ref": XLSX.utils.encode_range(range) };
}

/** Each sheet's written tables as table parts, numbered through the workbook, each with its totals cells as written. */
function tableParts(workbook: XLSX.WorkBook, tables: readonly (readonly Table[])[]): SheetTableParts[] {
  const firstIds = tables.map((_, index) => tables.slice(0, index).reduce((count, sheetTables) => count + sheetTables.length, 1));
  return tables.map((sheetTables, sheetIndex) => {
    const worksheet = workbook.Sheets[workbook.SheetNames[sheetIndex] ?? ""] ?? {};
    const parts = sheetTables.map((table, offset) => {
      const id = (firstIds[sheetIndex] ?? 1) + offset;
      return { id, xml: tablePartXml(table, id, totalsCells(worksheet, table)) };
    });
    return { sheetIndex, parts };
  });
}

/** A SheetJS workbook as the bytes of an .xlsx file. */
function writtenBytes(workbook: XLSX.WorkBook): Uint8Array {
  const written: unknown = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  return written instanceof ArrayBuffer ? new Uint8Array(written) : new Uint8Array();
}

/** `sheets` written as .xlsx bytes, each cell in its style and unlocked or not (xlsxStyles.ts), each sheet's conditional formats (xlsxConditionalFormats.ts), data validation (xlsxValidations.ts), data tables (xlsxDataTables.ts), scenarios (xlsxScenarios.ts), frozen panes (xlsxSheetLayout.ts), default rows (xlsxDefaultRow.ts), tables (xlsxTables.ts) and their slicers (xlsxSlicers.ts). */
export function xlsxBytes(sheets: SpreadsheetSheet[], kept: DownloadOptions): Uint8Array {
  const { workbook, tables: excelTables, filters, pivots } = excelWorkbook(sheets, withFiltersShown(sheets, kept), true);
  const parts = tableParts(workbook, excelTables);
  const tables = drawnTables(sheets);
  const styles = workbook.SheetNames.map((name, index) => stylesOf(sheets[index], workbook.Sheets[name]));
  withBlanksPlaced(workbook, styles, tables);
  const runs = sheets.map((sheet, index) => runsOf(sheet, workbook.Sheets[workbook.SheetNames[index] ?? ""]));
  const patches = markupPatches(sheets, { excelTables, parts, styles, tables, filters, pivots, runs });
  return rewrittenPackage(writtenBytes(workbook), (read) => chainedPatches(read, patches));
}

/** What the written workbook holds beyond SheetJS's own parts, as the Download patches it in. */
interface WrittenExtras {
  excelTables: ExcelWorkbook["tables"];
  parts: ReturnType<typeof tableParts>;
  styles: readonly SheetStyles[];
  tables: readonly (readonly DataTable[])[];
  filters: ExcelWorkbook["filters"];
  pivots: ExcelWorkbook["pivots"];
  runs: readonly ReadonlyMap<string, InlineCell>[];
}

/** The patches that write `extras` into the package, in the order each reads what the ones before it wrote. */
function markupPatches(sheets: SpreadsheetSheet[], extras: WrittenExtras): PackagePatch[] {
  const { excelTables, parts, styles, tables, filters, pivots, runs } = extras;
  const layouts = sheets.map((sheet) => readSheetLayout(sheet).layout);
  const scenarios = sheets.map(scenariosOf);
  const iteration = workbookIterationSettings(sheets);
  const slicers = sheetSlicers(sheets, excelTables, parts);
  const tableNames = excelTables.flat().map((table) => table.name);
  return [
    (current) => stylePatch(current, styles, sheets.map(rulesOf), { tables, filters, layouts, scenarios }),
    (current) => runsPatch(current, runs),
    (current) => tablePartsPatch(current, parts),
    (current) => iterationPatch(current, iteration),
    (current) => slicerPartsPatch(current, slicers, tableNames),
    (current) => pivotPartsPatch(current, pivots),
  ];
}

/** Each worksheet of `workbook` with its styled blanks written as placeholders and its tables' anchors, in place. */
function withBlanksPlaced(workbook: XLSX.WorkBook, styles: readonly SheetStyles[], tables: readonly (readonly DataTable[])[]): void {
  workbook.SheetNames.forEach((name, index) => {
    const worksheet = workbook.Sheets[name];
    const blanks = styles[index]?.blanks;
    if (worksheet && blanks) workbook.Sheets[name] = withTableAnchors(withPlaceholders(worksheet, blanks), tables[index] ?? []);
  });
}

/** What rewrites a package's parts: the parts it writes, by path, reading the package through `read`. */
type PackagePatch = (read: (path: string) => string | null) => Iterable<readonly [string, string]>;

/** The parts `patches` write, each reading the parts those before it wrote. */
function chainedPatches(read: (path: string) => string | null, patches: readonly PackagePatch[]): ReadonlyMap<string, string> {
  const written = new Map<string, string>();
  patches.forEach((patch) => [...patch((path) => written.get(path) ?? read(path))].forEach(([path, text]) => written.set(path, text)));
  return written;
}

// Columns left empty between a sheet's tables and the slicers drawn beside them.
const SLICER_GAP_COLUMNS = 1;

/** Each sheet's slicers the file holds (slicerExport.ts), on the tables written as `parts`, drawn right of those tables. */
function sheetSlicers(sheets: SpreadsheetSheet[], tables: readonly (readonly Table[])[], parts: readonly SheetTableParts[]): SheetSlicers[] {
  return sheets.map((sheet, sheetIndex) => {
    const sheetTables = tables[sheetIndex] ?? [];
    const ids = parts[sheetIndex]?.parts.map((part) => part.id) ?? [];
    const slicers = slicerPlan(sheet, sheetTables).written.map(({ col, title, table }) => ({
      title,
      tableId: ids[sheetTables.indexOf(table)] ?? 0,
      columnId: col - table.firstCol + 1,
      columnName: table.columns[col - table.firstCol] ?? "",
    }));
    return { sheetIndex, anchorCol: Math.max(0, ...sheetTables.map(lastColOf)) + 1 + SLICER_GAP_COLUMNS, slicers };
  });
}

/** The plain text SheetJS writes in a worksheet's cell, where it writes one (xlsxRuns.ts' plainTextOf). */
const writtenTextIn =
  (worksheet: XLSX.WorkSheet | undefined) =>
  (ref: string): string | undefined =>
    plainTextOf(worksheet?.[ref], ref);

/** A sheet's cells written as inline strings, by A1 address: its rich text cells (xlsxRuns.ts), kept to the text its
 *  worksheet writes, and its other plain text that reads as a code (xlsxCodedText.ts). */
const runsOf = (sheet: SpreadsheetSheet, worksheet: XLSX.WorkSheet | undefined): ReadonlyMap<string, InlineCell> =>
  new Map<string, InlineCell>([...codedTextCells(worksheet), ...sheetRunsXml(normalizeData(sheet.data), writtenTextIn(worksheet))]);

/** Whether a sheet has rich text cells to write, before SheetJS has written the worksheet that runsOf checks them against. */
const hasRichText = (sheet: SpreadsheetSheet): boolean => sheetRunsXml(normalizeData(sheet.data)).size > 0;

/** Whether a sheet stores a text that may read as a code, before SheetJS has written the worksheet that runsOf reads. */
const hasCodedText = (sheet: SpreadsheetSheet): boolean =>
  normalizeData(sheet.data).some((row) => (Array.isArray(row) ? row : []).some((cell: unknown) => readsAsCode(isRecord(cell) ? cell["v"] : cell)));

/** Each sheet part holding rich text cells, read through `read`, with those cells written as inline strings. */
function runsPatch(read: (path: string) => string | null, runs: readonly ReadonlyMap<string, InlineCell>[]): [string, string][] {
  return runs.flatMap((cells, index): [string, string][] => {
    const sheetXml = cells.size === 0 ? null : read(sheetPath(index));
    return sheetXml === null ? [] : [[sheetPath(index), withRunsXml(sheetXml, cells)]];
  });
}

/** The workbook part with the iterative calculation `settings` turn on; nothing without them. */
function iterationPatch(read: (path: string) => string | null, settings: IterationSettings | null): [string, string][] {
  const workbookXml = settings ? read(WORKBOOK_PATH) : null;
  return settings && workbookXml !== null ? [[WORKBOOK_PATH, withIterationCalcPr(workbookXml, settings)]] : [];
}

/** A sheet's scenarios that read (scenarios.ts). */
const scenariosOf = (sheet: SpreadsheetSheet): Scenario[] => readScenarios(sheet.scenarios).scenarios;

/** A sheet's conditional formats and data validation rules that read (conditionalFormat.ts, dataValidation.ts). */
interface SheetRules {
  formats: ConditionalFormat[];
  validations: DataValidation[];
}

const rulesOf = (sheet: SpreadsheetSheet): SheetRules => {
  const rows = normalizeData(sheet.data).length;
  return { formats: readConditionalFormats(sheet.conditionalFormats, rows).formats, validations: readValidations(sheet.validations, rows).validations };
};

/** Whether a sheet's layout writes markup SheetJS does not: a frozen pane, or a default row (xlsxDefaultRow.ts). */
function needsLayoutMarkup(sheet: SpreadsheetSheet): boolean {
  const layout = readSheetLayout(sheet).layout;
  return layout.freeze.rows > 0 || layout.freeze.columns > 0 || defaultRowSpan(layout.rows) !== null || hasOutline(layout);
}

const sheetPath = (index: number): string => `xl/worksheets/sheet${index + 1}.xml`;

/** What each sheet's part gains beyond styles and rules: its data tables' formulas, its scenarios, its filter's columns, and its layout's frozen pane and default row. */
interface SheetMarkup {
  tables: readonly (readonly DataTable[])[];
  filters: readonly (readonly ViewColumnFilter[])[];
  layouts: readonly SheetLayout[];
  scenarios: readonly (readonly Scenario[])[];
}

/** A sheet part as SheetJS wrote it, with its data tables' formulas, its scenarios and its filter's columns. */
const sheetMarkupXml = (sheetXml: string, index: number, { tables, filters, scenarios }: SheetMarkup): string =>
  withFilterColumnsXml(withScenariosXml(withDataTablesXml(sheetXml, tables[index] ?? []), scenarios[index] ?? []), filters[index] ?? []);

/** The rewritten styles and sheet parts, read through `read`, each sheet with its data tables' formulas, scenarios, filter columns and data validation. */
function stylePatch(
  read: (path: string) => string | null,
  styles: readonly SheetStyles[],
  rules: readonly SheetRules[],
  markup: SheetMarkup,
): ReadonlyMap<string, string> {
  const stylesXml = read(STYLES_PATH);
  if (stylesXml === null) throw new Error(`The written workbook has no ${STYLES_PATH}`);
  const sheetXmls = styles.map((_, index) => sheetMarkupXml(read(sheetPath(index)) ?? "", index, markup));
  const styled = withCellStylesXml(stylesXml, sheetXmls, styles);
  const patched = withConditionalFormatsXml(
    styled.stylesXml,
    styled.sheetXmls,
    rules.map(({ formats }) => formats),
  );
  const validated = patched.sheetXmls.map((xml, index) => withValidationsXml(xml, rules[index]?.validations ?? []));
  const sheetsXml = validated.map((xml, index) => layoutXml(xml, markup.layouts[index]));
  return new Map([[STYLES_PATH, patched.stylesXml], ...sheetsXml.map((xml, index): [string, string] => [sheetPath(index), xml])]);
}

/** `sheetXml` with `layout`'s frozen pane, default row and outline. */
const layoutXml = (sheetXml: string, layout: SheetLayout | undefined): string =>
  layout === undefined ? sheetXml : withOutline(withDefaultRow(withFrozenPane(sheetXml, layout.freeze), layout.rows), layout);

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Hand `bytes` to the browser as a download named `filename`, of the media type `type`. */
export function saveBytes(bytes: Uint8Array, filename: string, type = XLSX_TYPE): void {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url));
}

/** Whether a sheet has what SheetJS cannot write: cell styles, rich text, text that reads as a code, conditional formats, data tables, scenarios, frozen panes, a default row or tables. */
const needsMarkupPatch = (sheets: SpreadsheetSheet[]): boolean =>
  sheets.some((sheet) => {
    const { formats, validations } = rulesOf(sheet);
    return (
      stylesOf(sheet, undefined).styled.size > 0 || formats.length > 0 || validations.length > 0 || needsLayoutMarkup(sheet) || scenariosOf(sheet).length > 0
    );
  }) ||
  drawnTables(sheets).some((tables) => tables.length > 0) ||
  sheets.some(hasRichText) ||
  sheets.some(hasCodedText) ||
  tableSetOf(engineSheetsOf(sheets)).tables.size > 0;

/** Whether the package has parts SheetJS does not write alone: styles, conditional formats, unlocked cells, data tables, frozen panes, a filter's columns or pivot tables. */
export const needsPatch = (sheets: SpreadsheetSheet[], options: DownloadOptions): boolean =>
  needsMarkupPatch(sheets) ||
  workbookIterationSettings(sheets) !== null ||
  sheets.some((sheet, index) => filtersAt(options, index).length > 0 || (Array.isArray(sheet.pivots) && sheet.pivots.length > 0));

/** `sheets` as the bytes of an .xlsx file: what the Excel button downloads, and what a call's `export` writes. */
export function workbookFileBytes(sheets: SpreadsheetSheet[], options: DownloadOptions): Uint8Array {
  // A workbook without styles, conditional formats, unlocked cells, iterative calculation, data tables, scenarios, frozen panes, data validation, tables or a filter is written by SheetJS alone, as it always was.
  return needsPatch(sheets, options) ? xlsxBytes(sheets, options) : writtenBytes(workbookForExcel(sheets, options));
}

/** Download `sheets` as an .xlsx file named after `title` (spreadsheet.xlsx without one). */
export function downloadWorkbook(sheets: SpreadsheetSheet[], title: string | undefined, options: DownloadOptions): void {
  if (!sheets || sheets.length === 0) return;
  try {
    saveBytes(workbookFileBytes(sheets, options), `${fileStem(title)}.xlsx`);
  } catch (error) {
    console.error("Failed to download Excel:", error);
    alert(`Failed to download Excel file: ${formatErrorMessage(error, "Unknown error")}`);
  }
}
