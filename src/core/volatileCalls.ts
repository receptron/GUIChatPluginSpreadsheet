// The volatile functions a formula calls: those Excel recalculates at every recalculation, whatever
// changed, as "Excel Recalculation" lists them (NOW, TODAY, RANDBETWEEN, OFFSET, INDIRECT, and CELL and
// INFO by their arguments), with RAND and RANDARRAY, which draw anew at every recalculation as
// RANDBETWEEN does. SUMIF, volatile only for some arguments the page does not name, is left out. A
// workbook full of them recalculates slowly, and OFFSET and INDIRECT hide what a formula reads. Pure.

import { formulaTokens, isWhitespace } from "agentcalc/internal/formulaTokens";

const VOLATILE_FUNCTIONS: ReadonlySet<string> = new Set(["RAND", "RANDBETWEEN", "RANDARRAY", "NOW", "TODAY", "OFFSET", "INDIRECT", "CELL", "INFO"]);

/** Excel writes a newer function with this prefix in a file; the call is the same function. */
const FUTURE_PREFIX = "_XLFN.";

const calledName = (word: string): string => {
  const name = word.toUpperCase();
  return name.startsWith(FUTURE_PREFIX) ? name.slice(FUTURE_PREFIX.length) : name;
};

/** The volatile functions `formula` calls, each once, in the order they first appear. */
export function volatileCalls(formula: string): string[] {
  const tokens = formulaTokens(formula).filter((token) => !isWhitespace(token));
  const called = tokens.flatMap((token, index) =>
    token.kind === "word" && tokens[index + 1]?.text === "(" && VOLATILE_FUNCTIONS.has(calledName(token.text)) ? [calledName(token.text)] : [],
  );
  return [...new Set(called)];
}
