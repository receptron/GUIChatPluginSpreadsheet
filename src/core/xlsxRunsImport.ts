// An opened .xlsx's rich text: each text cell whose string is written as runs (ECMA-376 §18.4: a shared string `<si>`
// or an inline string `<is>`, each `<r>` with its `<rPr>` font and `<t>` text), as the runs of that cell here. A run's
// font is read as a cell format's font is, then as the parts it sets over the cell's style (xlsxRunStyle.ts). Phonetic
// runs (`<rPh>`) are not read. Pure: the package's parts in.

import { isRecord } from "agentcalc/internal/guards";
import { joinedText, runsFit, storedRunsOf, type CellRun } from "./cellRuns";
import type { SpreadsheetSheet, StorableCell } from "./types";
import type { CellStyle } from "./cellStyle";
import { attributesOf, decodedXml, partName } from "./xlsxDataTableImport";
import { fontOf, type Font } from "./xlsxFontImport";
import { writtenRows, type WrittenCell } from "./xlsxProtectionImport";
import { runStyleOver } from "./xlsxRunStyle";
import { withLineFeeds } from "./runLineFeeds";
import type { ImportedFormat, StyleLoss } from "./xlsxStyleImport";
import { decodedCharacters } from "./xmlCodedCharacters";
import { elementsOf, firstElementOf } from "./xmlElements";

/** A run as the file writes it: its font's markup (null for none) and its text. */
export interface WrittenRun {
  font: string | null;
  text: string;
}

/** A cell's runs as placed on its sheet. */
export interface PlacedRuns {
  row: number;
  col: number;
  runs: CellRun[];
}

const CELL_DEFAULT_FORMAT = "0";

/** A `<t>`'s text: XML's references read, then OOXML's `_xHHHH_` characters. */
const textOf = (content: string | undefined): string => decodedCharacters(decodedXml(content ?? ""));

/** A string item's (`<si>`, `<is>`) runs, or null for a plain string. */
export function writtenRuns(item: string): WrittenRun[] | null {
  const runs = elementsOf(item, "r").map(({ content }) => ({
    font: firstElementOf(content, "rPr")?.content ?? null,
    text: textOf(firstElementOf(content, "t")?.content),
  }));
  return runs.length === 0 ? null : runs;
}

/** The shared strings part the workbook's relationships name, or null for none. */
export function sharedStringsPart(relationshipsXml: string): string | null {
  const found = elementsOf(relationshipsXml, "Relationship")
    .map(({ attributes }) => attributesOf(attributes))
    .find((relationship) => (relationship.get("Type") ?? "").endsWith("/sharedStrings"));
  const target = found?.get("Target");
  return target === undefined ? null : partName(target);
}

