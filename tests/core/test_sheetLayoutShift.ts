import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { shiftedFrozenCount, shiftedLayout } from "../../src/core/sheetLayoutShift.ts";
import { readSheetLayout } from "../../src/core/sheetLayout.ts";
import { partsAt, type AxisParts, type AxisSpan } from "../../src/core/axisSpans.ts";
import { withAxisChange } from "../../src/core/axisEdit.ts";
import { calculatedWorkbook } from "../../src/core/workbookCells.ts";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.ts";
import { EXCEL_ROWS } from "../../src/engine/excelGrid.ts";
import type { AxisChange } from "../../src/engine/axisShift.ts";
import type { SheetAxisChange } from "../../src/engine/referenceShift.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";
import { seededRandom, type Random } from "../engine/seededRandom.ts";

const rowChange = (kind: "insert" | "delete", at: number, count = 1): SheetAxisChange => ({ sheet: "S", axis: "row", kind, at, count });
const columnChange = (kind: "insert" | "delete", at: number, count = 1): SheetAxisChange => ({ sheet: "S", axis: "column", kind, at, count });
const sheetWith = (layout: Pick<SpreadsheetSheet, "columns" | "rows" | "freeze">): SpreadsheetSheet => ({ name: "S", data: [[1]], ...layout });

const isList = (value: unknown): value is readonly unknown[] => Array.isArray(value);

describe("shiftedLayout: rows and columns entries", () => {
  it("moves an entry below an insert, widens one the insert falls inside, and leaves one above it", () => {
    const rows = [
      { row: "5:6", hidden: true },
      { row: "2:9", height: 30 },
      { row: 1, height: 40 },
    ];
    assert.deepEqual(shiftedLayout(sheetWith({ rows }), rowChange("insert", 4, 2)).rows, [
      { row: "7:8", hidden: true },
      { row: "2:11", height: 30 },
      { row: 1, height: 40 },
    ]);
  });

  it("moves an entry whose first row is where rows are inserted, so the new rows take no entry", () => {
    assert.deepEqual(shiftedLayout(sheetWith({ rows: [{ row: "5:6", hidden: true }] }), rowChange("insert", 5)).rows, [{ row: "6:7", hidden: true }]);
  });

  it("shrinks an entry a delete overlaps, moves one past it, and drops one it deletes whole", () => {
    const rows = [
      { row: "3:6", hidden: true },
      { row: 9, height: 20 },
      { row: "4:5", hidden: true },
    ];
    assert.deepEqual(shiftedLayout(sheetWith({ rows }), rowChange("delete", 4, 2)).rows, [
      { row: "3:4", hidden: true },
      { row: "7", height: 20 },
    ]);
  });

  it("moves column entries by letter, and leaves the other axis alone", () => {
    const columns = [
      { column: "B", width: 90 },
      { column: "C:E", hidden: true },
      { column: "Z:AA", width: 50 },
    ];
    const rows = [{ row: 2, hidden: true }];
    const moved = shiftedLayout(sheetWith({ columns, rows }), columnChange("insert", 1, 2));
    assert.deepEqual(moved, {
      columns: [
        { column: "D", width: 90 },
        { column: "E:G", hidden: true },
        { column: "AB:AC", width: 50 },
      ],
    });
    assert.deepEqual(shiftedLayout(sheetWith({ columns }), columnChange("delete", 3, 3)).columns, [
      { column: "B", width: 90 },
      { column: "W:X", width: 50 },
    ]);
  });

  it("keeps an entry the layout cannot read as written, and a field that is not a list", () => {
    const rows = [{ row: "x", hidden: true }, "5", null, { height: 9 }, { row: 3, hidden: true }];
    assert.deepEqual(shiftedLayout(sheetWith({ rows }), rowChange("insert", 1)).rows, [
      { row: "x", hidden: true },
      "5",
      null,
      { height: 9 },
      { row: "4", hidden: true },
    ]);
    assert.deepEqual(shiftedLayout(sheetWith({ rows: "3" }), rowChange("insert", 1)).rows, "3");
  });

  it("keeps an entry the change does not move exactly as written", () => {
    const entry = { row: 2, hidden: true, note: "kept" };
    const { rows } = shiftedLayout(sheetWith({ rows: [entry] }), rowChange("insert", 5));
    assert.ok(isList(rows), "the rows stay a list");
    assert.equal(rows[0], entry);
  });

  it("adds no layout field to a sheet without one", () => {
    assert.deepEqual(shiftedLayout({ name: "S", data: [] }, rowChange("insert", 1)), {});
    assert.deepEqual(shiftedLayout({ name: "S", data: [] }, columnChange("delete", 1)), {});
  });
});

