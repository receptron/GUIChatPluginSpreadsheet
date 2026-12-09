// Pivots moved with inserted and deleted rows and columns and with renamed and deleted sheets (#1180).
// The generated checks print their seed; rerun one with PIVOT_SHIFT_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SALES } from "../engine/pivotWorkbook.ts";
import { pick, seededRandom, type Random } from "../engine/seededRandom.ts";
import { pivotsAfterSheetChange, shiftedPivots } from "../../src/core/pivotShift.ts";
import { withSheetDeleted, withSheetRenamed } from "../../src/core/sheetEdit.ts";
import { withAxisChange } from "../../src/core/axisEdit.ts";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";
import type { SheetAxisChange } from "../../src/engine/referenceShift.ts";
import { calculatedWorkbook } from "../../src/core/workbookCells.ts";
import { indexToColumn } from "../../src/engine/parser.ts";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.ts";

const NAMES = ["Data", "P"];
const ON_P = { sheet: "P", sheetNames: NAMES };
const change = (sheet: string, axis: SheetAxisChange["axis"], kind: SheetAxisChange["kind"], at: number, count = 1): SheetAxisChange => ({
  count,
  at,
  kind,
  axis,
  sheet,
});
const pivot = (source: string, at: string): Record<string, unknown> => ({ source, at, rows: ["Region"], values: [{ field: "Sales" }] });

describe("shiftedPivots — the source", () => {
  it("moves a source on another sheet down when rows are inserted above it", () => {
    assert.deepEqual(shiftedPivots([pivot("Data!A1:E8", "H2")], ON_P, change("Data", "row", "insert", 1, 2)), [pivot("Data!A3:E10", "H2")]);
  });
  it("grows a source when rows are inserted inside it and shrinks it when rows inside are deleted", () => {
    assert.deepEqual(shiftedPivots([pivot("Data!A1:E8", "H2")], ON_P, change("Data", "row", "insert", 4)), [pivot("Data!A1:E9", "H2")]);
    assert.deepEqual(shiftedPivots([pivot("Data!A1:E8", "H2")], ON_P, change("Data", "row", "delete", 4, 2)), [pivot("Data!A1:E6", "H2")]);
  });
  it("moves a source with columns, keeping its `$` and a quoted sheet name", () => {
    const home = { sheet: "P", sheetNames: ["My Data", "P"] };
    const out = shiftedPivots([pivot("'My Data'!$B$1:$F$8", "A1")], home, change("My Data", "column", "insert", 1));
    assert.deepEqual(out, [pivot("'My Data'!$C$1:$G$8", "A1")]);
  });
  it("moves a source without a sheet prefix only when its own sheet changes", () => {
    assert.deepEqual(shiftedPivots([pivot("A1:B5", "H2")], ON_P, change("P", "row", "insert", 1)), [pivot("A2:B6", "H3")]);
    assert.deepEqual(shiftedPivots([pivot("A1:B5", "H2")], ON_P, change("Data", "row", "insert", 1)), [pivot("A1:B5", "H2")]);
  });
  it("keeps a pivot whose source is wholly deleted, its source #REF!, so the reply can name it", () => {
    assert.deepEqual(shiftedPivots([pivot("Data!A1:E8", "H2")], ON_P, change("Data", "column", "delete", 1, 5)), [pivot("Data!#REF!", "H2")]);
  });
  it("leaves a whole-column source alone when rows change", () => {
    assert.deepEqual(shiftedPivots([pivot("Data!A:E", "H2")], ON_P, change("Data", "row", "delete", 1, 3)), [pivot("Data!A:E", "H2")]);
  });
});

describe("shiftedPivots — the anchor", () => {
  it("moves the anchor with its cell on the pivot's own sheet, not with another sheet's", () => {
    assert.deepEqual(shiftedPivots([pivot("Data!A1:E8", "H2")], ON_P, change("P", "column", "insert", 2, 3)), [pivot("Data!A1:E8", "K2")]);
    assert.deepEqual(shiftedPivots([pivot("Data!A1:E8", "H2")], ON_P, change("P", "row", "delete", 1)), [pivot("Data!A1:E8", "H1")]);
    assert.deepEqual(shiftedPivots([pivot("Data!A1:E8", "H2")], ON_P, change("Data", "column", "insert", 1)), [pivot("Data!B1:F8", "H2")]);
  });
  it("removes a pivot whose anchor cell is deleted, keeping the pivots around it in order", () => {
    const pivots = [pivot("Data!A1:E8", "A1"), pivot("Data!A1:E8", "A5"), pivot("Data!A1:E8", "A9")];
    assert.deepEqual(shiftedPivots(pivots, ON_P, change("P", "row", "delete", 4, 3)), [pivot("Data!A1:E8", "A1"), pivot("Data!A1:E8", "A6")]);
  });
  it("keeps an anchor in lower case as written when it does not move", () => {
    assert.deepEqual(shiftedPivots([pivot("Data!A1:E8", "h2")], ON_P, change("P", "row", "insert", 5)), [pivot("Data!A1:E8", "h2")]);
  });
});

