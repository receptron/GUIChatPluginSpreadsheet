// A call mixing writes, clears and row or column inserts and deletes, against two independent derivations:
// the workbook is the one its edits give applied one call each (an insert or delete straight through
// withAxisChange), and the call is refused exactly when a model that moves every written and cleared cell
// one by one says two edits meet. The run prints its seed; rerun one with AXIS_EDITS_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.js";
import { AXIS_OPS, isAxisOp, readEdits, type WorkbookEdit } from "../../src/core/editRequests.js";
import { axisRangeOf } from "../../src/core/axisRange.js";
import { withAxisChange } from "../../src/core/axisEdit.js";
import { indexToColumn } from "../../src/engine/parser.js";
import type { SheetAxisChange } from "../../src/engine/referenceShift.js";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const CASES = 600;
const SEED = Number(process.env["AXIS_EDITS_SEED"] ?? Date.now() % 1_000_000);
const SHEETS = ["Data", "Sum"];
const SPAN = 6;
const MOST_EDITS = 5;
const MOST_COUNT = 2;
const COVERAGE_SEED = 1;
const LEAST_APPLIED = CASES / 4;
const LEAST_REFUSED = CASES / 20;
// A seed's refused count is binomial around the generator's rate; this bound sits so far below that no seed reaches it by chance.
const LEAST_REFUSED_ANY_SEED = CASES / 60;

const index = (random: Random, size: number): number => Math.floor(random() * size);

const randomFormula = (random: Random): string => {
  const cell = `${pick(random, ["", "Data!", "Sum!"])}${indexToColumn(index(random, SPAN))}${index(random, SPAN) + 1}`;
  const column = indexToColumn(index(random, SPAN));
  return pick(random, [`=${cell}+1`, `=SUM(${column}1:${column}${index(random, SPAN) + 2})`, `=${cell}*2`]);
};

const randomCell = (random: Random): StorableCell => {
  const roll = random();
  if (roll < 0.3) return null;
  return roll < 0.7 ? index(random, 100) : randomFormula(random);
};

const randomWorkbook = (random: Random): SpreadsheetSheet[] =>
  SHEETS.map((name) => ({
    name,
    data: Array.from({ length: index(random, SPAN) + 1 }, () => Array.from({ length: index(random, SPAN) + 1 }, () => randomCell(random))),
  }));

const cellText = (random: Random): string => `${pick(random, SHEETS)}!${indexToColumn(index(random, SPAN))}${index(random, SPAN) + 1}`;

function randomAxisEdit(random: Random): Record<string, unknown> {
  const op = pick(random, Object.keys(AXIS_OPS));
  const at = index(random, SPAN) + 1;
  const last = at + index(random, MOST_COUNT);
  const name = (n: number): string => (op.endsWith("Rows") ? String(n) : indexToColumn(n - 1));
  return { op, range: `${pick(random, SHEETS)}!${name(at)}:${name(last)}` };
}

function randomEdit(random: Random): Record<string, unknown> {
  const roll = random();
  if (roll < 0.35) return { op: "set", cell: cellText(random), v: index(random, 100) };
  if (roll < 0.5) return { op: "clear", range: `${cellText(random)}:${indexToColumn(index(random, SPAN))}${index(random, SPAN) + 1}` };
  return randomAxisEdit(random);
}

/** A cell of the model by sheet name, 0-based; the edit that wrote it, or -1 for a cleared one. */
interface Mark {
  sheet: string;
  row: number;
  col: number;
  edit: number;
}

/** Where a 0-based index goes, by plain arithmetic; null when it is deleted. */
function movedTo(at0: number, change: SheetAxisChange): number | null {
  const start = change.at - 1;
  if (at0 < start) return at0;
  if (change.kind === "insert") return at0 + change.count;
  return at0 < start + change.count ? null : at0 - change.count;
}

const movedMark = (mark: Mark, change: SheetAxisChange): Mark | null => {
  if (mark.sheet !== change.sheet) return mark;
  const moved = movedTo(change.axis === "row" ? mark.row : mark.col, change);
  if (moved === null) return null;
  return change.axis === "row" ? { ...mark, row: moved } : { ...mark, col: moved };
};

/** A cell written as `B3`, 0-based row and column (single-letter columns only). */
const plainCell = (cell: string): [number, number] => [Number(cell.replace(/^[A-Z]+/, "")) - 1, cell.charCodeAt(0) - "A".charCodeAt(0)];

/** The cells a written range covers, as marks; the range read the plain way. */
function cellsOf(range: string, edit: number): Mark[] {
  const [sheet = "", area = ""] = range.split("!");
  const [from = "", to = from] = area.split(":");
  const [[r1, c1], [r2, c2]] = [plainCell(from), plainCell(to)];
  const rows = Array.from({ length: Math.abs(r2 - r1) + 1 }, (_, k) => Math.min(r1, r2) + k);
  return rows.flatMap((row) => Array.from({ length: Math.abs(c2 - c1) + 1 }, (_, k) => ({ sheet, row, col: Math.min(c1, c2) + k, edit })));
}

interface Model {
  sheets: SpreadsheetSheet[];
  writes: Mark[];
  clears: Mark[];
  refused: boolean;
}

const same = (a: Mark, b: Mark): boolean => a.sheet === b.sheet && a.row === b.row && a.col === b.col;

