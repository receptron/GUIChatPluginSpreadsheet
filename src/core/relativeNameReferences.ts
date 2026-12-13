// Whether a defined name's stored definition holds a relative reference (`Sheet1!A1`, `B$2`, `A:A`, `1:1`). Excel
// reads one from the cell that uses the name, while a name here reads every reference as written, so such a name
// would answer differently. Pure; works on tokens, so text inside a string literal is never read.

import { formulaTokens, isOther, type FormulaToken } from "agentcalc/internal/formulaTokens";

const CELL = /^(\$?)[A-Za-z]{1,3}(\$?)\d+$/;
const COLUMN = /^(\$?)[A-Za-z]{1,3}$/;
const ROW = /^(\$?)\d+$/;

/** Whether the token at `index` names a sheet (`Data!`) or calls a function (`LOG10(`), so it is no reference. */
const isNotReference = (tokens: readonly FormulaToken[], index: number): boolean =>
  isOther(tokens[index + 1], "!") || isOther(tokens[index + 1], "(") || (isOther(tokens[index + 1], ":") && isOther(tokens[index + 3], "!"));

/** Whether `text` matches `part` with a `$` missing from one of its captured places. */
function isRelative(part: RegExp, text: string): boolean {
  const match = part.exec(text);
  return match !== null && match.slice(1).some((dollar) => dollar === "");
}

const isReferencePart = (token: FormulaToken | undefined): boolean => token?.kind === "word" || token?.kind === "number";

/** Whether the token at `index` is one end of a whole-column or whole-row range (`A:C`, `1:3`) written relative. */
function isRelativeSpanEnd(tokens: readonly FormulaToken[], index: number): boolean {
  const text = tokens[index]?.text ?? "";
  const partner = isOther(tokens[index + 1], ":") ? tokens[index + 2] : isOther(tokens[index - 1], ":") ? tokens[index - 2] : undefined;
  if (!isReferencePart(partner)) return false;
  const other = partner?.text ?? "";
  return [COLUMN, ROW].some((part) => part.test(text) && part.test(other) && isRelative(part, text));
}

/** Whether the stored definition `stored` (without `=`) holds a relative reference. */
export function holdsRelativeReference(stored: string): boolean {
  // Spaces around `:` (`A : C`) still make a range; a space between references is an intersection, read as either side.
  const tokens = formulaTokens(stored).filter((token) => token.text.trim() !== "");
  return tokens.some((token, index) => {
    if (!isReferencePart(token) || isNotReference(tokens, index)) return false;
    return (token.kind === "word" && isRelative(CELL, token.text)) || isRelativeSpanEnd(tokens, index);
  });
}
