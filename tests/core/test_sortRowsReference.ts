// The sort edit op against pandas itself: the row orders tests/tools/generate_sort_rows_reference.py drew from
// DataFrame.sort_values(kind="stable", na_position="last"), matched id for id.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.ts";
import { readEdits } from "../../src/core/editRequests.ts";
import { indexToColumn } from "../../src/engine/parser.ts";
import { isRecord } from "../../src/engine/guards.ts";
import type { StorableCell } from "../../src/core/types.ts";

interface ReferenceCase {
  rows: (number | string | null)[][];
  by: { column: number; descending: boolean }[];
  order: number[];
}

const isCase = (value: unknown): value is ReferenceCase =>
  isRecord(value) && Array.isArray(value["rows"]) && Array.isArray(value["by"]) && Array.isArray(value["order"]);

const fixture: unknown = JSON.parse(readFileSync(new URL("./fixtures/sort-rows-reference.json", import.meta.url), "utf8"));
const cases = isRecord(fixture) && Array.isArray(fixture["cases"]) ? fixture["cases"].filter(isCase) : [];

const cellOf = (value: number | string | null): StorableCell => (value === null ? null : { v: value });

describe("the sort op against pandas' stable sort_values", () => {
  it("reads every case of the fixture", () => assert.ok(cases.length > 0));

  cases.forEach((reference, index) => {
    it(`case ${index + 1}: lands the rows in pandas' order`, () => {
      const width = reference.rows[0]?.length ?? 1;
      const range = `Data!A1:${indexToColumn(width - 1)}${reference.rows.length}`;
      const by = reference.by.map(({ column, descending }) => ({ column: indexToColumn(column), descending }));
      const read = readEdits([{ op: "sort", range, by }]);
      assert.deepEqual(read.problems, []);
      const outcome = applyWorkbookEdits([{ name: "Data", data: reference.rows.map((row) => row.map(cellOf)) }], read.requests);
      assert.ok(outcome.ok, outcome.ok ? "" : outcome.problems.join("; "));
      const ids = outcome.sheets[0]?.data.map((row) => (isRecord(row[0]) ? row[0]["v"] : row[0]));
      assert.deepEqual(ids, reference.order);
    });
  });
});
