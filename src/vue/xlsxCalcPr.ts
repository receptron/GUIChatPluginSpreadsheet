// The workbook part's `calcPr` written for iterative calculation, which SheetJS does not write. Pure: XML text in and out.

import type { IterationSettings } from "../engine/iterationSettings";

// CT_Workbook's children that follow calcPr, so it goes before the first of them (ECMA-376 18.2.27).
const AFTER_CALC_PR =
  /<(?:oleSize|customWorkbookViews|pivotCaches|smartTagPr|smartTagTypes|webPublishing|fileRecoveryPr|webPublishObjects|extLst)\b|<\/workbook>/;
const CALC_PR = /<calcPr\b[^>]*?(?:\/>|>[\s\S]*?<\/calcPr>)/;

const calcPrElement = ({ maxIterations, maxChange }: IterationSettings): string =>
  `<calcPr iterate="1" iterateCount="${maxIterations}" iterateDelta="${maxChange}"/>`;

/** `workbookXml` with a `calcPr` that iterates as `settings` say, in place of any it had. */
export function withIterationCalcPr(workbookXml: string, settings: IterationSettings): string {
  const element = calcPrElement(settings);
  if (CALC_PR.test(workbookXml)) return workbookXml.replace(CALC_PR, element);
  const next = AFTER_CALC_PR.exec(workbookXml);
  return next === null ? workbookXml : `${workbookXml.slice(0, next.index)}${element}${workbookXml.slice(next.index)}`;
}
