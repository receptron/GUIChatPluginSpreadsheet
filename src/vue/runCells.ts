// A text cell's rich text (`runs`, cellRuns.ts) as the card draws it: the cell's text as one span per run, each in
// the font parts its run sets over the cell's style. A cell's text is replaced only where the rendered table shows
// exactly the runs' text, so a number format that rewrites the text leaves it plain. Pure.

import { readCellRuns, type CellRun } from "../core/cellRuns";
import { readCellStyle, type CellStyle } from "../core/cellStyle";
import { runCss } from "./cellStyleCss";
import { byCellId, withCellContent } from "./cellSpans";
import { strikesInside, struckHtml } from "./struckCells";
// SheetJS's sheet_to_html escapes these, and writes a line break as <br/>.
const HTML_ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;", "\n": "<br/>" };

/** `text` as SheetJS's sheet_to_html writes a cell's text. */
export const htmlText = (text: string): string => text.replace(/[&<>"'\n]/g, (character) => HTML_ESCAPES[character] ?? character);

/** What the card draws for a rich text cell: its text as rendered, and the spans that replace it. */
export interface DrawnRuns {
  text: string;
  html: string;
}

/** A cell's runs as spans, each with its run's CSS over the cell's style. */
function runsHtml(runs: readonly CellRun[], style: CellStyle | null): string {
  return runs
    .map((run) => {
      const css = runCss(run.s ?? {}, style);
      const text = strikesInside({ ...style, ...run.s }) ? struckHtml(htmlText(run.t)) : htmlText(run.t);
      return css === "" ? `<span>${text}</span>` : `<span style="${css}">${text}</span>`;
    })
    .join("");
}

/** Whether a stored cell has runs the card draws. */
export const hasRuns = (cell: unknown): boolean => readCellRuns(cell).runs !== null;

/** Each stored cell with runs to draw, by its id in the rendered table. */
export const cellRuns = (stored: readonly (readonly unknown[])[]): ReadonlyMap<string, DrawnRuns> =>
  byCellId(stored, (cell) => {
    const { runs } = readCellRuns(cell);
    if (runs === null) return null;
    return { text: htmlText(runs.map((run) => run.t).join("")), html: runsHtml(runs, readCellStyle(cell["s"]).style) };
  });

/** `html`, a table rendered with sheetHeadings' ids, with each rich text cell's text drawn as its runs. */
export function withRunText(html: string, drawn: ReadonlyMap<string, DrawnRuns>): string {
  if (drawn.size === 0) return html;
  return withCellContent(html, (id, content) => {
    const runs = drawn.get(id);
    return runs === undefined || runs.text !== content ? null : runs.html;
  });
}
