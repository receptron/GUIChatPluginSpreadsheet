// The iterative-calculation setting an .xlsx workbook holds in `calcPr` (ECMA-376 CT_CalcPr), as this
// workbook stores it. SheetJS hands the element's attributes over as their text.

import { isRecord } from "agentcalc/internal/guards";
import type { IterationSpec } from "agentcalc/internal/iterationSettings";

const isOn = (value: unknown): boolean => value === true || value === "1" || value === "true";

const numberOf = (value: unknown): number | undefined => {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : undefined;
};

/** The setting `calcPr` turns on, or null when it does not iterate; a count or change it lacks is left to the default. */
export function calcPrIteration(calcPr: unknown): IterationSpec | null {
  if (!isRecord(calcPr) || !isOn(calcPr["iterate"])) return null;
  const maxIterations = numberOf(calcPr["iterateCount"]);
  const maxChange = numberOf(calcPr["iterateDelta"]);
  return { enabled: true, ...(maxIterations === undefined ? {} : { maxIterations }), ...(maxChange === undefined ? {} : { maxChange }) };
}