/** One edit applied to the model: the workbook through its own call, the marks moved one by one. */
function step(model: Model, edit: WorkbookEdit, at: number): void {
  if (edit.op === "set" || edit.op === "clear") {
    const marks = cellsOf(edit.op === "set" ? edit.cell : edit.range, at);
    const hitsWrite = marks.some((mark) => model.writes.some((written) => same(written, mark)));
    const hitsClear = edit.op === "set" && marks.some((mark) => model.clears.some((cleared) => same(cleared, mark)));
    if (hitsWrite || hitsClear) model.refused = true;
    if (edit.op === "set") model.writes.push(...marks);
    else model.clears.push(...marks);
    const outcome = applyWorkbookEdits(model.sheets, [edit]);
    if (outcome.ok) model.sheets = outcome.sheets;
    else model.refused = true;
    return;
  }
  if (!isAxisOp(edit.op) || !("range" in edit) || edit.range === null) throw new Error("only sets, clears and axis edits are generated");
  const read = axisRangeOf(edit.range, AXIS_OPS[edit.op].axis);
  if (typeof read === "string" || read.sheet === null) throw new Error(`generated an unreadable range ${edit.range}`);
  const change: SheetAxisChange = { ...AXIS_OPS[edit.op], sheet: read.sheet, at: read.at, count: read.count };
  const writes = model.writes.map((mark) => movedMark(mark, change));
  if (writes.some((mark) => mark === null)) model.refused = true;
  model.writes = writes.filter((mark): mark is Mark => mark !== null);
  model.clears = model.clears.flatMap((mark) => movedMark(mark, change) ?? []);
  const next = withAxisChange(model.sheets, change);
  if (typeof next === "string") model.refused = true;
  else model.sheets = next;
}

/** A sheet's cells without the padding a write or a move leaves: rows and cells past the last written one dropped. */
const trimmed = (sheets: SpreadsheetSheet[]): Record<string, unknown>[] =>
  sheets.map((sheet) =>
    Object.fromEntries(
      sheet.data.flatMap((row, r) => row.flatMap((cell, c) => (cell === null || cell === undefined ? [] : [[`${sheet.name}!${r}:${c}`, cell]]))),
    ),
  );

const readingOrder = (a: { sheet: string; row: number; col: number }, b: typeof a): number =>
  SHEETS.indexOf(a.sheet) - SHEETS.indexOf(b.sheet) || a.row - b.row || a.col - b.col;

interface Outcomes {
  applied: number;
  refused: number;
}

/** Runs CASES generated calls from `seed`, each checked against the model; how many were applied and refused. */
function checkedCalls(seed: number): Outcomes {
  const random = seededRandom(seed);
  const applied = Array.from({ length: CASES }, (_, k) => k).filter((caseIndex) => {
    const start = randomWorkbook(random);
    const raw = Array.from({ length: index(random, MOST_EDITS) + 1 }, () => randomEdit(random));
    const read = readEdits(raw);
    assert.deepEqual(read.problems, []);
    const model: Model = { sheets: structuredClone(start), writes: [], clears: [], refused: false };
    read.requests.forEach((edit, at) => step(model, edit, at));
    const outcome = applyWorkbookEdits(start, read.requests);
    const context = `case ${caseIndex} (seed ${seed}): ${JSON.stringify(raw)} on ${JSON.stringify(start)}`;
    assert.equal(outcome.ok, !model.refused, `${context}\n${outcome.ok ? "applied" : outcome.problems.join(" | ")}`);
    if (!outcome.ok) return false;
    assert.deepEqual(trimmed(outcome.sheets), trimmed(model.sheets), context);
    const written = model.writes.map(({ sheet, row, col }) => ({ sheet, row, col }));
    assert.deepEqual(outcome.written, written.toSorted(readingOrder), `${context}: written cells`);
    return true;
  }).length;
  return { applied, refused: CASES - applied };
}

describe(`axis edits among writes and clears (seed ${SEED})`, () => {
  it(`agree with the edits applied one call each, and are refused exactly when two edits meet, over ${CASES} generated calls`, () => {
    console.log(`AXIS_EDITS_SEED=${SEED}`);
    const { applied, refused } = checkedCalls(SEED);
    console.log(`calls applied ${applied}, refused ${refused}`);
    assert.ok(applied > LEAST_APPLIED && refused > LEAST_REFUSED_ANY_SEED, "both directions are exercised");
  });

  // The refused share is the generator's, not the clock's: a bound on a clock seed's count fails by chance.
  it(`refuse a share of the calls and apply most, from the fixed seed ${COVERAGE_SEED}`, () => {
    const { applied, refused } = checkedCalls(COVERAGE_SEED);
    assert.ok(applied > LEAST_APPLIED && refused > LEAST_REFUSED, `calls applied ${applied}, refused ${refused}`);
  });

  it(`give the workbook back when the rows or columns inserted are deleted again, over ${CASES} generated workbooks`, () => {
    const random = seededRandom(SEED + 1);
    Array.from({ length: CASES }, (_, k) => k).forEach((caseIndex) => {
      const start = randomWorkbook(random);
      const ranged = String(randomAxisEdit(random)["range"]);
      const kind = /!\d/.test(ranged) ? "Rows" : "Columns";
      const raw = [
        { op: `insert${kind}`, range: ranged },
        { op: `delete${kind}`, range: ranged },
      ];
      const outcome = applyWorkbookEdits(start, readEdits(raw).requests);
      if (!outcome.ok) assert.fail(`case ${caseIndex} (seed ${SEED}): ${outcome.problems.join(" | ")}`);
      assert.deepEqual(trimmed(outcome.sheets), trimmed(start), `case ${caseIndex} (seed ${SEED}): ${JSON.stringify(raw)} on ${JSON.stringify(start)}`);
    });
  });
});