describe("shiftedPivots — what it cannot read", () => {
  it("keeps a list that is not one, entries that are not objects, and fields that are not text", () => {
    assert.equal(shiftedPivots("pivots", ON_P, change("P", "row", "insert", 1)), "pivots");
    assert.equal(shiftedPivots(undefined, ON_P, change("P", "row", "insert", 1)), undefined);
    const odd = [7, null, { source: 5, at: ["H2"], rows: ["Region"] }, { rows: ["Region"] }];
    assert.deepEqual(shiftedPivots(odd, ON_P, change("P", "row", "insert", 1)), odd);
  });
  it("leaves an anchor or source that is no reference as written", () => {
    const odd = [pivot("nowhere", "here")];
    assert.deepEqual(shiftedPivots(odd, ON_P, change("P", "row", "insert", 1)), odd);
  });
});

describe("pivotsAfterSheetChange", () => {
  it("renames the source's sheet, quoting it when the new name needs it", () => {
    const out = pivotsAfterSheetChange([pivot("Data!A1:E8", "H2"), pivot("A1:B3", "H20")], NAMES, { kind: "rename", sheet: "Data", to: "Sales 2025" });
    assert.deepEqual(out, [pivot("'Sales 2025'!A1:E8", "H2"), pivot("A1:B3", "H20")]);
  });
  it("turns a source on a deleted sheet into #REF!", () => {
    assert.deepEqual(pivotsAfterSheetChange([pivot("Data!A1:E8", "H2")], NAMES, { kind: "delete", sheet: "Data" }), [pivot("#REF!", "H2")]);
  });
  it("keeps what it cannot read", () => {
    assert.equal(pivotsAfterSheetChange(3, NAMES, { kind: "delete", sheet: "Data" }), 3);
    assert.deepEqual(pivotsAfterSheetChange([1, { at: "A1" }], NAMES, { kind: "delete", sheet: "Data" }), [1, { at: "A1" }]);
  });
});

// ---- through the workbook edits, calculated ----

const cellsOf = (rows: readonly (readonly (string | number | boolean)[])[]): StorableCell[][] => rows.map((row) => row.map((value) => value));
const book = (pivots: unknown, dataAt = 0): SpreadsheetSheet[] => [
  { name: "Data", data: [...Array.from({ length: dataAt }, (): StorableCell[] => []), ...cellsOf(SALES)] },
  { name: "P", data: [], pivots },
];

const TABLE_ROWS = 12;
const TABLE_COLS = 8;

/** The cells the pivot draws, read from its anchor: a block of the calculated sheet P. */
function drawnFrom(sheets: SpreadsheetSheet[], anchor: { row: number; col: number }): unknown[][] {
  const calculated = calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS).calculated[1] ?? [];
  return Array.from({ length: TABLE_ROWS }, (_row, row) =>
    Array.from({ length: TABLE_COLS }, (_col, col) => calculated[anchor.row + row]?.[anchor.col + col] ?? null),
  );
}

const edited = (result: SpreadsheetSheet[] | string): SpreadsheetSheet[] => {
  if (typeof result === "string") assert.fail(result);
  return result;
};

describe("withAxisChange, withSheetRenamed and withSheetDeleted with pivots", () => {
  const before = book([pivot("Data!A1:E8", "B2")]);
  const table = drawnFrom(before, { row: 1, col: 1 });
  it("draws the same table after rows are inserted above the source and columns before the anchor", () => {
    const moved = edited(withAxisChange(edited(withAxisChange(before, change("Data", "row", "insert", 1, 2))), change("P", "column", "insert", 1)));
    assert.deepEqual(moved[1]?.pivots, [pivot("Data!A3:E10", "C2")]);
    assert.deepEqual(drawnFrom(moved, { row: 1, col: 2 }), table);
  });
  it("draws the same table after the source's sheet is renamed", () => {
    const renamed = edited(withSheetRenamed(before, 0, "Sales Data"));
    assert.deepEqual(renamed[1]?.pivots, [pivot("'Sales Data'!A1:E8", "B2")]);
    assert.deepEqual(drawnFrom(renamed, { row: 1, col: 1 }), table);
  });
  it("keeps the pivot, its source #REF!, when the source's sheet is deleted", () => {
    const remaining = edited(withSheetDeleted(before, 0));
    assert.deepEqual(remaining[0]?.pivots, [pivot("#REF!", "B2")]);
  });
  it("adds no pivots to a sheet without them", () => {
    const moved = edited(withAxisChange(before, change("Data", "row", "insert", 1)));
    assert.equal("pivots" in (moved[0] ?? {}), false);
  });
});

