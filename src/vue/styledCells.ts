// The inline style each cell of the shown sheet is drawn with: its own style (`s`), what its conditional
// formats draw over it, and the colour its number format draws its value in (a spilled cell shows in its formula's format, as it does on the
// card). Put on the rendered table by cell id, before sorting or filtering moves its rows. Pure.

import { readCellStyle, type CellStyle } from "../core/cellStyle";
import type { RuleLook } from "../core/conditionalLooks";
import { mergedLook } from "../core/styleMerge";
import { formatCodeColour, type StyleColour } from "../core/styleColour";
import { runParts, type RunStyle } from "../core/cellRuns";
import { isRecord } from "agentcalc/internal/guards";
import { formatColourOf } from "agentcalc/internal/formatSectionColour";
import type { SpillArea } from "agentcalc/internal/spillAreas";
import { cellStyleCss } from "./cellStyleCss";
import { cellIdOf, TABLE_ID } from "./sheetHeadings";

/** The shown sheet as stored, and its values and spills before display formatting. */
export interface StyleSheet {
  stored: readonly (readonly unknown[])[];
  values: readonly (readonly unknown[])[];
  spills: readonly SpillArea[];
  /** What the sheet's conditional formats draw, by `row,col` (conditionalLooks.ts). */
  looks?: ReadonlyMap<string, RuleLook>;
  /** The cells drawn as their runs (runCells.ts' fittingRuns), by id. */
  drawnAsRuns?: ReadonlyMap<string, unknown>;
}

const CELL_ID_ATTRIBUTE = new RegExp(`id="(${TABLE_ID}-[A-Z]+[1-9]\\d*)"`, "g");
// A colour bracket, in half or full width; a format without one draws no colour.
const BRACKET = /[[［]/;

const formatOf = (cell: unknown): string => (isRecord(cell) && typeof cell["f"] === "string" ? cell["f"] : "");

/** Whether a cell format of `stored` can draw a colour, so the values are needed to know which. */
export const drawsFormatColours = (stored: readonly (readonly unknown[])[]): boolean =>
  stored.some((row) => Array.isArray(row) && row.some((cell) => BRACKET.test(formatOf(cell))));

/** The format each spilled cell without its own shows in: its formula's, by `row,col`. */
function spilledFormats(sheet: StyleSheet): ReadonlyMap<string, string> {
  const formats = new Map<string, string>();
  sheet.spills.forEach(({ anchor, area }) => {
    const format = formatOf(sheet.stored[anchor.row]?.[anchor.col]);
    if (format === "") return;
    Array.from({ length: area.bottom - area.top + 1 }, (_, dr) =>
      Array.from({ length: area.right - area.left + 1 }, (__, dc) => formats.set(`${area.top + dr},${area.left + dc}`, format)),
    );
  });
  return formats;
}

/** A rich text cell's style without its lines, which its runs draw (runCells.ts): a line on the cell would run under every run. */
function withoutRunLines(style: CellStyle | null, drawnAsRuns: boolean): CellStyle | null {
  if (style === null || !drawnAsRuns) return style;
  return Object.fromEntries(Object.entries(style).filter(([part]) => part !== "underline" && part !== "strike"));
}

/** What draws over a rich text cell's runs, as over the cell's own style, and the fill a rule draws the cell on. */
export interface RunOverlay {
  parts: RunStyle;
  fill?: StyleColour;
}

/** What draws over the runs of the cell at `row`, `col`: a rule's colour, bold and italic, else its number format's colour. */
export function runOverlayAt(sheet: StyleSheet, row: number, col: number): RunOverlay {
  const format = formatOf(sheet.stored[row]?.[col]);
  const named = format === "" ? null : formatColourOf(format, sheet.values[row]?.[col]);
  const look = sheet.looks?.get(`${row},${col}`);
  const merged = mergedLook(null, look?.style, named === null ? null : formatCodeColour(named));
  const parts = runParts({ ...(merged.formatColour === null ? {} : { color: merged.formatColour }), ...merged.style });
  return look?.style.fill === undefined ? { parts } : { parts, fill: look.style.fill };
}

/** The CSS for the cell at `row`, `col`; "" for none. */
function cssAt(sheet: StyleSheet, spilled: ReadonlyMap<string, string>, row: number, col: number): string {
  const cell = sheet.stored[row]?.[col];
  const format = formatOf(cell) || (spilled.get(`${row},${col}`) ?? "");
  const named = format === "" ? null : formatColourOf(format, sheet.values[row]?.[col]);
  const style = isRecord(cell) ? withoutRunLines(readCellStyle(cell["s"]).style, sheet.drawnAsRuns?.has(cellIdOf({ row, col })) === true) : null;
  const look = sheet.looks?.get(`${row},${col}`);
  const merged = mergedLook(style, look?.style, named === null ? null : formatCodeColour(named));
  return cellStyleCss(merged.style, merged.formatColour, look?.bar, look?.icon);
}

/** Each styled cell's inline CSS, by its id in the rendered table. */
export function cellStyles(sheet: StyleSheet): ReadonlyMap<string, string> {
  const spilled = spilledFormats(sheet);
  const rows = Math.max(sheet.stored.length, sheet.values.length);
  const width = (row: number): number => Math.max(sheet.stored[row]?.length ?? 0, sheet.values[row]?.length ?? 0);
  const entries = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: width(row) }, (__, col) => [cellIdOf({ row, col }), cssAt(sheet, spilled, row, col)] as const),
  );
  return new Map(entries.flat().filter(([, css]) => css !== ""));
}

/** `html`, a table rendered with sheetHeadings' ids, with each styled cell given its inline style. */
export function withCellStyles(html: string, styles: ReadonlyMap<string, string>): string {
  if (styles.size === 0) return html;
  return html.replace(CELL_ID_ATTRIBUTE, (attribute, id: string) => {
    const css = styles.get(id);
    return css === undefined ? attribute : `${attribute} style="${css}"`;
  });
}
