// The sort edit op against pandas itself: the row orders tests/tools/generate_sort_rows_reference.py drew from
// DataFrame.sort_values(kind="stable", na_position="last"), matched id for id.

import { describe } from "node:test";
import { isRecord } from "agentcalc/internal/guards";
import type { StorableCell } from "../../src/core/types.ts";
import { itLandsPandasOrder, referenceCases, sortedIds } from "./sortReference.ts";

interface ReferenceCase {
  rows: (number | string | null)[][];
  by: { column: number; descending: boolean }[];
  order: number[];
}

const isCase = (value: unknown): value is ReferenceCase =>
  isRecord(value) && Array.isArray(value["rows"]) && Array.isArray(value["by"]) && Array.isArray(value["order"]);

const cases = referenceCases("sort-rows-reference.json", isCase);

const cellOf = (value: number | string | null): StorableCell => (value === null ? null : { v: value });

describe("the sort op against pandas' stable sort_values", () => {
  itLandsPandasOrder(cases, (reference) =>
    sortedIds(
      reference.rows.map((row) => row.map(cellOf)),
      reference.by,
    ),
  );
});
