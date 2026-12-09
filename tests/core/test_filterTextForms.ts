import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { filtersInForm } from "../../src/core/filterTextForms.js";
import { rowsHiddenByFilters } from "../../src/core/filterViewRows.js";
import { pick, seededRandom } from "../engine/seededRandom.ts";

const MONTH_FIRST = [
  ["Date", "Region"],
  ["03/04/2025", "West"],
  ["12/01/2025", "East"],
  ["03/04/2025", "North"],
  ["", "South"],
];
const DAY_FIRST = [
  ["Date", "Region"],
  ["04/03/2025", "West"],
  ["01/12/2025", "East"],
  ["04/03/2025", "North"],
  ["", "South"],
];

describe("filtersInForm", () => {
  it("writes each kept text as the same cells show it in the other form", () => {
    assert.deepEqual(filtersInForm([{ col: 0, shown: ["04/03/2025", ""] }], DAY_FIRST, MONTH_FIRST), [{ col: 0, shown: ["03/04/2025", ""] }]);
    assert.deepEqual(filtersInForm([{ col: 0, shown: ["03/04/2025"] }], MONTH_FIRST, DAY_FIRST), [{ col: 0, shown: ["04/03/2025"] }]);
  });

  it("keeps a text no row shows, a column the rows lack, and the same texts when both forms agree", () => {
    assert.deepEqual(
      filtersInForm(
        [
          { col: 0, shown: ["Wset"] },
          { col: 7, shown: ["x"] },
        ],
        DAY_FIRST,
        MONTH_FIRST,
      ),
      [
        { col: 0, shown: ["Wset"] },
        { col: 7, shown: ["x"] },
      ],
    );
    assert.deepEqual(filtersInForm([{ col: 1, shown: ["West"] }], DAY_FIRST, MONTH_FIRST), [{ col: 1, shown: ["West"] }]);
    assert.deepEqual(filtersInForm([], DAY_FIRST, MONTH_FIRST), []);
    assert.deepEqual(filtersInForm([{ col: 0, shown: ["a"] }], [], []), [{ col: 0, shown: ["a"] }]);
  });

  it("shows the same rows in either form, and comes back to what it started from (generated)", () => {
    const random = seededRandom(1108);
    Array.from({ length: 300 }, (_, round) => round).forEach((round) => {
      const days = Array.from({ length: 1 + Math.floor(random() * 8) }, () => [1 + Math.floor(random() * 28), 1 + Math.floor(random() * 12)]);
      const cells = days.map(([day, month]) => [String(day).padStart(2, "0"), String(month).padStart(2, "0")]);
      const dayFirst = [["Date"], ...cells.map(([day, month]) => [`${day}/${month}/2025`])];
      const monthFirst = [["Date"], ...cells.map(([day, month]) => [`${month}/${day}/2025`])];
      const kept = dayFirst
        .slice(1)
        .filter(() => random() < 0.5)
        .map((row) => row[0] ?? "");
      const filter = [{ col: 0, shown: [...new Set([...kept, pick(random, ["", "none"])])] }];
      const saved = filtersInForm(filter, dayFirst, monthFirst);
      assert.deepEqual(rowsHiddenByFilters(monthFirst, saved, []), rowsHiddenByFilters(dayFirst, filter, []), `round ${round}`);
      assert.deepEqual(filtersInForm(saved, monthFirst, dayFirst), filter, `round ${round}`);
    });
  });

  it("carries a condition as it is, which reads values and not texts", () => {
    const condition = { first: { operator: ">=" as const, value: "45658" }, second: null };
    const workbook = [["Date"], ["01/02/2025"]];
    const card = [["Date"], ["02/01/2025"]];
    assert.deepEqual(filtersInForm([{ col: 0, shown: ["01/02/2025"], condition }], workbook, card), [{ col: 0, shown: ["02/01/2025"], condition }]);
  });

  it("keeps every row a text keeps when a typed text and a date read alike in one form", () => {
    const workbook = [["Date"], ["03/04/2025"], ["03/04/2025"], ["01/12/2025"]];
    const card = [["Date"], ["03/04/2025"], ["04/03/2025"], ["12/01/2025"]];
    const onCard = filtersInForm([{ col: 0, shown: ["03/04/2025"] }], workbook, card);
    assert.deepEqual(onCard, [{ col: 0, shown: ["03/04/2025", "04/03/2025"] }]);
    assert.deepEqual([...rowsHiddenByFilters(card, onCard, [])], [3]);
  });

  it("never hides in the other form a row the filter keeps, typed texts and dates mixed (generated)", () => {
    const random = seededRandom(1191);
    Array.from({ length: 300 }, (_, round) => round).forEach((round) => {
      const cells = Array.from({ length: 1 + Math.floor(random() * 8) }, () => [
        pick(random, ["01", "03", "04", "12"]),
        pick(random, ["01", "03", "04", "12"]),
        random() < 0.3,
      ]);
      const workbook = [["Date"], ...cells.map(([day, month, typed]) => [typed ? `${day}/${month}/2025` : `${month}/${day}/2025`])];
      const card = [["Date"], ...cells.map(([day, month]) => [`${day}/${month}/2025`])];
      const [from, to] = random() < 0.5 ? [workbook, card] : [card, workbook];
      const filter = [
        {
          col: 0,
          shown: from
            .slice(1)
            .filter(() => random() < 0.5)
            .map((row) => row[0] ?? ""),
        },
      ];
      const hiddenTo = rowsHiddenByFilters(to, filtersInForm(filter, from, to), []);
      [...hiddenTo].forEach((row) => assert.ok(rowsHiddenByFilters(from, filter, []).has(row), `round ${round}: row ${row}`));
    });
  });
});
