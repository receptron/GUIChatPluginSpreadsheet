// Generated conditional-format rule formulas, each written with the text Excel's copy of it gives, worked
// out here by arithmetic on the parts the generator chose rather than by reading the text back: relative
// parts move, `$` parts stay, a reference off the grid is `#REF!` after its written prefix, and one naming
// no sheet is put on the rule's sheet. Sheet prefixes include 3-D spans and other workbooks; table columns,
// quoted text and calls are never references.

import { EXCEL_COLUMNS, EXCEL_ROWS } from "../../src/engine/excelGrid.ts";
import { indexToColumn } from "../../src/engine/parser.ts";
import type { CellOffset } from "../../src/engine/referenceShift.ts";
import { pick, type Random } from "../engine/seededRandom.ts";

/** A formula as written, and as Excel copies it `offset` away onto the sheet `ownPrefix` names. */
export interface RuleFormulaCase {
  written: string;
  expected: (offset: CellOffset, ownPrefix: string) => string;
}

interface Axis {
  index: number;
  absolute: boolean;
}

interface End {
  column?: Axis;
  row?: Axis;
}

const NEAR_EDGE = 3;
const SMALL_MOVE = 6;
const MAX_DEPTH = 3;
const LOWER_CASE_SHARE = 0.3;
const ABSOLUTE_SHARE = 0.3;
const LEAF_SHARE = 0.3;
const LITERAL_SHARE = 0.3;

const PREFIXES = ["", "", "", "Data!", "'Q 1'!", "Jan:Mar!", "Jan : Mar!", "'My data'!", "[1]Data!", "[2]'My data'!"];
const SEPARATORS = [":", ":", " : ", ": "];
const OPERATORS = ["+", "-", "*", ">", "<>", "&", ">="];
const FUNCTIONS = ["SUM", "COUNTIF", "AND", "IF"];
const LITERALS = ['"A1"', '"$B$2:C3"', "LOG10(2)", "ROW()", "Table1[A1]", "Table1[[#This Row],[B2]]", "TRUE", "#N/A", "Rate", "12"];

/** An index on an axis of `last` places, often at or near either edge. */
function axisIndex(random: Random, last: number): number {
  const near = Math.floor(random() * NEAR_EDGE);
  return pick(random, [1 + near, last - near, 1 + Math.floor(random() * last)]);
}

const axis = (random: Random, last: number): Axis => ({ index: axisIndex(random, last), absolute: random() < ABSOLUTE_SHARE });

const dollar = (part: Axis): string => (part.absolute ? "$" : "");

/** An end as written, its column letters in either case when `mixedCase`. */
function endText(end: End, mixedCase: boolean): string {
  const letters = end.column === undefined ? "" : indexToColumn(end.column.index - 1);
  const column = end.column === undefined ? "" : `${dollar(end.column)}${mixedCase ? letters.toLowerCase() : letters}`;
  return `${column}${end.row === undefined ? "" : `${dollar(end.row)}${end.row.index}`}`;
}

/** The part moved by `by`, an absolute one kept; null off the grid. */
function moved(part: Axis | undefined, by: number, last: number): Axis | undefined | null {
  if (part === undefined || part.absolute) return part;
  const index = part.index + by;
  return index < 1 || index > last ? null : { ...part, index };
}

/** The end copied by `offset`; null when either part leaves the grid. */
function movedEnd(end: End, offset: CellOffset): End | null {
  const column = moved(end.column, offset.cols, EXCEL_COLUMNS);
  const row = moved(end.row, offset.rows, EXCEL_ROWS);
  if (column === null || row === null) return null;
  return { ...(column === undefined ? {} : { column }), ...(row === undefined ? {} : { row }) };
}

/** The ends of one reference: a cell, a range of cells, a whole-column range or a whole-row range. */
function referenceEnds(random: Random): End[] {
  const cell = (): End => ({ column: axis(random, EXCEL_COLUMNS), row: axis(random, EXCEL_ROWS) });
  return pick(random, [
    () => [cell()],
    () => [cell(), cell()],
    () => [{ column: axis(random, EXCEL_COLUMNS) }, { column: axis(random, EXCEL_COLUMNS) }],
    () => [{ row: axis(random, EXCEL_ROWS) }, { row: axis(random, EXCEL_ROWS) }],
  ])();
}

/** A reference with its written prefix and separator, and the text Excel's copy of it gives. */
function referenceCase(random: Random): RuleFormulaCase {
  const prefix = pick(random, PREFIXES);
  const separator = pick(random, SEPARATORS);
  const ends = referenceEnds(random);
  const mixedCase = random() < LOWER_CASE_SHARE;
  const expected = (offset: CellOffset, ownPrefix: string): string => {
    const copied = ends.map((end) => movedEnd(end, offset)).filter((end): end is End => end !== null);
    if (copied.length < ends.length) return `${prefix}#REF!`;
    return `${prefix || ownPrefix}${copied.map((end) => endText(end, false)).join(separator)}`;
  };
  return { written: `${prefix}${ends.map((end) => endText(end, mixedCase)).join(separator)}`, expected };
}

const literalCase = (random: Random): RuleFormulaCase => {
  const text = pick(random, LITERALS);
  return { written: text, expected: () => text };
};

/** Two formulas joined by `between`, with `before` and `after` around them. */
function joined(parts: readonly RuleFormulaCase[], before: string, between: string, after: string): RuleFormulaCase {
  return {
    written: `${before}${parts.map((part) => part.written).join(between)}${after}`,
    expected: (offset, ownPrefix) => `${before}${parts.map((part) => part.expected(offset, ownPrefix)).join(between)}${after}`,
  };
}

/** A formula body of operators, calls and brackets over references and literals. */
export function ruleFormulaCase(random: Random, depth = MAX_DEPTH): RuleFormulaCase {
  if (depth <= 0 || random() < LEAF_SHARE) return random() < LITERAL_SHARE ? literalCase(random) : referenceCase(random);
  const parts = [ruleFormulaCase(random, depth - 1), ruleFormulaCase(random, depth - 1)];
  return pick(random, [
    () => joined(parts, "", pick(random, OPERATORS), ""),
    () => joined(parts, `${pick(random, FUNCTIONS)}(`, ",", ")"),
    () => joined(parts.slice(0, 1), "(", "", ")"),
  ])();
}

/** How far a rule's formula is copied: often a step or two, sometimes most of the grid either way. */
export function ruleOffset(random: Random): CellOffset {
  const far = (last: number): number => pick(random, [last - 1, 1 - last, Math.floor(random() * SMALL_MOVE)]);
  const near = (): number => Math.floor(random() * SMALL_MOVE) - Math.floor(SMALL_MOVE / 2);
  return { rows: pick(random, [near(), near(), far(EXCEL_ROWS)]), cols: pick(random, [near(), near(), far(EXCEL_COLUMNS)]) };
}
