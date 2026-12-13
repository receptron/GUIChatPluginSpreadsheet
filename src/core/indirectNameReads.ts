// The defined names a formula may read through INDIRECT: a text the formula writes that spells a name, alone or after
// `Sheet!`. Which text reaches INDIRECT is not followed; any such text in a formula calling INDIRECT counts, so a
// name not kept freezes the formula rather than leave it answering #REF!. Pure.

import { isOther, type FormulaToken } from "agentcalc/internal/formulaTokens";
import { STORED_PREFIXES } from "./storedPrefixes";

export interface IndirectRead {
  /** The name as the text spells it. */
  name: string;
  /** The sheet qualifying it (`Model!Rate`), or null. */
  sheet: string | null;
}

const callsIndirect = (tokens: readonly FormulaToken[]): boolean =>
  tokens.some(
    (token, index) => token.kind === "word" && token.text.replace(STORED_PREFIXES, "").toUpperCase() === "INDIRECT" && isOther(tokens[index + 1], "("),
  );

/** A quoted sheet's name without its quotes (`'Q1 Data'`), or the text as it is. */
const unquotedSheet = (text: string): string =>
  text.length > 1 && text.startsWith("'") && text.endsWith("'") ? text.slice(1, -1).replaceAll("''", "'") : text;

/** A text token's content as a name and its sheet. */
function readOf(token: FormulaToken): IndirectRead {
  const content = token.text.slice(1, -1).replaceAll('""', '"').trim();
  const bang = content.lastIndexOf("!");
  return bang === -1 ? { name: content, sheet: null } : { name: content.slice(bang + 1), sheet: unquotedSheet(content.slice(0, bang)) };
}

/** The names of `names` (upper-case) `tokens` may read through INDIRECT; none when the formula does not call it. */
export function indirectNameReads(tokens: readonly FormulaToken[], names: ReadonlySet<string>): IndirectRead[] {
  const solid = tokens.filter((token) => token.text.trim() !== "");
  if (names.size === 0 || !callsIndirect(solid)) return [];
  return solid.flatMap((token) => (token.kind === "text" ? [readOf(token)] : [])).filter((read) => names.has(read.name.toUpperCase()));
}
