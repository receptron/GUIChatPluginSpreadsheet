// Fill series: the leading filled cells of a line continued into the rest, as Excel's fill handle extends a selection.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { monthStep, seriesCells, seriesWrites } from "../../src/vue/fillSeries.ts";
import { linearContinuation } from "../../src/vue/seriesLine.ts";
import { withCellsWritten } from "../../src/vue/cellBlocks.ts";
import { LAST_SERIAL } from "../../src/engine/date-calendar.ts";
import type { StorableCell } from "../../src/core/types.ts";

// 2025-01-15 and the 15th of the months after it, as Excel serials.
const JAN_15 = 45672;
const FEB_15 = 45703;
const MAR_15 = 45731;
const dated = (v: number) => ({ v, f: "yyyy-mm-dd" });
// 9999-12-31, the last date Excel shows.
const LAST_DAY = LAST_SERIAL;

describe("linearContinuation", () => {
  it("steps a single number by 1", () => {
    assert.deepEqual(linearContinuation([5], 3), [6, 7, 8]);
  });

  it("goes on by the step of an evenly spaced seed, up or down", () => {
    assert.deepEqual(linearContinuation([1, 3], 3), [5, 7, 9]);
    assert.deepEqual(linearContinuation([10, 8, 6], 2), [4, 2]);
    assert.deepEqual(linearContinuation([4, 4], 2), [4, 4]);
  });

  it("follows the least-squares line of an uneven seed, as Excel's best fit does", () => {
    // 1, 2, 4: slope 1.5 through the mean (1, 7/3).
    assert.deepEqual(linearContinuation([1, 2, 4], 2), [5.33333333333333, 6.83333333333333]);
  });

  it("drops float noise past 15 significant digits", () => {
    assert.deepEqual(linearContinuation([0.1, 0.2], 3), [0.3, 0.4, 0.5]);
  });

  it("keeps numbers near the largest from overflowing, and stops where the line leaves the numbers", () => {
    assert.deepEqual(linearContinuation([1e308, 1e308], 2), [1e308, 1e308]);
    assert.deepEqual(linearContinuation([-1e308, 1e308], 2), []);
    assert.deepEqual(linearContinuation([1e308, 1.5e308], 3), [], "the next, 2e308, is past the largest number");
    assert.deepEqual(linearContinuation([Number.MAX_VALUE], 1), [Number.MAX_VALUE]);
  });

  it("gives nothing for no cells to fill", () => {
    assert.deepEqual(linearContinuation([1, 2], 0), []);
  });
});

describe("monthStep", () => {
  it("is the months between dates on the same day a whole number of months apart", () => {
    assert.equal(monthStep([JAN_15, FEB_15]), 1);
    assert.equal(monthStep([JAN_15, FEB_15, MAR_15]), 1);
    assert.equal(monthStep([MAR_15, JAN_15]), -2);
    // Date-times at the same time of day go by months too.
    assert.equal(monthStep([JAN_15 + 0.5, FEB_15 + 0.5]), 1);
  });

  it("is null for one date, uneven months, another day, another time of day, or a serial off the calendar", () => {
    assert.equal(monthStep([JAN_15]), null);
    assert.equal(monthStep([]), null);
    assert.equal(monthStep([JAN_15, FEB_15, FEB_15 + 59]), null);
    assert.equal(monthStep([JAN_15, FEB_15 + 1]), null);
    assert.equal(monthStep([JAN_15, JAN_15]), null);
    assert.equal(monthStep([JAN_15, FEB_15 + 0.5]), null);
    assert.equal(monthStep([JAN_15 + 0.25, FEB_15 + 0.5]), null);
    assert.equal(monthStep([0, 31]), null);
    assert.equal(monthStep([-5, 26]), null);
  });
});

