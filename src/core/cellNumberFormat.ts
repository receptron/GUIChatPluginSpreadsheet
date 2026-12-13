/**
 * The number format a cell shows in, as the card decides it and the .xlsx download writes it: its own format,
 * its table's anchor's, the one its written text implies, or the one its formula implies. Pure.
 */

import { dateFormat, impliedFormatOf } from "agentcalc/internal/impliedFormat";
import type { CellValue } from "agentcalc/internal/types";
import { isRecord } from "agentcalc/internal/guards";
import { writtenEntry } from "agentcalc/internal/writtenEntry";

/** A cell as written: its formula (null for none) and its number format ("" for none). */
export function writtenOf(stored: unknown): { formula: string | null; format: string } {
  const source = isRecord(stored) ? stored["v"] : stored;
  const format = isRecord(stored) && typeof stored["f"] === "string" ? stored["f"] : "";
  const formula = typeof source === "string" && source.startsWith("=") ? source : null;
  return { formula, format };
}

/** The format for a date written as text (`"2025-01-03"`), which the engine holds as its serial. */
function writtenDateFormat(serial: number): string {
  if (Number.isInteger(serial)) return "yyyy-mm-dd";
  return serial < 1 ? "h:mm:ss" : "yyyy-mm-dd h:mm:ss";
}

/** The format of a value written as text, as the engine read it before calculating: a date's, or the
 *  one that shows a number as written (`"1,200"`, `"25%"`; see writtenNumber.ts). */
function writtenTextFormat(stored: unknown, serial: number, preferDDMMYYYY: boolean): string | undefined {
  const source = isRecord(stored) ? stored["v"] : stored;
  const entry = typeof source === "string" ? writtenEntry(source, isRecord(stored) ? stored["f"] : undefined, preferDDMMYYYY) : null;
  return entry?.kind === "number" ? (entry.format ?? undefined) : writtenDateFormat(serial);
}

interface FormatSource {
  stored: unknown;
  value: CellValue | null | undefined;
  shown: unknown;
  /** The formula that decides the cell's shown format: its own, or its table's anchor's. */
  formula: string | null;
  /** Its table's anchor's format, which a spilled cell without one of its own shows in ("" for none). */
  anchorFormat?: string;
  preferDDMMYYYY: boolean;
}

/** The number format a number cell shows in, as the card decides it, or undefined for General. */
export function numberFormatOf({ stored, value, shown, formula, anchorFormat = "", preferDDMMYYYY }: FormatSource): string | undefined {
  if (typeof value !== "number") return undefined;
  const format = writtenOf(stored).format || anchorFormat;
  if (format !== "") return format;
  if (typeof shown !== "string") return undefined;
  if (formula === null) return writtenTextFormat(stored, value, preferDDMMYYYY);
  return impliedFormatOf(formula.replace(/^=/, ""), preferDDMMYYYY) ?? dateFormat(preferDDMMYYYY);
}
