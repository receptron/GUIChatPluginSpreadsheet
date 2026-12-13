// The formula audit as the reply writes it. Always, a short note when Excel's default rules find
// something (inconsistent formulas and overrides, ranges omitting numbers); when the agent asks for
// `audit`, every finding of the sheets asked for, the empty-reference rule included. Bounded either way.

import { indexToColumn } from "agentcalc/internal/parser";
import { FORMULA_QUOTE_LIMIT } from "./calculationErrors";
import { cutText } from "./cutText";
import type { EmptyReference } from "./emptyReferences";
import type { SheetAudit } from "./formulaAudit";
import type { ReferencedArea } from "./formulaAreas";
import type { GridCell } from "./formulaPattern";
import { listedFew, ERROR_SAMPLES } from "./listedFew";
import type { OmittedCells } from "./omittedCells";
import type { PatternBreak } from "./patternBreaks";
import { reviewTexts } from "./auditReviewText";

/** How many findings a sheet of an asked-for audit names; the rest are counted. */
export const AUDIT_SAMPLES = 10;

const at = ({ row, col }: GridCell): string => `${indexToColumn(col)}${row + 1}`;
const quoted = (formula: string): string => cutText(formula, FORMULA_QUOTE_LIMIT);
const onSheet = (sheet: string | null, cell: GridCell): string => (sheet === null ? at(cell) : `${cutText(sheet)}!${at(cell)}`);
const rangeText = (first: GridCell, last: GridCell): string => (at(first) === at(last) ? at(first) : `${at(first)}:${at(last)}`);
const lastOf = (area: ReferencedArea): GridCell => ({ row: area.bottom, col: area.right });

const BREAK_WORDING: Record<PatternBreak["kind"], (written: string) => string> = {
  inconsistent: (written) => `${written} differs from`,
  "number in formula": (written) => `${written} writes a number where a cell is read by`,
  "typed number": (written) => `holds the number ${written} where formulas fill`,
};

function breakText(found: PatternBreak, prefix: string): string {
  const neighbours = found.pattern.toSorted((a, b) => a.row - b.row || a.col - b.col).map(at);
  const written = found.kind === "typed number" ? found.written : quoted(found.written);
  return `${prefix}${at(found.cell)} ${BREAK_WORDING[found.kind](written)} ${neighbours.join(" and ")}, whose pattern gives ${quoted(found.expected)} here`;
}

function omittedText({ cell, formula, read, reaching }: OmittedCells, prefix: string): string {
  const firstLeftOut = reaching.bottom === read.bottom ? { row: read.top, col: read.right + 1 } : { row: read.bottom + 1, col: read.left };
  const grown = rangeText({ row: reaching.top, col: reaching.left }, lastOf(reaching));
  return `${prefix}${at(cell)} ${quoted(formula)} leaves out ${rangeText(firstLeftOut, lastOf(reaching))}, next to its range and holding numbers (${grown}?)`;
}

const emptyText = (found: EmptyReference, prefix: string): string =>
  `${prefix}${at(found.cell)} ${quoted(found.formula)} reads ${listedFew(
    found.empty.map(({ sheet, cell }) => onSheet(sheet, cell)),
    ", ",
  )}, which ${found.empty.length === 1 ? "is" : "are"} empty`;

/** Each finding of a sheet as a phrase, its cells named with `prefix` (a sheet name and `!`, or ""). */
const findingTexts = (audit: SheetAudit, prefix: string): string[] => [
  ...audit.breaks.map((found) => breakText(found, prefix)),
  ...audit.omitted.map((found) => omittedText(found, prefix)),
  ...audit.empty.map((found) => emptyText(found, prefix)),
  ...(audit.review === undefined ? [] : reviewTexts(audit.review, prefix)),
];

const sheetPrefix = (name: string): string => `${cutText(name)}!`;

/** The always-on note: the first few findings of every sheet by Excel's default rules, or "" when there are none. */
export function formulaAuditNote(audits: readonly SheetAudit[]): string {
  const findings = audits.flatMap((audit) => findingTexts({ ...audit, empty: [] }, sheetPrefix(audit.sheet)));
  if (findings.length === 0) return "";
  return ` Excel's error checking would flag these formula cells: ${listedFew(findings, "; ")}. Send audit for each sheet's full list; leave a cell as it is when it is meant to differ.`;
}

/** The note for an asked-for audit: each sheet's findings, or that none were found. */
export function askedAuditNote(audits: readonly SheetAudit[], unknownSheets: readonly string[]): string {
  const unknown =
    unknownSheets.length === 0
      ? ""
      : ` audit names no sheet of this workbook: ${listedFew(
          unknownSheets.map((name) => `"${cutText(name)}"`),
          ", ",
        )}.`;
  const sentences = audits.flatMap((audit) => {
    const findings = findingTexts(audit, "");
    return findings.length === 0 ? [] : [` Sheet "${cutText(audit.sheet)}": ${listedFew(findings, "; ", AUDIT_SAMPLES)}.`];
  });
  const lead = " Formula audit, by Excel's error-checking rules (inconsistent formulas, ranges omitting adjacent numbers, references to empty cells):";
  const body =
    sentences.length === 0
      ? audits.length === 0
        ? ""
        : " nothing found."
      : listedFew(sentences, "", ERROR_SAMPLES, (count) => ` And ${count} more sheets with findings.`);
  return audits.length === 0 ? unknown : `${lead}${body}${unknown}`;
}
