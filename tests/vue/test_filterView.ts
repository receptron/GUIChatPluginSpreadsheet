import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  NO_FILTER,
  columnValues,
  filterColumnOf,
  hiddenRowsOf,
  withColumnFilter,
  withFilterButtons,
  withHiddenRowsEmpty,
  withoutRows,
} from "../../src/vue/filterView.js";
import { withRowOrder, withSortMark } from "../../src/vue/sortView.js";
import { TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";
import { SpreadsheetError } from "../../src/engine/spreadsheet-errors.js";

const render = (values: unknown[][]): string => withHeadings(XLSX.utils.sheet_to_html(XLSX.utils.aoa_to_sheet(values), { id: TABLE_ID, editable: false }));
const shownRowNumbers = (html: string): number[] => [...html.matchAll(/id="spreadsheet-table-row-(\d+)"/g)].map((match) => Number(match[1]));
const label = (letters: string, filtered: boolean): string => `Filter ${letters}${filtered ? " on" : ""}`;

describe("withColumnFilter", () => {
  it("sets, replaces and takes away a column's hidden texts, leaving the state it was given alone", () => {
    const one = withColumnFilter(NO_FILTER, 1, new Set(["East"]));
    assert.deepEqual([...one], [[1, new Set(["East"])]]);
    assert.equal(NO_FILTER.size, 0);
    const two = withColumnFilter(one, 2, new Set([""]));
    assert.deepEqual([...two.keys()], [1, 2]);
    assert.deepEqual([...(withColumnFilter(two, 1, new Set(["West"])).get(1) ?? [])], ["West"]);
    assert.deepEqual([...withColumnFilter(two, 1, new Set()).keys()], [2]);
    assert.equal(one.size, 1);
  });
});

describe("columnValues", () => {
  it("lists each distinct shown text once, in ascending sort order, the empty text last", () => {
    const values = [["h"], [3], ["b"], [null], [1], ["a"], [3], [true], [new SpreadsheetError("#N/A")]];
    const texts = [["h"], ["3"], ["b"], [""], ["1"], ["a"], ["3"], ["TRUE"], ["#N/A"]];
    assert.deepEqual(columnValues(values, texts, 0, "en"), ["1", "3", "a", "b", "TRUE", "#N/A", ""]);
  });

  it("counts a row too short to reach the column as empty, and skips the header", () => {
    const values = [["h", "k"], ["x", 2], ["y"]];
    const texts = [["h", "k"], ["x", "2"], ["y"]];
    assert.deepEqual(columnValues(values, texts, 1, "en"), ["2", ""]);
    assert.deepEqual(columnValues(values, texts, 5, "en"), [""]);
  });

  it("lists nothing for a sheet that is only a header, or empty", () => {
    assert.deepEqual(columnValues([["h"]], [["h"]], 0, "en"), []);
    assert.deepEqual(columnValues([], [], 0, "en"), []);
  });

  it("lists one text for values that show the same", () => {
    assert.deepEqual(columnValues([["h"], [0.5], ["50%"]], [["h"], ["50%"], ["50%"]], 0, "en"), ["50%"]);
  });
});

describe("hiddenRowsOf", () => {
  const texts = [["Region", "Status"], ["East", "open"], ["West", ""], ["East", "done"], ["North"]];

  it("hides nothing with no filter", () => {
    assert.deepEqual([...hiddenRowsOf(texts, NO_FILTER)], []);
  });

  it("hides the rows whose text in a filtered column is hidden, never the header", () => {
    assert.deepEqual([...hiddenRowsOf(texts, new Map([[0, new Set(["East"])]]))], [1, 3]);
    assert.deepEqual([...hiddenRowsOf(texts, new Map([[0, new Set(["Region", "West"])]]))], [2]);
  });

  it("treats an empty cell and a short row alike as the empty text", () => {
    assert.deepEqual([...hiddenRowsOf(texts, new Map([[1, new Set([""])]]))], [2, 4]);
  });

  it("hides a row when any filter hides it", () => {
    const filters = new Map([
      [0, new Set(["North"])],
      [1, new Set(["open"])],
    ]);
    assert.deepEqual([...hiddenRowsOf(texts, filters)], [1, 4]);
  });

  it("hides nothing for a text no row holds, or an empty sheet", () => {
    assert.deepEqual([...hiddenRowsOf(texts, new Map([[0, new Set(["South"])]]))], []);
    assert.deepEqual([...hiddenRowsOf([], new Map([[0, new Set([""])]]))], []);
  });
});

describe("withHiddenRowsEmpty", () => {
  it("empties the hidden rows and keeps every row's place", () => {
    assert.deepEqual(withHiddenRowsEmpty([[1], [2, 3], [4]], new Set([1])), [[1], [], [4]]);
    assert.deepEqual(withHiddenRowsEmpty([[1]], new Set()), [[1]]);
    assert.deepEqual(withHiddenRowsEmpty([], new Set([0])), []);
  });
});

describe("withoutRows", () => {
  const table = render([["h"], ["a"], ["b"], ["c"]]);

  it("leaves out the hidden rows by their row number, keeping the others' ids and order", () => {
    const html = withoutRows(table, new Set([2]));
    assert.deepEqual(shownRowNumbers(html), [1, 2, 4]);
    assert.ok(html.includes('id="spreadsheet-table-A4"'));
    assert.ok(!html.includes('id="spreadsheet-table-A3"'));
  });

  it("finds a hidden row wherever a sort put it", () => {
    const sorted = withRowOrder(table, [3, 2, 1]);
    assert.deepEqual(shownRowNumbers(withoutRows(sorted, new Set([1, 3]))), [1, 3]);
  });

  it("returns the table as it is when nothing is hidden, or there is no body", () => {
    assert.equal(withoutRows(table, new Set()), table);
    assert.equal(withoutRows(table, new Set([9])), table);
    assert.equal(withoutRows("<table></table>", new Set([1])), "<table></table>");
    assert.equal(withoutRows("", new Set([1])), "");
  });
});

describe("withFilterButtons", () => {
  const table = render([
    ["h", "k"],
    ["a", 1],
  ]);

  it("puts a button in every column letter, naming its column", () => {
    const html = withFilterButtons(table, NO_FILTER, label);
    const buttons = [...html.matchAll(/<button[^>]*data-filter-col="(\d+)"[^>]*aria-label="([^"]*)"/g)].map((match) => [match[1], match[2]]);
    assert.deepEqual(buttons, [
      ["0", "Filter A"],
      ["1", "Filter B"],
    ]);
    assert.ok(html.includes('id="spreadsheet-table-col-B">B<button'));
    assert.ok(!html.includes("ss-filtered"));
  });

  it("marks the filtered columns only", () => {
    const html = withFilterButtons(table, new Map([[1, new Set(["a"])]]), label);
    assert.match(html, /class="ss-filter-button ss-filtered" data-filter-col="1"[^>]*aria-label="Filter B on"/);
    assert.match(html, /class="ss-filter-button" data-filter-col="0"/);
  });

  it("keeps a sorted column's mark", () => {
    const html = withFilterButtons(withSortMark(table, { col: 0, direction: "ascending" }), NO_FILTER, label);
    assert.match(html, /aria-sort="ascending">A<button[^>]*data-filter-col="0"/);
  });

  it("escapes the label", () => {
    assert.ok(withFilterButtons(table, NO_FILTER, () => `"<x>`).includes('aria-label="&quot;&lt;x&gt;"'));
  });

  it("leaves markup without column letters alone", () => {
    assert.equal(withFilterButtons("<table></table>", NO_FILTER, label), "<table></table>");
  });
});

describe("filterColumnOf", () => {
  it("reads a column index, and nothing else", () => {
    assert.equal(filterColumnOf("0"), 0);
    assert.equal(filterColumnOf("27"), 27);
    [null, "", "-1", "1.5", "B", " 1"].forEach((attribute) => assert.equal(filterColumnOf(attribute), null, String(attribute)));
  });
});

describe("hiddenRowsOf and withoutRows, generated sheets", () => {
  const SEED = Number(process.env.SEED ?? Date.now() % 1_000_000);
  const ROUNDS = 300;
  const MAX_ROWS = 12;
  const MAX_COLS = 3;
  const TEXTS = ["", "a", "b", "c"];

  // A small deterministic generator, so a failing seed reproduces.
  const generator = (seed: number) => {
    const state = { value: seed || 1 };
    return (limit: number): number => {
      state.value = (state.value * 1_103_515_245 + 12_345) % 2_147_483_648;
      return state.value % limit;
    };
  };

  it(`shows the header and exactly the rows every filter keeps, sorted or not (seed ${SEED})`, () => {
    const next = generator(SEED);
    Array.from({ length: ROUNDS }).forEach(() => {
      const width = 1 + next(MAX_COLS);
      const texts = Array.from({ length: 1 + next(MAX_ROWS) }, (_, row) =>
        row === 0 ? Array.from({ length: width }, () => "h") : Array.from({ length: 1 + next(width) }, () => TEXTS[next(TEXTS.length)] ?? ""),
      );
      const filters = new Map(
        Array.from({ length: width }, (_, col) => col)
          .filter(() => next(2) === 0)
          .map((col): [number, Set<string>] => [col, new Set(TEXTS.filter(() => next(2) === 0))]),
      );
      const hidden = hiddenRowsOf(texts, filters);
      const keeps = (row: number): boolean => [...filters].every(([col, set]) => !set.has(texts[row]?.[col] ?? ""));
      const expected = texts.map((_, row) => row).filter((row) => row === 0 || keeps(row));
      const order = texts
        .map((_, row) => row)
        .slice(1)
        .reverse();
      const html = withoutRows(withRowOrder(render(texts), next(2) === 0 ? order : []), hidden);
      const context = JSON.stringify({ texts, filters: [...filters].map(([col, set]) => [col, [...set]]) });
      assert.deepEqual(
        [...shownRowNumbers(html)].sort((a, b) => a - b),
        expected.map((row) => row + 1),
        context,
      );
      assert.equal(shownRowNumbers(html)[0], 1, context);
    });
  });
});
