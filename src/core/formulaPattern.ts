// Whether two formulas follow one pattern, as Excel compares a formula with its neighbours: the same
// formula in R1C1 form (each relative reference as an offset from its own cell), case and spaces aside. Pure.

import { closingBracket, referenceAt, type AxisPart, type FormulaReference, type ReferenceEnd } from "agentcalc/internal/formulaReferenceSpans";
import { formulaTokens, isOther, isWhitespace, type FormulaToken } from "agentcalc/internal/formulaTokens";
import { withReferencesOffset } from "agentcalc/internal/referenceShift";

/** A 0-based cell of a sheet. */
export interface GridCell {
  row: number;
  col: number;
}

/** `formula`, written in `from`, as Excel copies it into `to`: relative references move, `$` parts stay. */
export const copiedFormula = (formula: string, from: GridCell, to: GridCell): string =>
  withReferencesOffset(formula, { rows: to.row - from.row, cols: to.col - from.col });

const axisText = (letter: string, part: AxisPart | undefined, own: number): string => {
  if (part === undefined) return "";
  return part.absolute ? `${letter}${part.index}` : `${letter}[${part.index - 1 - own}]`;
};

const endText = (end: ReferenceEnd, at: GridCell): string =>
  `${end.sheets.join(":").toUpperCase()}!${axisText("R", end.atom.row, at.row)}${axisText("C", end.atom.column, at.col)}`;

const referenceText = (reference: FormulaReference, at: GridCell): string =>
  reference.end === null ? endText(reference.start, at) : `${endText(reference.start, at)}:${endText(reference.end, at)}`;

const tokenText = (token: FormulaToken): string => (token.kind === "word" ? token.text.toUpperCase() : token.text);

/** The formula written at `at` in R1C1 form, as it compares: references as offsets, words in capitals, spaces dropped. */
export function patternKey(formula: string, at: GridCell): string {
  const tokens = formulaTokens(formula);
  const parts: string[] = [];
  let index = 0;
  while (index < tokens.length) {
    const reference = isOther(tokens[index], "[") ? null : referenceAt(tokens, index);
    const next = isOther(tokens[index], "[") ? closingBracket(tokens, index) : index + (reference?.length ?? 1);
    if (reference !== null) parts.push(referenceText(reference, at));
    else
      tokens
        .slice(index, next)
        .filter((each) => !isWhitespace(each))
        .forEach((each) => parts.push(tokenText(each)));
    index = next;
  }
  return parts.join("\u0000");
}

/** Whether `formula` in `at` is `pattern` (written in `patternAt`) copied there. */
export const followsPattern = (pattern: string, patternAt: GridCell, formula: string, at: GridCell): boolean =>
  patternKey(pattern, patternAt) === patternKey(formula, at);