describe("shiftedLayout: freeze", () => {
  it("grows the frozen rows by an insert at or above the last frozen row, and not by one below", () => {
    const freeze = { rows: 2, columns: 1 };
    assert.deepEqual(shiftedLayout(sheetWith({ freeze }), rowChange("insert", 1, 3)).freeze, { rows: 5, columns: 1 });
    assert.deepEqual(shiftedLayout(sheetWith({ freeze }), rowChange("insert", 2)).freeze, { rows: 3, columns: 1 });
    assert.equal(shiftedLayout(sheetWith({ freeze }), rowChange("insert", 3)).freeze, freeze);
  });

  it("takes away the frozen columns a delete removes", () => {
    const freeze = { rows: 1, columns: 3 };
    assert.deepEqual(shiftedLayout(sheetWith({ freeze }), columnChange("delete", 2, 5)).freeze, { rows: 1, columns: 1 });
    assert.deepEqual(shiftedLayout(sheetWith({ freeze }), columnChange("delete", 1, 3)).freeze, { rows: 1, columns: 0 });
    assert.equal(shiftedLayout(sheetWith({ freeze }), columnChange("delete", 4, 2)).freeze, freeze);
  });

  it("keeps a freeze it cannot read as written", () => {
    [{ rows: -1 }, { rows: 1.5 }, { rows: "2" }, "1", null, [1]].forEach((freeze) =>
      assert.equal(shiftedLayout(sheetWith({ freeze }), rowChange("insert", 1)).freeze, freeze, JSON.stringify(freeze)),
    );
  });

  it("never freezes past the grid's last row", () => {
    const grid: AxisChange = { kind: "insert", at: 1, count: 10, last: EXCEL_ROWS };
    assert.equal(shiftedFrozenCount(EXCEL_ROWS - 3, grid), EXCEL_ROWS - 1);
    assert.equal(shiftedFrozenCount(0, grid), 0);
  });
});

describe("withAxisChange keeps the layout on the data it laid out", () => {
  // A header, a blank row, then 1..6 in rows 3-8 with row 5 (the 3) hidden; C12 totals the shown rows.
  const sheets = (): SpreadsheetSheet[] => [
    {
      name: "S",
      data: [["h"], [], ...[1, 2, 3, 4, 5, 6].map((v) => [v]), [], [], [], [null, null, "=SUBTOTAL(109,A3:A8)"]],
      rows: [{ row: 5, hidden: true }],
      freeze: { rows: 1, columns: 0 },
    },
  ];
  const moved = (change: SheetAxisChange, before = sheets()): SpreadsheetSheet[] => {
    const result = withAxisChange(before, change);
    assert.ok(typeof result !== "string", String(result));
    return result;
  };
  /** What the SUBTOTAL formula answers, wherever the change moved it. */
  const total = (workbook: SpreadsheetSheet[]): unknown => {
    const data = workbook[0]?.data ?? [];
    const row = data.findIndex((cells) => (cells ?? []).some((cell) => typeof cell === "string" && cell.startsWith("=SUBTOTAL")));
    const col = (data[row] ?? []).findIndex((cell) => typeof cell === "string" && cell.startsWith("=SUBTOTAL"));
    return calculatedWorkbook(workbook, NO_CUSTOM_FUNCTIONS).calculated[0]?.[row]?.[col];
  };
  const hiddenValues = (workbook: SpreadsheetSheet[]): unknown[] => {
    const sheet = workbook[0];
    const hidden = readSheetLayout(sheet ?? {}).layout.rows.filter(({ hidden: isHidden }) => isHidden === true);
    return hidden.flatMap(({ first, last }) => Array.from({ length: last - first + 1 }, (_, offset) => sheet?.data[first + offset]?.[0]));
  };

  it("hides the same value, and SUBTOTAL 109 answers the same, after an insert or a delete above it", () => {
    assert.equal(total(sheets()), 18);
    [rowChange("insert", 2, 2), rowChange("insert", 1), rowChange("insert", 5), rowChange("delete", 1), rowChange("delete", 1, 2)].forEach((change) => {
      const after = moved(change);
      assert.deepEqual(hiddenValues(after), [3], JSON.stringify(change));
      assert.equal(total(after), 18, JSON.stringify(change));
    });
  });

  it("drops the entry with the row it hid, so SUBTOTAL counts every row left", () => {
    const after = moved(rowChange("delete", 5));
    assert.deepEqual(after[0]?.rows, []);
    assert.equal(total(after), 18);
  });

  it("moves the frozen line with the rows above it", () => {
    assert.deepEqual(moved(rowChange("insert", 1))[0]?.freeze, { rows: 2, columns: 0 });
    assert.deepEqual(moved(rowChange("delete", 1))[0]?.freeze, { rows: 0, columns: 0 });
  });

  it("leaves another sheet's layout where it is", () => {
    const other: SpreadsheetSheet = { name: "T", data: [[1]], rows: [{ row: 3, hidden: true }] };
    assert.equal(moved(rowChange("insert", 1), [...sheets(), other])[1]?.rows, other.rows);
  });
});

