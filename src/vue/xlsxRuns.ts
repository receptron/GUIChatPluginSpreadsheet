// A text cell's runs (cellRuns.ts) written into a worksheet part as an inline rich string (ECMA-376 §18.4: `<is>`, one
// `<r>` per run). A run with font parts of its own gets a whole font (`<rPr>`): the cell's font with the run's parts
// laid over it, since Excel reads a run's font as complete; a run in the cell's own font gets none. A run's text is
// written as ST_Xstring, so a character XML cannot hold, or text that reads as a code, opens as itself. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { indexToColumn } from "agentcalc/internal/parser";
import { joinedText, readCellRuns, runParts, type CellRun } from "../core/cellRuns";
import { readCellStyle, type CellStyle } from "../core/cellStyle";
import { xmlText } from "../core/odsXml";
import { CODE_LOOKAHEAD, encodedCharacters } from "../core/xmlCodedCharacters";
import { fontPartsXml } from "./xlsxStyles";

const CELL = /<c r="([A-Z]+\d+)"([^>]*?)(\/>|>[\s\S]*?<\/c>)/g;
const TYPE_ATTRIBUTE = /\s+t="[^"]*"/;

/** One run as `<r>`: its font laid over the cell's when it sets parts of its own, and its text, coded against the
 *  text of the runs after it (`following`), with its spaces kept. */
function runXml(run: CellRun, cellFont: CellStyle, following: string): string {
  const font = run.s === undefined ? "" : `<rPr>${fontPartsXml({ ...cellFont, ...run.s }, "rFont")}</rPr>`;
  return `<r>${font}<t xml:space="preserve">${xmlText(encodedCharacters(run.t, following))}</t></r>`;
}

/** A cell's runs as the `<is>` element of an inline string. */
export function inlineStringXml(runs: readonly CellRun[], cellStyle: CellStyle | null): string {
  const joined = runs.map((run) => run.t).join("");
  const ends = runs.reduce<number[]>((places, run) => {
    places.push((places.at(-1) ?? 0) + run.t.length);
    return places;
  }, []);
  return `<is>${runs.map((run, index) => runXml(run, runParts(cellStyle), joined.slice(ends[index], (ends[index] ?? 0) + CODE_LOOKAHEAD))).join("")}</is>`;
}

/** Each cell of `data` with runs to draw, by A1 address, as its `<is>` element; a cell the written sheet shows another
 *  text in (`writtenText`, as a table header made unique) keeps that text. */
export function sheetRunsXml(
  data: readonly (readonly unknown[])[],
  writtenText: (ref: string) => string | undefined = () => undefined,
): ReadonlyMap<string, string> {
  const entries = data.flatMap((row, rowIndex) =>
    (Array.isArray(row) ? row : []).flatMap((cell: unknown, col): [string, string][] => {
      const { runs } = readCellRuns(cell);
      const ref = `${indexToColumn(col)}${rowIndex + 1}`;
      const written = writtenText(ref);
      if (runs === null || !isRecord(cell) || (written !== undefined && written !== joinedText(runs))) return [];
      return [[ref, inlineStringXml(runs, readCellStyle(cell["s"]).style)]];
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