describe("seriesCells", () => {
  it("counts numbers on, keeping the seed cell's format and style", () => {
    assert.deepEqual(seriesCells([1, 2], 2), [3, 4]);
    assert.deepEqual(
      seriesCells(
        [
          { v: 1, f: "0.0" },
          { v: 2, f: "0.00" },
        ],
        3,
      ),
      [
        { v: 3, f: "0.0" },
        { v: 4, f: "0.00" },
        { v: 5, f: "0.0" },
      ],
    );
  });

  it("goes on by months for dates formatted as dates a month apart, and by days otherwise", () => {
    assert.deepEqual(
      seriesCells(
        [
          { v: JAN_15, f: "yyyy-mm-dd" },
          { v: FEB_15, f: "yyyy-mm-dd" },
        ],
        1,
      ),
      [{ v: MAR_15, f: "yyyy-mm-dd" }],
    );
    assert.deepEqual(seriesCells([{ v: JAN_15, f: "yyyy-mm-dd" }], 2), [
      { v: JAN_15 + 1, f: "yyyy-mm-dd" },
      { v: JAN_15 + 2, f: "yyyy-mm-dd" },
    ]);
    // The same serials without a date format are plain numbers.
    assert.deepEqual(seriesCells([JAN_15, FEB_15], 1), [FEB_15 + (FEB_15 - JAN_15)]);
  });

  it("goes on in whole days from whole-day dates unevenly apart; a seed with a time of day keeps its fraction", () => {
    // The best-fit line of +0, +2, +3 days reaches +4.67 and +6.17; a date series writes whole days.
    assert.deepEqual(seriesCells([dated(JAN_15), dated(JAN_15 + 2), dated(JAN_15 + 3)], 2), [dated(JAN_15 + 5), dated(JAN_15 + 6)]);
    assert.deepEqual(seriesCells([dated(JAN_15 + 0.5), dated(JAN_15 + 1.5)], 1), [dated(JAN_15 + 2.5)]);
    // Date-times a month apart at the same time of day go on by months at that time.
    assert.deepEqual(seriesCells([dated(JAN_15 + 0.5), dated(FEB_15 + 0.5)], 1), [dated(MAR_15 + 0.5)]);
    // The same uneven seed without a date format follows the line exactly.
    assert.deepEqual(seriesCells([1, 3, 4], 1), [5.66666666666667]);
  });

  it("continues ISO date text as dates, a month's last day held where a month is shorter", () => {
    assert.deepEqual(seriesCells(["2025-01-31"], 2), ["2025-02-01", "2025-02-02"]);
    assert.deepEqual(seriesCells(["2025-01-31", "2025-03-31"], 4), ["2025-05-31", "2025-07-31", "2025-09-30", "2025-11-30"]);
    // Different days of the month are days apart, not months.
    assert.deepEqual(seriesCells(["2024-01-31", "2024-02-29"], 1), ["2024-03-29"]);
    assert.deepEqual(seriesCells(["2025-01-15", "2025-02-15"], 2), ["2025-03-15", "2025-04-15"]);
    assert.deepEqual(seriesCells(["2025-12-15", "2026-12-15"], 1), ["2027-12-15"]);
  });

  it("stops at Excel's last date", () => {
    assert.deepEqual(seriesCells(["9999-12-30"], 3), ["9999-12-31"]);
    assert.deepEqual(seriesCells(["9999-10-15", "9999-11-15"], 3), ["9999-12-15"]);
    assert.deepEqual(seriesCells(["1900-01-02", "1900-01-01"], 3), []);
    // A time of day on the last date is still on the calendar; the next day is not.
    assert.deepEqual(seriesCells([dated(LAST_DAY - 1.5), dated(LAST_DAY - 0.5)], 2), [dated(LAST_DAY + 0.5)]);
    // Whole days are rounded before the check, so a best fit just short of the day after the last stops there.
    assert.deepEqual(seriesCells([dated(LAST_DAY - 3), dated(LAST_DAY - 1), dated(LAST_DAY - 1)], 3), [dated(LAST_DAY)]);
  });

  it("is null for a seed that is not numbers or dates: text, logicals, formulas, a mix, or text that is no date", () => {
    [["a"], ["Item 1"], ["Mon"], [true], ["=A1"], ["=DATE(2025,1,15)"], [1, "a"], ["2025-01-15", 3], ["2025-13-45"], ["1/32/2025"], [Number.NaN]].forEach(
      (seed) => assert.equal(seriesCells(seed, 2), null, JSON.stringify(seed)),
    );
  });

  it("goes on with a date written as text in the seed's own form, by days or by months", () => {
    const cases: [string[], string[]][] = [
      [["1/15/2025"], ["1/16/2025", "1/17/2025"]],
      [["1/30/2025"], ["1/31/2025", "2/1/2025"]],
      [["01/30/2025"], ["01/31/2025", "02/01/2025"]],
      [["15-Jan-2025"], ["16-Jan-2025", "17-Jan-2025"]],
      [["31-JAN-2025"], ["1-FEB-2025", "2-FEB-2025"]],
      [["January 31, 2025"], ["February 1, 2025", "February 2, 2025"]],
      [["2025-12-30"], ["2025-12-31", "2026-01-01"]],
      [["2025/1/31"], ["2025/2/1", "2025/2/2"]],
      [["2025年1月31日"], ["2025年2月1日", "2025年2月2日"]],
      [
        ["1/15/2025", "2/15/2025"],
        ["3/15/2025", "4/15/2025"],
      ],
      [
        ["1/31/2025", "1/24/2025"],
        ["1/17/2025", "1/10/2025"],
      ],
      [["Jan 2025"], ["Feb 2025", "Mar 2025"]],
      [
        ["2025-01", "2025-03"],
        ["2025-05", "2025-07"],
      ],
    ];
    cases.forEach(([seed, expected]) => assert.deepEqual(seriesCells(seed, 2), expected, JSON.stringify(seed)));
  });

  it("reads a date written as text day first when the card does", () => {
    assert.deepEqual(seriesCells(["31/01/2025"], 2, true), ["01/02/2025", "02/02/2025"]);
    assert.deepEqual(seriesCells(["1/2/2025"], 2, true), ["2/2/2025", "3/2/2025"]);
    assert.deepEqual(seriesCells(["1/2/2025"], 2, false), ["1/3/2025", "1/4/2025"]);
    assert.equal(seriesCells(["31/01/2025"], 2, false), null);
  });

  it("keeps a date text's format and style, and stops where a date leaves Excel's calendar", () => {
    assert.deepEqual(seriesCells([{ v: "1/15/2025", s: { b: true } }], 1), [{ v: "1/16/2025", s: { b: true } }]);
    assert.deepEqual(seriesCells(["12/30/9999"], 3), ["12/31/9999"]);
  });

  it("is null for date text it cannot write back: unevenly dated, a time that changes, or a form that will not read again", () => {
    assert.equal(seriesCells(["1/15/2025", "Jan 2025"], 2), null);
    assert.equal(seriesCells(["1/15/2025 10:00", "1/16/2025 11:00"], 2), null);
    assert.equal(seriesCells(["2025-01", "2025-02-15"], 2), null);
  });
});

