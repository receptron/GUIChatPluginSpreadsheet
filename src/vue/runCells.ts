// A text cell's rich text (`runs`, cellRuns.ts) as the card draws it: the cell's text as one span per run, each in
// the font parts its run sets over the cell's style. A cell's text is replaced only where the rendered table shows
// exactly the runs' text, so a number format that rewrites the text leaves it plain. Pure.

import { readCellRuns, splitsCharacter, type CellRun, type RunStyle } from "../core/cellRuns";
import type { RunOverlay } from "./styledCells";
import { readCellStyle, type CellStyle } from "../core/cellStyle";
import { runCss } from "./cellStyleCss";
import { byCellId, cellContents, withCellContent } from "./cellSpans";
import { strikesInside, struckHtml } from "./struckCells";
// SheetJS's sheet_to_html escapes these, writes a line break as <br/> and any other control character as a hex reference.
const HTML_ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;", "\n": "<br/>" };
const HEX = 16;
const REFERENCE_DIGITS = 4;

/** A control character as SheetJS writes it: `&#x0009;` for a tab. */
const controlReference = (character: string): string => `&#x${character.charCodeAt(0).toString(HEX).padStart(REFERENCE_DIGITS, "0")};`;

/** `text` as SheetJS's sheet_to_html writes a cell's text. */
export const htmlText = (text: string): string =>
  text.replace(/[&<>"']|[^\u0020-\u{10ffff}]/gu, (character) => HTML_ESCAPES[character] ?? controlReference(character));

/** What the card draws for a rich text cell: its text as rendered, and the spans that replace it. */
export interface DrawnRuns {
  text: string;
  html: string;
}

/** A run as a span, with its run's CSS over the cell's style and the parts drawn over every run (`ruled`). */
function runSpan(run: CellRun, style: CellStyle | null, ruled: RunStyle): string {
  const parts = { ...run.s, ...ruled };
  const css = runCss(parts, style);
  const text = strikesInside({ ...style, ...parts }) ? struckHtml(htmlText(run.t)) : htmlText(run.t);
  return css === "" ? `<span>${text}</span>` : `<span style="${css}">${text}</span>`;
}

/** A cell's runs as spans, or null once they pass `room` characters; spans are not built past it. */
function runsHtml(runs: readonly CellRun[], style: CellStyle | null, ruled: RunStyle, room: number): string | null {
  const spans: string[] = [];
  const drawn = { length: 0 };
  const fits = runs.every((run) => {
    const span = runSpan(run, style, ruled);
    drawn.length += span.length;
    spans.push(span);
    return drawn.length <= room;
  });
  return fits ? spans.join("") : null;
}

const NO_OVERLAY: RunOverlay = { parts: {} };

/** The most characters of spans the card draws runs as: past it, a cell's text is drawn plain in its own style, so a
 *  sheet of many cells sharing long runs still renders. */
export const MAX_DRAWN_RUN_HTML = 32_000_000;

/** How many more characters of spans the card draws. */
interface DrawBudget {
  left: number;
}

/** Each stored cell with runs to draw, by its id in the rendered table, each drawn under what `overlayAt` lays over its
 *  runs, while `budget` has room for their spans. */
export const cellRuns = (
  stored: readonly (readonly unknown[])[],
  overlayAt: (row: number, col: number) => RunOverlay = () => NO_OVERLAY,
  budget: DrawBudget = { left: MAX_DRAWN_RUN_HTML },
): ReadonlyMap<string, DrawnRuns> =>
  byCellId(stored, (cell, { row, col }) => {
    if (budget.left <= 0) return null;
    const { runs } = readCellRuns(cell);
    if (runs === null || splitsCharacter(runs)) return null;
    const { parts, fill } = overlayAt(row, col);
    const style = readCellStyle(cell["s"]).style;
    const html = runsHtml(runs, fill === undefined ? style : { ...style, fill }, parts, budget.left);
    budget.left = html === null ? 0 : budget.left - html.length;
    return html === null ? null : { text: htmlText(runs.map((run) => run.t).join("")), html };
  });

/** The rich text cells of `html`, a table rendered with sheetHeadings' ids, that are drawn as their runs: those whose
 *  rendered text is exactly their runs' text. */
export function fittingRuns(html: string, drawn: ReadonlyMap<string, DrawnRuns>): ReadonlyMap<string, DrawnRuns> {
  if (drawn.size === 0) return drawn;
  const contents = cellContents(html);
  return new Map([...drawn].filter(([id, runs]) => contents.get(id) === runs.text));
}

/** `html`, a table rendered with sheetHeadings' ids, with each rich text cell's text drawn as its runs. */
export function withRunText(html: string, drawn: ReadonlyMap<string, DrawnRuns>): string {
  if (drawn.size === 0) return html;
  return withCellContent(html, (id, content) => {
    const runs = drawn.get(id);
    return runs === undefined || runs.text !== content ? null : runs.html;
  });
}
