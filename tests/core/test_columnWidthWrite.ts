import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withColumnWidthWritten, withSheetColumnWidth } from "../../src/core/columnWidthWrite.ts";
import { readSheetLayout, WIDEST_COLUMN_PX } from "../../src/core/sheetLayout.ts";
import { partsAt } from "../../src/core/axisSpans.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";
import { seededRandom } from "../engine/seededRandom.ts";

const sheetWith = (columns?: unknown): SpreadsheetSheet => ({ name: "S", data: [[1, 2, 3]], ...(columns === undefined ? {} : { columns }) });
const widthAt = (sheet: SpreadsheetSheet | null, col: number): number | undefined => partsAt(readSheetLayout(sheet ?? {}).layout.columns, col).size;

describe("withColumnWidthWritten", () => {
  it("writes a width into a sheet without columns, by letter and in whole pixels", () => {
    assert.deepEqual(withColumnWidthWritten(sheetWith(), 1, 140.6)?.columns, [{ column: "B", width: 141 }]);
    assert.deepEqual(withColumnWidthWritten(sheetWith(), 27, 90)?.columns, [{ column: "AB", width: 90 }]);
  });

  it("replaces the column's own width entry, so dragging again does not grow the list", () => {
    const once = withColumnWidthWritten(sheetWith([{ column: "B", width: 80 }]), 1, 120);
    assert.deepEqual(once?.columns, [{ column: "B", width: 120 }]);
    assert.deepEqual(
      withColumnWidthWritten(
        sheetWith([
          { column: "b", width: 80 },
          { column: "B:B", width: 90 },
        ]),
        1,
        60,
      )?.columns,
      [{ column: "B", width: 60 }],
    );
  });

  it("keeps entries for other columns, ranges and ones setting more than a width, and lets the new one win", () => {
    const columns = [{ column: "A", width: 50 }, { column: "B:C", width: 70 }, { column: "B", width: 80, hidden: false }, "junk"];
    const written = withColumnWidthWritten(sheetWith(columns), 1, 200);
    assert.deepEqual(written?.columns, [...columns, { column: "B", width: 200 }]);
    assert.equal(widthAt(written, 1), 200);
    assert.equal(widthAt(written, 2), 70);
  });

  it("keeps an entry for the column the layout cannot read as a width, which is not the drag's to replace", () => {
    [{ column: "B" }, { column: "B", width: "wide" }, { column: "B", width: -5 }, { column: "B", width: 1e9 }, { column: "ZZZZ", width: 50 }].forEach((entry) =>
      assert.deepEqual(withColumnWidthWritten(sheetWith([entry]), 1, 90)?.columns, [entry, { column: "B", width: 90 }], JSON.stringify(entry)),
    );
    const sheet = sheetWith([{ column: "B" }]);
    assert.equal(withColumnWidthWritten(sheet, 1, null), sheet);
  });

  it("keeps the width within what the layout reads", () => {
    assert.equal(widthAt(withColumnWidthWritten(sheetWith(), 0, WIDEST_COLUMN_PX * 2), 0), WIDEST_COLUMN_PX);
    assert.equal(widthAt(withColumnWidthWritten(sheetWith(), 0, 0.2), 0), 1);
  });

  it("drops the column's own widths for its content's width, leaving a range's", () => {
    assert.deepEqual(
      withColumnWidthWritten(
        sheetWith([
          { column: "B", width: 80 },
          { column: "A:C", width: 70 },
        ]),
        1,
        null,
      )?.columns,
      [{ column: "A:C", width: 70 }],
    );
    assert.deepEqual(withColumnWidthWritten(sheetWith([{ column: "B", width: 80 }]), 1, null)?.columns, []);
  });

  it("answers the sheet itself when there is nothing to drop, and null when columns is not a list", () => {
    const sheet = sheetWith([{ column: "A", width: 50 }]);
    assert.equal(withColumnWidthWritten(sheet, 1, null), sheet);
    assert.equal(withColumnWidthWritten(sheetWith(), 1, null)?.columns, undefined);
    assert.equal(withColumnWidthWritten(sheetWith("B"), 1, 90), null);
    assert.equal(withColumnWidthWritten(sheetWith({ column: "B" }), 1, null), null);
  });
});

describe("withSheetColumnWidth", () => {
  const other: SpreadsheetSheet = { name: "T", data: [[1]] };

  it("writes only the sheet named by index", () => {
    const after = withSheetColumnWidth([sheetWith(), other], 0, 2, 90);
    assert.deepEqual(after?.[0]?.columns, [{ column: "C", width: 90 }]);
    assert.equal(after?.[1], other);
  });

  it("writes nothing for a protected sheet, a missing one, or a change that changes nothing", () => {
    const locked: SpreadsheetSheet = { ...sheetWith(), protection: { allow: [] } };
    assert.equal(withSheetColumnWidth([locked], 0, 0, 90), null);
    assert.equal(withSheetColumnWidth([sheetWith()], 3, 0, 90), null);
    assert.equal(withSheetColumnWidth([sheetWith()], 0, 0, null), null);
  });

  it("leaves every other column's width as it was, and gives this one the width (generated)", () => {
    const SEED = 1196;
    const random = seededRandom(SEED);
    const letters = ["A", "B", "C", "D", "E"];
    Array.from({ length: 1000 }, (_, caseIndex) => {
      const columns = Array.from({ length: Math.floor(random() * 5) }, () => {
        const first = Math.floor(random() * letters.length);
        const last = Math.min(letters.length - 1, first + Math.floor(random() * 2));
        const column = first === last ? letters[first] : `${letters[first]}:${letters[last]}`;
        return random() < 0.7 ? { column, width: 40 + Math.floor(random() * 100) } : { column, hidden: random() < 0.5 };
      });
      const col = Math.floor(random() * letters.length);
      const width = random() < 0.3 ? null : 30 + Math.floor(random() * 300);
      const before = sheetWith(columns);
      const after = withColumnWidthWritten(before, col, width);
      const label = `seed ${SEED} case ${caseIndex} ${JSON.stringify({ columns, col, width })}`;
      letters.forEach((__, index) => {
        if (index !== col)
          assert.deepEqual(partsAt(readSheetLayout(after ?? {}).layout.columns, index), partsAt(readSheetLayout(before).layout.columns, index), label);
      });
      assert.equal(partsAt(readSheetLayout(after ?? {}).layout.columns, col).hidden, partsAt(readSheetLayout(before).layout.columns, col).hidden, label);
      if (width !== null) assert.equal(widthAt(after, col), width, label);
    });
  });
});
