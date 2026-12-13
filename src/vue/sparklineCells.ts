// The rendered table with each SPARKLINE cell's chart drawn in it. The cell is found by the id
// SheetJS gives it (sheetHeadings.ts); its text is the "" SPARKLINE answers, so the chart replaces nothing.

import type { SparklineCell } from "agentcalc/internal/sparklineCells";
import { cellIdOf } from "./sheetHeadings";
import { sparklineSvg } from "./sparklineSvg";

const CELL = /<td([^>]*)>([\s\S]*?)<\/td>/g;
const ID_ATTRIBUTE = /(?:^|\s)id="([^"]*)"/;

/** `html` with the chart of every cell in `sparklines` drawn in its empty `<td>`. A chart for a cell the
 *  table does not have, or one whose cell shows text, changes nothing. */
export function withSparklines(html: string, sparklines: readonly SparklineCell[]): string {
  if (sparklines.length === 0) return html;
  const chartById = new Map(sparklines.map((cell) => [cellIdOf(cell), cell.chart]));
  return html.replace(CELL, (whole, attributes: string, content: string) => {
    const id = ID_ATTRIBUTE.exec(attributes)?.[1];
    const chart = id === undefined ? undefined : chartById.get(id);
    if (chart === undefined || content !== "") return whole;
    return `<td${attributes} data-sparkline="${chart.options.chartType}">${sparklineSvg(chart)}</td>`;
  });
}