// A run's opening tag, under any namespace prefix: a part without one holds no rich text, and is not read further.
const RUN_TAG = /<(?:[^\s<>/:"'=!?]+:)?r[\s/>]/;

/** Whether a part writes any run of rich text. */
export const writesRuns = (xml: string): boolean => RUN_TAG.test(xml);

/** Each shared string's runs, by index; null for a plain one. */
export const sharedRuns = (sharedStringsXml: string): (WrittenRun[] | null)[] =>
  writesRuns(sharedStringsXml) ? elementsOf(sharedStringsXml, "si").map(({ content }) => writtenRuns(content)) : [];

/** Where a written cell's runs come from, read only when asked: its inline string, or its shared string by index; null
 *  for a cell that writes none. */
function runsSource(attributes: ReadonlyMap<string, string>, content: string, shared: readonly (WrittenRun[] | null)[]): (() => WrittenRun[] | null) | null {
  const type = attributes.get("t");
  if (type === "inlineStr") return writesRuns(content) ? () => writtenRuns(firstElementOf(content, "is")?.content ?? "") : null;
  if (type !== "s") return null;
  const index = Number(firstElementOf(content, "v")?.content.trim());
  const runs = Number.isSafeInteger(index) ? (shared[index] ?? null) : null;
  return runs === null ? null : () => runs;
}

/** A written run's text after line ends are read as SheetJS reads them, beside the run it was written as. */
interface KeptRun {
  t: string;
  run: WrittenRun;
}

/** Written runs with each CRLF of their joined text read as LF, and the runs left without text by that dropped. */
const keptRuns = (written: readonly WrittenRun[]): KeptRun[] => withLineFeeds(written.map((run) => ({ t: run.text, run })));

/** keptRuns by written runs: a shared string's runs are one array for every cell and sheet that names it. */
const keptByWritten = new WeakMap<readonly WrittenRun[], KeptRun[]>();
function keptOnce(written: readonly WrittenRun[]): KeptRun[] {
  const known = keptByWritten.get(written);
  if (known !== undefined) return known;
  const fresh = keptRuns(written);
  keptByWritten.set(written, fresh);
  return fresh;
}

/** Written runs as runs here, each font read over the cell's style and line ends read as SheetJS reads them, with what
 *  the fonts set that is not kept. */
export function runsOver(
  written: readonly WrittenRun[],
  style: CellStyle | null,
  plain: Font | undefined,
  fontIn: (run: WrittenRun, font: string) => Font = (_run, font) => fontOf(font),
): { runs: CellRun[]; lost: StyleLoss[] } {
  return overlaid(keptRuns(written), style, plain, fontIn);
}

/** Kept runs with each font read over the cell's style, and what the fonts set that is not kept. */
function overlaid(
  kept: readonly KeptRun[],
  style: CellStyle | null,
  plain: Font | undefined,
  fontIn: (run: WrittenRun, font: string) => Font,
): { runs: CellRun[]; lost: StyleLoss[] } {
  const read = kept.map(({ t, run }) => (run.font === null ? { run: { t }, lost: [] } : runOf(t, runStyleOver(fontIn(run, run.font), style, plain))));
  return { runs: read.map(({ run }) => run), lost: [...new Set(read.flatMap(({ lost }) => lost))] };
}

/** A run with its text and the parts its font sets; no style when it sets none. */
function runOf(text: string, over: ReturnType<typeof runStyleOver>): { run: CellRun; lost: StyleLoss[] } {
  return { run: Object.keys(over.style).length === 0 ? { t: text } : { t: text, s: over.style }, lost: over.lost };
}

/** Each cell of a worksheet (`plainXmlMarkup`) written as runs, placed as Excel reads it (writtenRows), with its runs
 *  here, and what their fonts set that is not kept. With `admission`, only loaded cells the budget has room for are read. */
export function sheetRuns(
  markup: string,
  shared: readonly (WrittenRun[] | null)[],
  formats: readonly ImportedFormat[],
  plain: Font | undefined,
  admission: RunAdmission = UNBOUNDED,
): { cells: PlacedRuns[]; lost: StyleLoss[] } {
  const lost = new Set<StyleLoss>();
  const readRuns = readOnce(formats, plain);
  const cells = writtenRows(markup).flatMap(({ row, cells: written }) =>
    written.flatMap((cell): PlacedRuns[] => {
      const read = admittedRuns(row, cell, shared, readRuns, admission);
      read?.lost.forEach((part) => lost.add(part));
      return read === null ? [] : [{ row, col: cell.col, runs: read.runs }];
    }),
  );
  return { cells, lost: [...lost] };
}

/** A written cell's runs here, read only when the cell is loaded and the budget has room for them; null otherwise. */
function admittedRuns(
  row: number,
  { col, format, attributes, content }: WrittenCell,
  shared: readonly (WrittenRun[] | null)[],
  readRuns: ReadRuns,
  admission: RunAdmission,
): ReturnType<typeof runsOver> | null {
  const source = runsSource(attributes, content, shared);
  if (source === null || !isLoaded(admission.data, row, col) || !hasRoom(admission.budget)) return null;
  const written = source();
  if (written === null) return null;
  const read = readRuns(written, format ?? CELL_DEFAULT_FORMAT);
  return admitted(admission.budget, read.runs) ? read : null;
}

/** Whether `data` loaded the cell at `row`, `col`; any cell, without data to check. */
const isLoaded = (data: SpreadsheetSheet["data"] | null, row: number, col: number): boolean => data === null || col < (data[row]?.length ?? 0);

/** Whether the budget has room left, counting a cell it turns away when it has none. */
function hasRoom(budget: RunBudget): boolean {
  if (budget.left > 0) return true;
  budget.turnedAway += 1;
  return false;
}

/** Whether a cell's runs fit the budget, drawn down by their saved size; one that does not fit closes it, so no
 *  further string and format is read. */
function admitted(budget: RunBudget, runs: readonly CellRun[]): boolean {
  const { size } = measured(runs);
  if (size <= budget.left) {
    budget.left -= size;
    return true;
  }
  budget.left = 0;
  budget.turnedAway += 1;
  return false;
}

/** Written runs' fonts, read once per run: a shared string's runs are the same objects for every cell, format and sheet
 *  that names them, and go with the import. */
const fontsRead = new WeakMap<WrittenRun, Font>();

/** A written run's font (`<rPr>` markup `font`), read once however many cells, formats and sheets name the run. */
export function fontReadOnce(run: WrittenRun, font: string): Font {
  const known = fontsRead.get(run);
  if (known !== undefined) return known;
  const fresh = fontOf(font);
  fontsRead.set(run, fresh);
  return fresh;
}

type ReadRuns = (runs: readonly WrittenRun[], format: string) => ReturnType<typeof runsOver>;

/** readOnce's readers by a workbook's formats and default font, so every sheet of the workbook shares one. */
const readers = new WeakMap<readonly ImportedFormat[], Map<Font | undefined, ReadRuns>>();

/** runsOver for written runs in a cell format, read once for each shared string and format however many cells and
 *  sheets name them: line ends once per string, fonts once per format, a format by its number however it is spelled. */
function readOnce(formats: readonly ImportedFormat[], plain: Font | undefined): ReadRuns {
  const byPlain = readers.get(formats) ?? new Map<Font | undefined, ReadRuns>();
  readers.set(formats, byPlain);
  const known = byPlain.get(plain);
  if (known !== undefined) return known;
  const fresh = formatsReader(formats, plain);
  byPlain.set(plain, fresh);
  return fresh;
}

/** A reader of written runs in each of `formats`, each string and format read once. */
function formatsReader(formats: readonly ImportedFormat[], plain: Font | undefined): ReadRuns {
  const read = new Map<readonly WrittenRun[], Map<number, ReturnType<typeof runsOver>>>();
  return (runs, format) => {
    const byFormat = read.get(runs) ?? new Map<number, ReturnType<typeof runsOver>>();
    read.set(runs, byFormat);
    const index = Number(format);
    const known = byFormat.get(index);
    if (known !== undefined) return known;
    const fresh = overlaid(keptOnce(runs), formats[index]?.style ?? null, plain, fontReadOnce);
    byFormat.set(index, fresh);
    return fresh;
  };
}

/** The most characters of runs a workbook's import keeps, as they are saved: every cell's runs are saved in full, so a
 *  shared string named by many cells is cut off here, the rest named as not kept, and the workbook stays savable. */
export const MAX_IMPORTED_RUN_CHARACTERS = 64_000_000;

/** How many more characters of runs an import keeps, drawn down as cells take theirs, and the cells turned away. */
export interface RunBudget {
  left: number;
  turnedAway: number;
}

/** What a sheet's run cells are admitted against: the budget, and the cells the import loaded (null: all). */
export interface RunAdmission {
  budget: RunBudget;
  data: SpreadsheetSheet["data"] | null;
}

const UNBOUNDED: RunAdmission = { budget: { left: Number.POSITIVE_INFINITY, turnedAway: 0 }, data: null };

/** Runs' joined text and saved size, worked out once for runs many cells share. */
const measures = new WeakMap<readonly CellRun[], { joined: string; size: number }>();
function measured(runs: readonly CellRun[]): { joined: string; size: number } {
  const known = measures.get(runs);
  if (known !== undefined) return known;
  const fresh = { joined: joinedText(runs), size: JSON.stringify(runs).length };
  measures.set(runs, fresh);
  return fresh;
}

/** `data` with each placed cell's runs on it, where the cell holds the text they join to. */
export function withRuns(data: SpreadsheetSheet["data"], cells: readonly PlacedRuns[]): StorableCell[][] {
  const byPlace = new Map(cells.map(({ row, col, runs }) => [`${row}:${col}`, runs]));
  return data.map((row, rowIndex) =>
    row.map((cell, col) => {
      const runs = byPlace.get(`${rowIndex}:${col}`);
      return runs !== undefined && isRecord(cell) && runsFit(cell["v"], measured(runs).joined) ? { ...cell, runs } : cell;
    }),
  );
}

/** Whether a placed cell of the loaded `data` (with runs placed, withRuns) did not take its runs: its text is read
 *  otherwise (a hyperlink's formula). A cell past the cells loaded is not counted, as the import's limits leave it out. */
export function leavesRunsOut(data: SpreadsheetSheet["data"], cells: readonly PlacedRuns[]): boolean {
  return cells.some(({ row, col, runs }) => {
    const loaded = data[row];
    if (loaded === undefined || col >= loaded.length) return false;
    const cell = loaded[col];
    return storedRunsOf(cell) !== runs;
  });
}

/** The workbook's default font, the first of its styles part's fonts, which every cell's text takes unless its format names another. */
export function defaultFont(stylesMarkup: string): Font | undefined {
  const first = firstElementOf(firstElementOf(stylesMarkup, "fonts")?.content ?? "", "font");
  return first === undefined ? undefined : fontOf(first.content);
}

/** What a workbook's rich text is read against: its shared strings' runs, its cell formats and its default font. */
export interface RunSources {
  shared: readonly (WrittenRun[] | null)[];
  formats: readonly ImportedFormat[];
  plain: Font | undefined;
  budget: RunBudget;
  /** Whether any shared string has runs, found once for every sheet. */
  sharedHasRuns: boolean;
}

/** `sheet` with the runs of its worksheet's (`sheetXml`) rich text cells, what their fonts set that is not kept, and
 *  whether a loaded cell could not keep its runs. */
export function withSheetRuns(
  sheet: SpreadsheetSheet,
  sheetXml: string,
  sources: RunSources,
): { sheet: SpreadsheetSheet; lost: StyleLoss[]; runsLeftOut: boolean } {
  if (!sources.sharedHasRuns && !writesRuns(sheetXml)) return { sheet, lost: [], runsLeftOut: false };
  const turnedAway = sources.budget.turnedAway;
  const { cells, lost } = sheetRuns(sheetXml, sources.shared, sources.formats, sources.plain, { budget: sources.budget, data: sheet.data });
  const data = cells.length === 0 ? sheet.data : withRuns(sheet.data, cells);
  const runsLeftOut = sources.budget.turnedAway > turnedAway || leavesRunsOut(data, cells);
  return { sheet: cells.length === 0 ? sheet : { ...sheet, data }, lost, runsLeftOut };
}