describe("shiftedLayout keeps each kept row's parts (generated)", () => {
  const SEED = 1196;
  const CASES = 1500;
  const ROWS = 30;

  interface Entry {
    row: string;
    hidden?: boolean;
    height?: number;
  }

  const generatedEntries = (random: Random): Entry[] =>
    Array.from({ length: Math.floor(random() * 5) }, (): Entry => {
      const first = 1 + Math.floor(random() * ROWS);
      const last = first + Math.floor(random() * 6);
      const parts = random() < 0.5 ? { hidden: random() < 0.7 } : { height: 10 + Math.floor(random() * 50) };
      return { row: first === last ? String(first) : `${first}:${last}`, ...parts };
    });

  const spansOf = (entries: readonly Entry[]): AxisSpan[] =>
    entries.map(({ row, ...parts }) => {
      const [first, last] = row.split(":").map(Number);
      const height = parts.height === undefined ? {} : { size: parts.height };
      const hidden = parts.hidden === undefined ? {} : { hidden: parts.hidden };
      return { first: (first ?? 1) - 1, last: (last ?? first ?? 1) - 1, ...height, ...hidden };
    });

  const resolvedParts = (rows: unknown, index: number): AxisParts => partsAt(readSheetLayout({ rows }).layout.rows, index);

  /** Where a kept 0-based row goes, or null when the change deletes it. */
  const movedIndex = (index: number, change: SheetAxisChange): number | null => {
    const row = index + 1;
    if (change.kind === "insert") return row >= change.at ? index + change.count : index;
    if (row < change.at) return index;
    return row >= change.at + change.count ? index - change.count : null;
  };

  it("for every row the change keeps, and the inserted rows take what spans across them", () => {
    const random = seededRandom(SEED);
    Array.from({ length: CASES }, (_, caseIndex) => {
      const entries = generatedEntries(random);
      const change = rowChange(random() < 0.5 ? "insert" : "delete", 1 + Math.floor(random() * (ROWS + 2)), 1 + Math.floor(random() * 4));
      const moved = shiftedLayout(sheetWith({ rows: entries }), change).rows;
      const label = `seed ${SEED} case ${caseIndex} ${JSON.stringify({ entries, change })}`;
      Array.from({ length: ROWS + 8 }, (__, index) => {
        const target = movedIndex(index, change);
        if (target !== null) assert.deepEqual(resolvedParts(moved, target), resolvedParts(entries, index), `${label} row ${index + 1}`);
      });
      if (change.kind !== "insert") return;
      const across = spansOf(entries).filter(({ first, last }) => first + 1 < change.at && change.at <= last + 1);
      const expected = partsAt(
        across.map((span) => ({ ...span, first: 0, last: 0 })),
        0,
      );
      Array.from({ length: change.count }, (__, offset) =>
        assert.deepEqual(resolvedParts(moved, change.at - 1 + offset), expected, `${label} inserted row ${change.at + offset}`),
      );
    });
  });
});
