// The sheet names Excel does not allow, for the reply to the agent that wrote them. A workbook holding
// one shows here, but its Download to Excel fails, and an agent naming a sheet for a quarter writes
// `Q1/Q2` or `Revenue: 2024` without knowing. Rules from Microsoft's "Rename a worksheet".

import { cutText } from "./cutText";
import { listedFew } from "./listedFew";

/** The most characters Excel allows in a sheet name. */
export const SHEET_NAME_MAX_LENGTH = 31;
/** Characters Excel does not allow anywhere in a sheet name. */
export const SHEET_NAME_FORBIDDEN = [":", "\\", "/", "?", "*", "[", "]"] as const;
/** A name Excel keeps for itself, in any case. */
const RESERVED_NAME = "history";
const APOSTROPHE = "'";

const quoted = (name: string): string => JSON.stringify(cutText(name));

/** Why Excel does not allow `name` on its own, or null when it does. */
function ownProblem(name: string): string | null {
  if (name === "") return "is blank";
  if (name.length > SHEET_NAME_MAX_LENGTH) return `is longer than ${SHEET_NAME_MAX_LENGTH} characters`;
  const forbidden = SHEET_NAME_FORBIDDEN.filter((character) => name.includes(character));
  if (forbidden.length > 0) return `holds ${forbidden.join(" ")}`;
  if (name.startsWith(APOSTROPHE) || name.endsWith(APOSTROPHE)) return "begins or ends with an apostrophe";
  if (name.toLowerCase() === RESERVED_NAME) return "is a name Excel keeps for itself";
  return null;
}

/** The earlier name `name` repeats ignoring case, or null when it is the first of its spelling. */
function repeated(names: readonly string[], index: number): string | null {
  const folded = names[index]?.toLowerCase();
  return names.slice(0, index).find((earlier) => earlier.toLowerCase() === folded) ?? null;
}

/** One sentence for each sheet name Excel does not allow, saying which rule it breaks. */
export function sheetNameProblems(names: readonly string[]): string[] {
  return names.flatMap((name, index) => {
    const own = ownProblem(name);
    if (own !== null) return [`${quoted(name)} ${own}`];
    const earlier = repeated(names, index);
    return earlier === null ? [] : [`${quoted(name)} differs from ${quoted(earlier)} only in case`];
  });
}

/** The reply's sentence about them, or "" when every name is allowed. */
export function sheetNameNote(problems: readonly string[]): string {
  if (problems.length === 0) return "";
  return ` Excel does not allow these sheet names, so the workbook cannot be downloaded as Excel until they are renamed (rename the sheet and every formula that names it): ${listedFew(problems, "; ")}.`;
}

/** Why `name` cannot be given to a sheet beside sheets named `otherNames`, or null when it can. */
export function sheetNameProblem(name: string, otherNames: readonly string[]): string | null {
  const own = ownProblem(name);
  if (own !== null) return `${quoted(name)} ${own}`;
  const clash = otherNames.find((other) => other.toLowerCase() === name.toLowerCase());
  return clash === undefined ? null : `${quoted(name)} is already the name of a sheet (${quoted(clash)}; names are compared without case)`;
}
