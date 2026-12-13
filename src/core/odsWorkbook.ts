// An .ods workbook as SheetJS reads it, corrected from the file's own content.xml (odsContent.ts): each formula
// written again from the stored OpenFormula (odsFormula.ts), since SheetJS's rewrite loses references to other
// sheets and absolute ones; each text cell's text as stored, since SheetJS trims it; a formula whose answer is
// empty text, which SheetJS drops, put back; an array formula's range kept to its own sheet; each date counted from the file's own day zero (odsDate.ts); each sheet the file hides marked hidden, and each sheet's name
// decoded. A formula that cannot be read is dropped, so its cell keeps the value saved in the file, and counted.
// A sheet whose repeat counts are malformed keeps its cells as SheetJS reads them (odsContent.ts). Merged cells SheetJS
// reads are left out: the .ods import does not keep them, and its reply lists them as not kept (odsDropped.ts).
// Pure: a new workbook, the input untouched.

import { isRecord } from "agentcalc/internal/guards";
import { parseSingleCellRef } from "agentcalc/internal/formulaRefs";
import { cellAddress } from "agentcalc/internal/dataTables";
import { excelFormulaOfOds } from "./odsFormula";
import { MAX_ODS_STORED_CELLS, type OdsCellBlock, type OdsTable } from "./odsContent";
import { decodedXml } from "./xlsxDataTableImport";
import type { StoredXlsxWorkbook } from "./xlsxWorkbook";

export interface CorrectedOdsWorkbook {
  workbook: StoredXlsxWorkbook;
  /** Formulas kept as their saved values because they could not be read. */
  unreadable: number;
}

type StoredSheet = Record<string, unknown>;
type StoredCell = Record<string, unknown>;
interface CellSpan {
  row: number;
  col: number;
  rows: number;
  cols: number;
}

/** What corrects the cell at one place: the block covering it, and the array formula range covering it. */
interface CellCorrection {
  block?: OdsCellBlock;
  arrayRange?: string;
}

const isSingle = (block: OdsCellBlock): boolean => block.rows === 1 && block.cols === 1;
const placeKey = (row: number, col: number): string => `${row}:${col}`;

/** Each place `spans` cover, with its span, an earlier span keeping a place; at most `budget` places visited in all.
 *  The file's stated count of cells bounds them (odsContent.ts); the budget holds for tables that skipped that check. */
function spansByPlace<T extends CellSpan>(spans: readonly T[], budget: number): Map<string, T> {
  const byPlace = new Map<string, T>();
  const visited = { count: 0 };
  const within = (): boolean => visited.count < budget;
  for (const span of spans) {
    for (let row = span.row; row < span.row + span.rows && within(); row += 1) {
      for (let col = span.col; col < span.col + span.cols && within(); col += 1) {
        visited.count += 1;
        if (!byPlace.has(placeKey(row, col))) byPlace.set(placeKey(row, col), span);
      }
    }
  }
  return byPlace;
}

const rangeOf = ({ row, col, rows, cols }: CellSpan): string => `${cellAddress({ row, col })}:${cellAddress({ row: row + rows - 1, col: col + cols - 1 })}`;

/** The correction of each place `blocks` cover. A later one-cell block wins a place over an earlier one and over a
 *  repeated block; of repeated blocks, and of array ranges, the first wins. */
function correctionsByPlace(blocks: readonly OdsCellBlock[], budget: number): Map<string, CellCorrection> {
  const ordered = [...blocks.filter(isSingle).toReversed(), ...blocks.filter((block) => !isSingle(block))];
  const arrays = blocks.flatMap(({ row, col, matrix }) => (matrix === undefined ? [] : [{ row, col, rows: matrix.rows, cols: matrix.cols }]));
  const corrections = new Map<string, CellCorrection>([...spansByPlace(ordered, budget)].map(([place, block]) => [place, { block }]));
  spansByPlace(arrays, budget).forEach((span, place) => corrections.set(place, { ...corrections.get(place), arrayRange: rangeOf(span) }));
  return corrections;
}

/** `cell` with its formula written from the stored one, or without a formula when that cannot be read. */
function withFormula(cell: StoredCell, stored: string | undefined): { cell: StoredCell; unreadable: boolean } {
  const formula = stored === undefined ? null : excelFormulaOfOds(stored);
  if (formula !== null) return { cell: { ...cell, f: formula }, unreadable: false };
  return { cell: Object.fromEntries(Object.entries(cell).filter(([key]) => key !== "f")), unreadable: true };
}

