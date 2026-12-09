import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { filterViewNote } from "../../src/core/filterViewNote.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const NO_SPILLS = (): [] => [];

const TEXTS = [
  ["Region", "Margin"],
  ["West", "0.2"],
  ["East", "0.1"],
  ["West", "0.3"],
];

const sales = (fields: Partial<SpreadsheetSheet>): SpreadsheetSheet => ({ name: "Sales", data: [], ...fields });

describe("filterViewNote", () => {
  it("lists each view with the rows it shows, its sort and the one the sheet opens with, and the slicers", () => {
    const note = filterViewNote(
      [
        sales({
          filterViews: [{ name: "West", filters: [{ column: "A", values: ["West"] }], sort: { column: "B", direction: "descending" } }, { name: "All" }],
          activeFilterView: "West",
          slicers: [{ column: "A", title: "Region" }, { column: "B" }],
        }),
      ],
      () => TEXTS,
      () => [],
      NO_SPILLS,
    );
    assert.equal(
      note,
      ' Filter views (the person picks one above the sheet; the data is unchanged): "Sales" has "West" (shows 2 of 3 data rows; sorted by B descending; the sheet opens with it), "All" (shows 3 of 3 data rows); slicers on A (Region), B; the Excel download leaves out the slicers on A (no table with its header on row 1 holds the column, and Excel\'s slicers filter a table), B (no table with its header on row 1 holds the column, and Excel\'s slicers filter a table).',
    );
  });

  it("names each view's conditions and counts their rows from the values, read only for a view with a condition", () => {
    const values = [
      ["Region", "Margin"],
      ["West", 0.3],
      ["East", 0.1],
      ["West", 0.3],
    ];
    const view = (condition: Record<string, unknown>) =>
      sales({
        filterViews: [
          {
            name: "Big",
            filters: [
              { column: "B", condition },
              { column: "A", values: ["West"] },
            ],
          },
        ],
      });
    assert.match(
      filterViewNote(
        [view({ operator: ">", value: "0.2", or: { operator: "=", value: "n*" } })],
        () => TEXTS,
        () => values,
        NO_SPILLS,
      ),
      /"Big" \(shows 2 of 3 data rows; B > 0\.2 or = "n\*"\)/,
    );
    const read: string[] = [];
    filterViewNote(
      [sales({ filterViews: [{ name: "West", filters: [{ column: "A", values: ["West"] }] }] })],
      () => TEXTS,
      () => {
        read.push("values");
        return values;
      },
      NO_SPILLS,
    );
    assert.deepEqual(read, []);
  });

  it("says nothing for sheets without views, and calculates no sheet then", () => {
    assert.equal(
      filterViewNote(
        [sales({})],
        () => {
          throw new Error("not calculated");
        },
        () => [],
        NO_SPILLS,
      ),
      "",
    );
  });

  it("names a kept value no row shows, and the parts that could not be read", () => {
    const note = filterViewNote(
      [sales({ filterViews: [{ name: "Typo", filters: [{ column: "A", values: ["Wset"] }] }], slicers: "A" })],
      () => TEXTS,
      () => [],
      NO_SPILLS,
    );
    assert.match(note, /"Typo" \(shows 0 of 3 data rows\)/);
    assert.match(
      note,
      / 2 filter view or slicer part\(s\) to check: Sales: slicers "A" is not a list; Sales: "Typo": column A keeps "Wset", which no row shows\./,
    );
  });
});

describe("executeSpreadsheet with filter views", () => {
  it("lists the views from the texts the card shows, formats and formulas included", async () => {
    const sheets: SpreadsheetSheet[] = [
      {
        name: "Sales",
        data: [
          ["Region", "Amount"],
          ["West", { v: 1000, f: "#,##0" }],
          ["East", "=B2/2"],
        ],
        filterViews: [{ name: "Big", filters: [{ column: "B", values: ["1,000", "500"] }] }],
      },
    ];
    const result = await executeSpreadsheet({}, { title: "T", sheets });
    assert.match(result.message ?? "", /"Sales" has "Big" \(shows 2 of 2 data rows\)/);
  });
});
