// A column's outliers, by the rule OUTLIERS applies by default: beyond 1.5 interquartile ranges from
// the quartiles, the quartiles as pandas' quantile finds them. Pure.

import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import { percentileInclusive } from "agentcalc/internal/functions/analysis-math";
import { IQR_FENCE, LOWER_QUARTILE, UPPER_QUARTILE, outlierFlags } from "agentcalc/internal/functions/outliers-math";

/** The positions in `values` of its outliers, as OUTLIERS flags them; none when there are no values or the spread overflows. */
export function outlierIndices(values: readonly number[]): number[] {
  if (values.length === 0) return [];
  const flags = outlierFlags(values, "iqr", IQR_FENCE);
  if (isSpreadsheetErrorValue(flags)) return [];
  return flags.flatMap((flag, index) => (flag === true ? [index] : []));
}

/** Whether the middle half of `values` spans more than one value. */
const hasSpread = (values: readonly number[]): boolean => percentileInclusive([...values], LOWER_QUARTILE) !== percentileInclusive([...values], UPPER_QUARTILE);

/** The outliers a profile names: OUTLIERS' own, but none when the quartiles meet, where its fences
 *  would call every value off the most common one an outlier (a column of mostly 1s and a few 2s). */
export const profiledOutlierIndices = (values: readonly number[]): number[] => (hasSpread(values) ? outlierIndices(values) : []);
