// A formula as an OpenDocument spreadsheet stores it (OpenFormula, `of:=SUM([.A1:.B2];[$Data.C3])`), written
// in Excel's A1 syntax (`SUM(A1:B2,Data!C3)`) the import reads. Pure; a scan over the text, so a string
// literal is never changed, and null for anything it cannot read: a link to another file, a `#REF!`.

import { quotedSheetName } from "agentcalc/internal/sheetNameQuoting";
import { CELL, isSpanCell, type ReferenceEnd } from "./odsSpanCell";

// `of:=` and `ooow:=` hold OpenFormula; `msoxl:=` holds a formula in Excel's own syntax.
const NAMESPACE = /^([A-Za-z][\w-]*):(?==)/;
const EXCEL_NAMESPACE = "msoxl";
// Function names LibreOffice writes under a prefix: Excel's own functions, and the legacy distributions.
const FUNCTION_PREFIX = /^(?:COM\.MICROSOFT\.|LEGACY\.)/i;
// Functions OpenFormula names otherwise than Excel, as LibreOffice writes Excel's (checked over every function here).
const EXCEL_NAMES: Readonly<Record<string, string>> = { FORMULA: "FORMULATEXT", FDIST: "F.DIST", FINV: "F.INV", SKEWP: "SKEW.P" };
// A string literal, a bracketed reference (a sheet name in it may hold `]`), an error literal, a word, any other character.
const TOKEN =
  /"(?:[^"]|"")*"|\[[^\]']*(?:'[^']*(?:''[^']*)*'(?!')[^\]']*)*\]|#(?:NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|GETTING_DATA)|[A-Za-z_\\][\w.]*|[\s\S]/giy;
// Outside a string or reference: argument and column separator, row separator, union, intersection.
const OPERATORS: Readonly<Record<string, string>> = { ";": ",", "|": ";", "~": ",", "!": " " };
// A quote or bracket left as a token of its own was never closed.
const UNCLOSED = new Set(['"', "[", "]"]);
// One end of a reference: an optional sheet (`$` marks it absolute), then `.` and a cell, column or row, its letters
// in either case as LibreOffice reads them.
const END = String.raw`(?:\$?(?:'([^']*(?:''[^']*)*)'|([^.'[\]#:$][^.'[\]#:]*)))?\.(\$?[A-Za-z]+\$?\d+|\$?[A-Za-z]+|\$?\d+)`;
const REFERENCE = new RegExp(`^${END}(?::${END})?$`);
const COLUMN = /^\$?[A-Z]+$/;

const kindOf = (address: string): string => (CELL.test(address) ? "cell" : COLUMN.test(address) ? "column" : "row");

const endOf = (quoted: string | undefined, bare: string | undefined, address: string): ReferenceEnd => ({
  sheet: quoted === undefined ? (bare ?? null) : quoted.replaceAll("''", "'"),
  address: address.toUpperCase(),
});

/** The sheet part an Excel reference starts with: `Data!`, `'My data'!`, `First:Last!` across sheets, or none. */
function sheetPrefix(first: string | null, last: string | null): string {
  if (first === null) return "";
  if (last === null || last.toUpperCase() === first.toUpperCase()) return `${quotedSheetName(first)}!`;
  const bare = quotedSheetName(first) === first && quotedSheetName(last) === last;
  const span = `${first}:${last}`;
  return bare ? `${span}!` : `'${span.replaceAll("'", "''")}'!`;
}

/** The inside of a bracketed reference (`.A1`, `$'My data'.A1:.B2`) in Excel's syntax, or null when it is not one
 *  this reads: a `#REF!`, a link to another file, ends of different kinds. */
export function excelReference(inside: string): string | null {
  const match = REFERENCE.exec(inside);
  if (match === null) return null;
  const [, firstQuoted, firstBare, firstAddress = "", lastQuoted, lastBare, lastAddress] = match;
  const first = endOf(firstQuoted, firstBare, firstAddress);
  if (lastAddress === undefined) return `${sheetPrefix(first.sheet, null)}${first.address}`;
  const last = endOf(lastQuoted, lastBare, lastAddress);
  if (kindOf(first.address) !== kindOf(last.address) || (first.sheet === null && last.sheet !== null)) return null;
  if (isSpanCell(first, last)) return `${sheetPrefix(first.sheet, last.sheet)}${first.address}`;
  return `${sheetPrefix(first.sheet, last.sheet)}${first.address}:${last.address}`;
}

/** A function's name as Excel spells it. */
const excelName = (name: string): string => {
  const unprefixed = name.replace(FUNCTION_PREFIX, "");
  return EXCEL_NAMES[unprefixed.toUpperCase()] ?? unprefixed;
};

/** One token of an OpenFormula in Excel's syntax, or null when it cannot be read; `next` is the token after it. */
function excelToken(token: string, next: string | undefined): string | null {
  if (UNCLOSED.has(token)) return null;
  if (token.startsWith("[")) return excelReference(token.slice(1, -1));
  if (token.startsWith('"') || token.startsWith("#")) return token;
  return OPERATORS[token] ?? (next === "(" ? excelName(token) : token);
}

/** The body of an OpenFormula (after `=`) in Excel's syntax, or null when a part of it cannot be read. */
function excelBody(body: string): string | null {
  const tokens = body.match(TOKEN) ?? [];
  const written = tokens.map((token, index) => excelToken(token, tokens[index + 1]));
  return written.every((token): token is string => token !== null) ? written.join("") : null;
}

/** A formula an .ods file stores, in Excel's A1 syntax without the leading `=`, or null when it cannot be read. */
export function excelFormulaOfOds(stored: string): string | null {
  const namespace = NAMESPACE.exec(stored)?.[1];
  const formula = namespace === undefined ? stored : stored.slice(namespace.length + 1);
  const body = formula.replace(/^==?/, "");
  if (body.trim() === "") return null;
  return namespace?.toLowerCase() === EXCEL_NAMESPACE ? body : excelBody(body);
}