/** `cell` as the file stores it: its text as written, its date as counted, its array range on its own sheet only
 *  (SheetJS carries an array formula's range over to the sheets after it), its formula in Excel's syntax. */
function correctedCell(cell: StoredCell, block: OdsCellBlock | undefined, arrayRange: string | undefined): { cell: StoredCell; unreadable: boolean } {
  const text = cell["t"] === "s" && block?.text !== undefined ? { v: block.text, w: block.text } : {};
  const date = cell["t"] === "n" && block?.serial !== undefined ? { v: block.serial } : {};
  const withoutRange = Object.fromEntries(Object.entries(cell).filter(([key]) => key !== "F"));
  const corrected = { ...withoutRange, ...text, ...date, ...(arrayRange === undefined ? {} : { F: arrayRange }) };
  return typeof cell["f"] === "string" ? withFormula(corrected, block?.formula) : { cell: corrected, unreadable: false };
}

/** The cells of formula blocks SheetJS left out (an empty-text answer), as text cells with their formula. */
function droppedFormulaCells(sheet: StoredSheet, corrections: ReadonlyMap<string, CellCorrection>): [string, StoredCell][] {
  return [...corrections].flatMap(([place, { block }]): [string, StoredCell][] => {
    if (block?.formula === undefined) return [];
    const [row = 0, col = 0] = place.split(":").map(Number);
    const address = cellAddress({ row, col });
    return sheet[address] === undefined ? [[address, { t: "s", v: block.text ?? "", f: block.formula }]] : [];
  });
}

/** `sheet` with each cell corrected from `blocks`, and how many formulas could not be read. */
function correctedSheet(sheet: StoredSheet, blocks: readonly OdsCellBlock[], budget: number): { sheet: StoredSheet; unreadable: number } {
  const corrections = correctionsByPlace(blocks, budget);
  const entries = [...Object.entries(sheet), ...droppedFormulaCells(sheet, corrections)].map(([address, cell]) => {
    const at = address.startsWith("!") ? null : parseSingleCellRef(address);
    if (at === null || !isRecord(cell)) return { address, cell, unreadable: false };
    const { block, arrayRange } = corrections.get(placeKey(at.row, at.col)) ?? {};
    const corrected = correctedCell(cell, block, arrayRange);
    return { address, cell: corrected.cell, unreadable: corrected.unreadable };
  });
  const unreadable = entries.filter((entry) => entry.unreadable).length;
  return { sheet: Object.fromEntries(entries.map(({ address, cell }) => [address, cell])), unreadable };
}

const withoutMerges = (sheet: StoredSheet): StoredSheet => Object.fromEntries(Object.entries(sheet).filter(([key]) => key !== "!merges"));

/** `workbook` corrected from `tables`, the file's own account of its sheets, visiting at most `budget` cells of a sheet's spans. SheetJS leaves a sheet's name as the
 *  markup spells it (`O&apos;Brien`), so each is decoded first. */
export function correctedOdsWorkbook(workbook: StoredXlsxWorkbook, tables: readonly OdsTable[], budget = MAX_ODS_STORED_CELLS): CorrectedOdsWorkbook {
  const byName = new Map(tables.map((table) => [table.name, table]));
  const corrected = workbook.SheetNames.map((stored, index) => {
    const name = decodedXml(stored);
    const table = byName.get(name);
    const hidden = { ...workbook.Workbook?.Sheets?.[index], Hidden: table?.hidden ? 1 : 0 };
    const sheet = withoutMerges(workbook.Sheets[stored] ?? {});
    return { name, hidden, ...(table?.malformedRepeats ? { sheet, unreadable: 0 } : correctedSheet(sheet, table?.cells ?? [], budget)) };
  });
  const Sheets = Object.fromEntries(corrected.map((entry) => [entry.name, entry.sheet]));
  const unreadable = corrected.reduce((total, entry) => total + entry.unreadable, 0);
  const book = { ...workbook.Workbook, Sheets: corrected.map((entry) => entry.hidden) };
  return { workbook: { ...workbook, SheetNames: corrected.map((entry) => entry.name), Sheets, Workbook: book }, unreadable };
}
