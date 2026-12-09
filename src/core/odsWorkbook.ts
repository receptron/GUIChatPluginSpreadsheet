// An .ods workbook as SheetJS reads it, corrected from the file's own content.xml (odsContent.ts): each formula
// written again from the stored OpenFormula (odsFormula.ts), since SheetJS's rewrite loses references to other
// sheets and absolute ones; each text cell's text as stored, since SheetJS trims it; a formula whose answer is
// empty text, which SheetJS drops, put back; an array formula's range kept to its own sheet; each date counted from the file's own day zero (odsDate.ts); each sheet the file hides marked hidden, and each sheet's name
// decoded. A formula that cannot be read is dropped, so its cell keeps the value saved in the file, and counted.
// Pure: a new workbook, the input untouched.

import { isRecord } from "../engine/guards";
import { parseSingleCellRef } from "../engine/formulaRefs";
import { cellAddress } from "../engine/dataTables";
import { excelFormulaOfOds } from "./odsFormula";
import type { OdsCellBlock, OdsTable } from "./odsContent";
import { decodedXml } from "./xlsxDataTableImport";
import { MAX_XLSX_CELLS, type StoredXlsxWorkbook } from "./xlsxWorkbook";

export interface CorrectedOdsWorkbook {
  workbook: StoredXlsxWorkbook;
  /** Formulas kept as their saved values because they could not be read. */
  unreadable: number;
}

type StoredSheet = Record<string, unknown>;
type StoredCell = Record<string, unknown>;
type BlockLookup = (row: number, col: number) => OdsCellBlock | undefined;

interface CellSpan {
  row: number;
  col: number;
  rows: number;
  cols: number;
}

const isSingle = (block: OdsCellBlock): boolean => block.rows === 1 && block.cols === 1;
const covers = (span: CellSpan, row: number, col: number): boolean =>
  row >= span.row && row < span.row + span.rows && col >= span.col && col < span.col + span.cols;

/** A lookup of the block covering a cell: one-cell blocks by place, repeated blocks (rare) by search. */
function blockLookup(blocks: readonly OdsCellBlock[]): BlockLookup {
  const single = new Map(blocks.filter(isSingle).map((block) => [`${block.row}:${block.col}`, block]));
  const repeated = blocks.filter((block) => !isSingle(block));
  return (row, col) => single.get(`${row}:${col}`) ?? repeated.find((block) => covers(block, row, col));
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
function droppedFormulaCells(sheet: StoredSheet, blocks: readonly OdsCellBlock[]): [string, StoredCell][] {
  return blocks
    .filter((block) => block.formula !== undefined && block.rows * block.cols <= MAX_XLSX_CELLS)
    .flatMap((block) =>
      Array.from({ length: block.rows * block.cols }, (_, index) =>
        cellAddress({ row: block.row + Math.floor(index / block.cols), col: block.col + (index % block.cols) }),
      )
        .filter((address) => sheet[address] === undefined)
        .map((address): [string, StoredCell] => [address, { t: "s", v: block.text ?? "", f: block.formula }]),
    );
}

const rangeOf = ({ row, col, rows, cols }: CellSpan): string => `${cellAddress({ row, col })}:${cellAddress({ row: row + rows - 1, col: col + cols - 1 })}`;

/** A lookup of the array formula range (`B2:C3`) covering a cell, from the array formulas among `blocks`. */
function arrayRangeLookup(blocks: readonly OdsCellBlock[]): (row: number, col: number) => string | undefined {
  const arrays = blocks.flatMap(({ row, col, matrix }) => (matrix === undefined ? [] : [{ row, col, rows: matrix.rows, cols: matrix.cols }]));
  return (row, col) => {
    const covering = arrays.find((span) => covers(span, row, col));
    return covering === undefined ? undefined : rangeOf(covering);
  };
}

/** `sheet` with each cell corrected from `blocks`, and how many formulas could not be read. */
function correctedSheet(sheet: StoredSheet, blocks: readonly OdsCellBlock[]): { sheet: StoredSheet; unreadable: number } {
  const blockAt = blockLookup(blocks);
  const arrayRangeAt = arrayRangeLookup(blocks);
  const entries = [...Object.entries(sheet), ...droppedFormulaCells(sheet, blocks)].map(([address, cell]) => {
    const at = address.startsWith("!") ? null : parseSingleCellRef(address);
    if (at === null || !isRecord(cell)) return { address, cell, unreadable: false };
    const corrected = correctedCell(cell, blockAt(at.row, at.col), arrayRangeAt(at.row, at.col));
    return { address, cell: corrected.cell, unreadable: corrected.unreadable };
  });
  const unreadable = entries.filter((entry) => entry.unreadable).length;
  return { sheet: Object.fromEntries(entries.map(({ address, cell }) => [address, cell])), unreadable };
}

/** `workbook` corrected from `tables`, the file's own account of its sheets. SheetJS leaves a sheet's name as the
 *  markup spells it (`O&apos;Brien`), so each is decoded first. */
export function correctedOdsWorkbook(workbook: StoredXlsxWorkbook, tables: readonly OdsTable[]): CorrectedOdsWorkbook {
  const byName = new Map(tables.map((table) => [table.name, table]));
  const corrected = workbook.SheetNames.map((stored, index) => {
    const name = decodedXml(stored);
    const table = byName.get(name);
    const hidden = { ...workbook.Workbook?.Sheets?.[index], Hidden: table?.hidden ? 1 : 0 };
    return { name, hidden, ...correctedSheet(workbook.Sheets[stored] ?? {}, table?.cells ?? []) };
  });
  const Sheets = Object.fromEntries(corrected.map((entry) => [entry.name, entry.sheet]));
  const unreadable = corrected.reduce((total, entry) => total + entry.unreadable, 0);
  const book = { ...workbook.Workbook, Sheets: corrected.map((entry) => entry.hidden) };
  return { workbook: { ...workbook, SheetNames: corrected.map((entry) => entry.name), Sheets, Workbook: book }, unreadable };
}
