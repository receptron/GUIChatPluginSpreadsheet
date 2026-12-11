// The dirt in one column of a table that breaks a GROUPBY or a lookup, as problem lines naming its
// cells: stray spaces in typed text, one value written several ways (by case and spaces, and by OpenRefine's
// fingerprint), outliers among its typed numbers,
// and numbers or dates typed as text among numbers or dates. A clean column has none. Pure.

import { indexToColumn } from "../engine/parser";
import { writtenEntry } from "../engine/writtenEntry";
import { classOf, type ProfiledCell } from "./columnProfile";
import { profiledOutlierIndices } from "./columnOutliers";
import { cut, valueText } from "./explainText";
import { runningTotals } from "../engine/runningTotals";
import { ERROR_SAMPLES } from "./calculationErrors";
import { listedFew } from "./listedFew";
import { stripped } from "./pythonSpace";
import { foldedSpelling, spellingVariants } from "./spellingVariants";
import { fingerprintClusters } from "./fingerprintClusters";
import { straySpaces } from "./textSpaces";

/** A data cell of a column and its row, counted from 0. */
export interface ColumnCell {
  row: number;
  cell: ProfiledCell;
}

// The calculation reads date text month first, so the profile does too.
const DAY_FIRST = false;

const cellName = (col: number, row: number): string => `${indexToColumn(col)}${row + 1}`;

/** Text typed into a cell, not calculated by a formula. */
const typedText = ({ cell }: ColumnCell): string | null => (!cell.formula && typeof cell.value === "string" ? cell.value : null);

// A line names cells until this many characters, at least one and at most ERROR_SAMPLES, so one
// column's problems stay a small part of the profile.
const LINE_CHARACTERS = 300;
const ITEM_SEPARATOR = ", ";
// The spellings of one value a line shows; the rest are counted.
const SPELLINGS_SHOWN = 3;

/** How many of `items` the line names: those that fit, at least one, at most ERROR_SAMPLES. */
function namedCount(items: readonly string[]): number {
  const ends = runningTotals(items.map((item) => item.length + ITEM_SEPARATOR.length));
  const past = ends.findIndex((end) => end > LINE_CHARACTERS);
  return Math.min(ERROR_SAMPLES, Math.max(1, past < 0 ? items.length : past));
}

const line = (what: string, col: number, items: string[]): string[] =>
  items.length === 0 ? [] : [`${what} in column ${indexToColumn(col)}: ${listedFew(items, ITEM_SEPARATOR, namedCount(items))}`];

function spaceLine(col: number, cells: readonly ColumnCell[]): string[] {
  const items = cells.flatMap((each) => {
    const kinds = straySpaces(typedText(each) ?? "");
    return kinds.length === 0 ? [] : [`${cellName(col, each.row)} (${kinds.join(", ")})`];
  });
  return line("stray spaces", col, items);
}

// Spellings apart only by the spaces around them are already named, at their cells, as stray spaces.
const differInCase = (group: string[]): boolean => new Set(group.map(stripped)).size > 1;

/** The column's texts, each with its row, in row order. */
const textsOf = (cells: readonly ColumnCell[]): { row: number; text: string }[] =>
  cells.flatMap(({ row, cell }) => (classOf(cell) === "text" ? [{ row, text: String(cell.value) }] : []));

/** A line naming each group of spellings at its first cell, `what` saying how they were grouped. */
function spellingGroupsLine(what: string, col: number, cells: readonly ColumnCell[], groups: (texts: string[]) => string[][]): string[] {
  const texts = textsOf(cells);
  const firstRow = new Map(texts.toReversed().map(({ row, text }) => [text, row]));
  const named = (text: string): string => `"${cut(text)}" (${cellName(col, firstRow.get(text) ?? 0)})`;
  const shown = groups(texts.map(({ text }) => text)).map((group) =>
    listedFew(group.map(named), " / ", SPELLINGS_SHOWN, (count) => ` / ${count} more spellings`),
  );
  return line(what, col, shown);
}

const variantLine = (col: number, cells: readonly ColumnCell[]): string[] =>
  spellingGroupsLine("texts that differ only in case or spaces (one value each?)", col, cells, (texts) => spellingVariants(texts).filter(differInCase));

// A group the case-and-spaces line names whole is not named again.
const fingerprintLine = (col: number, cells: readonly ColumnCell[]): string[] =>
  spellingGroupsLine("texts that may be one value (OpenRefine's fingerprint)", col, cells, (texts) =>
    fingerprintClusters(texts).filter((group) => new Set(group.map(foldedSpelling)).size > 1),
  );

function outlierLine(col: number, cells: readonly ColumnCell[]): string[] {
  // Typed numbers only: a total row or a ratio a formula works out is the model, not data to clean.
  const numbers = cells.filter(({ cell }) => classOf(cell) === "number" && !cell.formula);
  const values = numbers.flatMap(({ cell }) => (typeof cell.value === "number" ? [cell.value] : []));
  const items = profiledOutlierIndices(values)
    .map((index) => numbers[index])
    .flatMap((each) => (each === undefined ? [] : [`${cellName(col, each.row)} (${valueText(each.cell.value)})`]));
  return line("outliers (the IQR rule, as OUTLIERS)", col, items);
}

function numberTextLine(col: number, cells: readonly ColumnCell[]): string[] {
  const holdsNumbers = cells.some(({ cell }) => classOf(cell) === "number" || classOf(cell) === "date");
  if (!holdsNumbers) return [];
  const items = cells.flatMap((each) => {
    const text = typedText(each);
    return text === null || writtenEntry(text, undefined, DAY_FIRST) === null ? [] : [`${cellName(col, each.row)} ${valueText(text)}`];
  });
  return line("numbers or dates written as text among numbers or dates", col, items);
}

/** The problem lines for column `col`'s data cells, one per kind of dirt found, each naming its first cells. */
export function columnDirt(col: number, cells: readonly ColumnCell[]): string[] {
  return [spaceLine, variantLine, fingerprintLine, outlierLine, numberTextLine].flatMap((rule) => rule(col, cells));
}
