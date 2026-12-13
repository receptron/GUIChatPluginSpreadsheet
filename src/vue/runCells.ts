// A text cell's rich text (`runs`, cellRuns.ts) as the card draws it: the cell's text as one span per run, each in
// the font parts its run sets over the cell's style. A cell's text is replaced only where the rendered table shows
// exactly the runs' text, so a number format that rewrites the text leaves it plain. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { readCellRuns, type CellRun } from "../core/cellRuns";
import { readCellStyle, type CellStyle } from "../core/cellStyle";
import { runCss } from "./cellStyleCss";
import { cellIdOf } from "./sheetHeadings";

const CELL = /<td([^>]*)>([\s\S]*?)<\/td>/g;
const ID_ATTRIBUTE = /(?:^|\s)id="([^"]*)"/;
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
      return css === "" ? `<span>${htmlText(run.t)}</span>` : `<span style="${css}">${htmlText(run.t)}</span>`;
    })
    .join("");
}

/** Whether a stored cell has runs the card draws. */
export const hasRuns = (cell: unknown): boolean => readCellRuns(cell).runs !== null;

/** Each stored cell with runs to draw, by its id in the rendered table. */
export function cellRuns(stored: readonly (readonly unknown[])[]): ReadonlyMap<string, DrawnRuns> {
  const entries = stored.flatMap((row, rowIndex) =>
    row.flatMap((cell, col): [string, DrawnRuns][] => {
      const { runs } = readCellRuns(cell);
      if (runs === null || !isRecord(cell)) return [];
      const text = htmlText(runs.map((run) => run.t).join(""));
      return [[cellIdOf({ row: rowIndex, col }), { text, html: runsHtml(runs, readCellStyle(cell["s"]).style) }]];
    }),
  );
  return new Map(entries);
}

/** `html`, a table rendered with sheetHeadings' ids, with each rich text cell's text drawn as its runs. */
export function withRunText(html: string, drawn: ReadonlyMap<string, DrawnRuns>): string {
  if (drawn.size === 0) return html;
  return html.replace(CELL, (whole, attributes: string, content: string) => {
    const id = ID_ATTRIBUTE.exec(attributes)?.[1];
    const runs = id === undefined ? undefined : drawn.get(id);
    return runs === undefined || runs.text !== content ? whole : `<td${attributes}>${runs.html}</td>`;
  });
}