describe("date text going on (generated)", () => {
  const forms: ((y: number, m: number, d: number) => string)[] = [
    (y, m, d) => `${m}/${d}/${y}`,
    (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    (y, m, d) => `${d}-${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]}-${y}`,
  ];
  it("writes each next day in the seed's form, reading back as consecutive days", () => {
    const days = [1, 9, 10, 27, 28, 29, 30, 31];
    forms.forEach((form) =>
      [2024, 2025].forEach((year) =>
        [1, 2, 9, 12].forEach((month) =>
          days
            .filter((day) => day <= new Date(Date.UTC(year, month, 0)).getUTCDate())
            .forEach((day) => {
              const next = new Date(Date.UTC(year, month - 1, day + 1));
              const expected = form(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
              assert.deepEqual(seriesCells([form(year, month, day)], 1), [expected], form(year, month, day));
            }),
        ),
      ),
    );
  });
});

const line = (length: number) => Array.from({ length }, (_, row) => ({ row, col: 0 }));
const continued = (column: StorableCell[], length: number): StorableCell[] => {
  const data = column.map((cell) => [cell]);
  return withCellsWritten(data, seriesWrites(data, line(length))).map((cells) => cells[0] ?? null);
};

describe("seriesWrites", () => {
  it("continues the leading filled cells into the rest of the line", () => {
    assert.deepEqual(continued([1, 2], 5), [1, 2, 3, 4, 5]);
    assert.deepEqual(continued([7], 3), [7, 8, 9]);
  });

  it("repeats a seed that does not count on, a formula's references moved to each place", () => {
    assert.deepEqual(continued(["a", "=A1*2"], 6), ["a", "=A1*2", "a", "=A3*2", "a", "=A5*2"]);
    assert.deepEqual(continued([true], 3), [true, true, true]);
  });

  it("takes the seed only up to the first empty cell and writes over the rest", () => {
    assert.deepEqual(continued([1, null, 9], 4), [1, 2, 3, 4]);
  });

  it("counts text on by the text rules, repeating the seed cells that do not count, a formula's references moved", () => {
    assert.deepEqual(continued(["Mon", "", ""], 3), ["Mon", "Tue", "Wed"]);
    assert.deepEqual(continued(["Item 1", "=A1", "", "", ""], 5), ["Item 1", "=A1", "Item 2", "=A3", "Item 3"]);
    assert.deepEqual(continued(["1/30/2025", "", ""], 3), ["1/30/2025", "1/31/2025", "2/1/2025"]);
  });

  it("reads date text as the card does: day first when told", () => {
    const data = [["1/2/2025"], [""]];
    assert.deepEqual(seriesWrites(data, line(2), true), [{ row: 1, col: 0, cell: "2/2/2025" }]);
    assert.deepEqual(seriesWrites(data, line(2), false), [{ row: 1, col: 0, cell: "1/3/2025" }]);
  });

  it("writes nothing when the line starts empty or has no room", () => {
    assert.deepEqual(seriesWrites([[null], [1]], line(2)), []);
    assert.deepEqual(seriesWrites([[1], [2]], line(2)), []);
    assert.deepEqual(seriesWrites([], []), []);
  });

  it("follows a line across a row, skipping the positions a line leaves out", () => {
    const data: StorableCell[][] = [[1, 2]];
    const across = [0, 1, 2, 3].map((col) => ({ row: 0, col }));
    assert.deepEqual(withCellsWritten(data, seriesWrites(data, across)), [[1, 2, 3, 4]]);
  });
});