// ---- generated: a pivot draws the same table after any edit that keeps its cells ----

const ROUNDS = 40;
const SPAN = 6;
const baseSeed = Number(process.env["PIVOT_SHIFT_SEED"] ?? Date.now() % 1_000_000);

const between = (random: Random, low: number, high: number): number => low + Math.floor(random() * (high - low + 1));
const SOURCE_COLS = SALES[0]?.length ?? 0;

interface Placement {
  dataAt: number;
  anchor: { row: number; col: number };
}

const sourceText = (dataAt: number, random: Random): string => {
  const pin = pick(random, ["", "$"]);
  return `Data!${pin}A${pin}${dataAt + 1}:${pin}${indexToColumn(SOURCE_COLS - 1)}${pin}${dataAt + SALES.length}`;
};

/** The 1-based span along the changed axis that must keep its cells: the anchor on P, the source on Data. */
function guardedSpan(at: SheetAxisChange, { dataAt, anchor }: Placement): [number, number] {
  if (at.sheet === "P") return at.axis === "row" ? [anchor.row + 1, anchor.row + 1] : [anchor.col + 1, anchor.col + 1];
  return at.axis === "row" ? [dataAt + 1, dataAt + SALES.length] : [1, SOURCE_COLS];
}

/** Whether `at` keeps the pivot's table: no source cell or anchor deleted, no blank row put inside the data. */
function keepsTable(at: SheetAxisChange, placement: Placement): boolean {
  const [low, high] = guardedSpan(at, placement);
  if (at.kind === "delete") return at.at + at.count - 1 < low || at.at > high;
  return at.sheet === "P" || at.axis === "column" || at.at <= low || at.at > high;
}

/** Where the anchor stands after `at`, which does not delete it. */
function anchorAfter(at: SheetAxisChange, { anchor }: Placement): { row: number; col: number } {
  const index = at.axis === "row" ? anchor.row + 1 : anchor.col + 1;
  const by = at.sheet !== "P" || at.at > index ? 0 : at.kind === "insert" ? at.count : -at.count;
  return at.axis === "row" ? { ...anchor, row: anchor.row + by } : { ...anchor, col: anchor.col + by };
}

function randomChange(random: Random): SheetAxisChange {
  return change(pick(random, NAMES), pick(random, ["row", "column"]), pick(random, ["insert", "delete"]), between(random, 1, SPAN + 2), between(random, 1, 2));
}

describe(`pivots over generated edits (seed ${baseSeed})`, () => {
  it("draw the same table at the moved anchor after any edit that keeps the source's cells and the anchor", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: ROUNDS }).forEach(() => {
      const placement: Placement = { dataAt: between(random, 0, SPAN), anchor: { row: between(random, 0, SPAN), col: between(random, 0, SPAN) } };
      const at = randomChange(random);
      if (!keepsTable(at, placement)) return;
      const anchorText = `${indexToColumn(placement.anchor.col)}${placement.anchor.row + 1}`;
      const before = book([{ ...pivot(sourceText(placement.dataAt, random), anchorText), columns: ["Month"] }], placement.dataAt);
      const after = edited(withAxisChange(before, at));
      assert.deepEqual(drawnFrom(after, anchorAfter(at, placement)), drawnFrom(before, placement.anchor), JSON.stringify({ placement, at }));
    });
  });
  it("give every pivot back when rows or columns are inserted and then deleted", () => {
    const random = seededRandom(baseSeed + 1);
    Array.from({ length: ROUNDS }).forEach(() => {
      const pivots = [pivot(sourceText(between(random, 0, SPAN), random), `${indexToColumn(between(random, 0, SPAN))}${between(random, 1, SPAN)}`)];
      const inserted: SheetAxisChange = { ...randomChange(random), kind: "insert" };
      const back = shiftedPivots(shiftedPivots(pivots, ON_P, inserted), ON_P, { ...inserted, kind: "delete" });
      assert.deepEqual(back, pivots, JSON.stringify({ pivots, inserted }));
    });
  });
});
