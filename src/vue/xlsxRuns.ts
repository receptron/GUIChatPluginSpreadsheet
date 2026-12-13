// A text cell's runs (cellRuns.ts) written into a worksheet part as an inline rich string (ECMA-376 §18.4: `<is>`, one
// `<r>` per run). A run with font parts of its own gets a whole font (`<rPr>`): the cell's font with the run's parts
// laid over it, since Excel reads a run's font as complete; a run in the cell's own font gets none. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { indexToColumn } from "agentcalc/internal/parser";
import { readCellRuns, runParts, type CellRun } from "../core/cellRuns";
import { readCellStyle, type CellStyle } from "../core/cellStyle";
import { xmlText } from "../core/odsXml";
import { fontPartsXml } from "./xlsxStyles";

const CELL = /<c r="([A-Z]+\d+)"([^>]*?)(\/>|>[\s\S]*?<\/c>)/g;
const TYPE_ATTRIBUTE = /\s+t="[^"]*"/;

/** One run as `<r>`: its font laid over the cell's when it sets parts of its own, and its text with its spaces kept. */
function runXml(run: CellRun, cellFont: CellStyle): string {
  const font = run.s === undefined ? "" : `<rPr>${fontPartsXml({ ...cellFont, ...run.s }, "rFont")}</rPr>`;
  return `<r>${font}<t xml:space="preserve">${xmlText(run.t)}</t></r>`;
}

/** A cell's runs as the `<is>` element of an inline string. */
export const inlineStringXml = (runs: readonly CellRun[], cellStyle: CellStyle | null): string =>
  `<is>${runs.map((run) => runXml(run, runParts(cellStyle))).join("")}</is>`;

/** Each cell of `data` with runs to draw, by A1 address, as its `<is>` element. */
export function sheetRunsXml(data: readonly (readonly unknown[])[]): ReadonlyMap<string, string> {
  const entries = data.flatMap((row, rowIndex) =>
    (Array.isArray(row) ? row : []).flatMap((cell: unknown, col): [string, string][] => {
      const { runs } = readCellRuns(cell);
      if (runs === null || !isRecord(cell)) return [];
      const style = readCellStyle(cell["s"]).style;
      return [[`${indexToColumn(col)}${rowIndex + 1}`, inlineStringXml(runs, style)]];
    }),
  );
  return new Map(entries);
}

/** `sheetXml` with each cell `runs` names written as an inline string, its other attributes (its format) kept. */
export function withRunsXml(sheetXml: string, runs: ReadonlyMap<string, string>): string {
  if (runs.size === 0) return sheetXml;
  return sheetXml.replace(CELL, (whole, ref: string, attributes: string) => {
    const inline = runs.get(ref);
    return inline === undefined ? whole : `<c r="${ref}"${attributes.replace(TYPE_ATTRIBUTE, "")} t="inlineStr">${inline}</c>`;
  });
}
