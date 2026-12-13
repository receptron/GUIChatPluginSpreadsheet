// The workbook part's `calcPr` written for iterative calculation, which SheetJS does not write. Pure: XML text in and out.

import type { IterationSettings } from "agentcalc/internal/iterationSettings";

// CT_Workbook's children that follow calcPr, so it goes before the first of them (ECMA-376 18.2.27).
const AFTER_CALC_PR =
  /<(?:oleSize|customWorkbookViews|pivotCaches|smartTagPr|smartTagTypes|webPublishing|fileRecoveryPr|webPublishObjects|extLst)\b|<\/workbook>/;
// CT_CalcPr has attributes only; a writer may still close it with an end tag.
const CALC_PR = /<calcPr\b([^>]*?)\s*(?:\/>|>[\s\S]*?<\/calcPr>)/;
const ITERATION_ATTRIBUTES = /\s+iterate(?:Count|Delta)?\s*=\s*(?:"[^"]*"|'[^']*')/g;

const iterationAttributes = ({ maxIterations, maxChange }: IterationSettings): string =>
  ` iterate="1" iterateCount="${maxIterations}" iterateDelta="${maxChange}"`;

/** `workbookXml` with a `calcPr` that iterates as `settings` say; a `calcPr` it had keeps its other attributes. */
export function withIterationCalcPr(workbookXml: string, settings: IterationSettings): string {
  const existing = CALC_PR.exec(workbookXml);
  if (existing) {
    const kept = (existing[1] ?? "").replace(ITERATION_ATTRIBUTES, "");
    return workbookXml.replace(CALC_PR, `<calcPr${kept}${iterationAttributes(settings)}/>`);
  }
  const next = AFTER_CALC_PR.exec(workbookXml);
  return next === null ? workbookXml : `${workbookXml.slice(0, next.index)}<calcPr${iterationAttributes(settings)}/>${workbookXml.slice(next.index)}`;
}
