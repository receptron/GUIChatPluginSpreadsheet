// Rich text opened from files openpyxl 3.1.5 reads (rich_text=True): openpyxl_runs.xlsx, written by openpyxl as
// inline strings, and example.xlsx, a shared string saved by Excel for Mac (IronCalc's tests). Each cell's runs here
// must hold openpyxl's run texts, and the font parts openpyxl reads in each run where they differ from the cell's
// (regenerate: uv run tests/tools/generate_rich_text_reference.py).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "agentcalc/internal/functions/index";
import { isRecord } from "agentcalc/internal/guards";
import { readCellRuns, type RunStyle } from "../../src/core/cellRuns.js";
import { readFontName } from "../../src/core/styleTextParts.js";
import { cellAtRef, openedFixture, openpyxlReading } from "./openpyxlFixture.js";

interface ReadFont {
  bold: boolean | null;
  italic: boolean | null;
  underline: string | null;
  strike: boolean | null;
  size: number | null;
  name: string | null;
  color: string | null;
  vertAlign: string | null;
}

interface ReadCell {
  cell: string;
  font: ReadFont;
  runs: { text: string; font: ReadFont | null }[];
}

const isReadCells = (raw: unknown): raw is { cells: ReadCell[] } => isRecord(raw) && Array.isArray(raw["cells"]);
const RGB = /^FF([0-9A-F]{6})$/i;

const differs = (run: boolean | null, cell: boolean | null): boolean => Boolean(run) !== Boolean(cell);

/** The bold, italic, strike-through and underline a run's font sets over its cell's, as openpyxl reads both. */
const markParts = (run: ReadFont, cell: ReadFont): RunStyle => ({
  ...(differs(run.bold, cell.bold) ? { bold: Boolean(run.bold) } : {}),
  ...(differs(run.italic, cell.italic) ? { italic: Boolean(run.italic) } : {}),
  ...((run.underline ?? "none") === (cell.underline ?? "none")
    ? {}
    : { underline: run.underline === "double" ? "double" : run.underline === null ? "none" : "single" }),
  ...(differs(run.strike, cell.strike) ? { strike: Boolean(run.strike) } : {}),
});

/** The colour, face and size a run's font sets over its cell's: an RGB colour, a readable face, a size other than the cell's. */
function faceParts(run: ReadFont, cell: ReadFont): RunStyle {
  const rgb = RGB.exec(run.color ?? "")?.[1];
  const face = run.name !== null && run.name.toLowerCase() !== cell.name?.toLowerCase() ? readFontName(run.name) : null;
  return {
    ...(rgb === undefined ? {} : { color: `#${rgb.toLowerCase()}` }),
    ...(face === null ? {} : { font: face }),
    ...(run.size !== null && run.size !== cell.size ? { size: run.size } : {}),
  };
}

const expectedStyle = (run: ReadFont | null, cell: ReadFont): RunStyle | undefined =>
  run === null ? undefined : { ...markParts(run, cell), ...faceParts(run, cell) };

/** Each rich text cell openpyxl read of `file`, against the runs the cell has when the file is opened here. */
async function checkFile(file: string, folder: string): Promise<void> {
  const reading = openpyxlReading("rich-text", "openpyxl_runs.json");
  const book = isRecord(reading) ? reading[file] : undefined;
  const cells = isReadCells(book) ? book.cells : [];
  assert.ok(cells.length > 0, file);
  const { data } = await openedFixture(folder, file, file);
  cells.forEach(({ cell, font, runs }) => {
    const opened = readCellRuns(cellAtRef(data, cell)).runs ?? [];
    const expected = runs.map(({ text, font: runFont }) => ({ t: text, s: expectedStyle(runFont, font) }));
    assert.deepEqual(
      opened.map(({ t, s }) => ({ t, s: s ?? undefined })),
      expected.map(({ t, s }) => ({ t, s: s === undefined || Object.keys(s).length === 0 ? undefined : s })),
      `${file} ${cell}`,
    );
  });
}

describe("rich text opened from files openpyxl reads", () => {
  it("keeps openpyxl's inline-string runs and the font parts each sets over its cell", async () => {
    await checkFile("openpyxl_runs.xlsx", "rich-text");
  });

  it("keeps the runs of a shared string Excel saved", async () => {
    await checkFile("example.xlsx", "xlsx-layout");
  });

  it("names a theme colour, superscript and an unreadable face as not kept", async () => {
    const { note } = await openedFixture("rich-text", "openpyxl_runs.xlsx", "openpyxl_runs.xlsx");
    assert.match(note, /font/);
    assert.match(note, /colour/);
  });
});
