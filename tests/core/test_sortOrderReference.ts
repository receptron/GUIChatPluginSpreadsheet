// The sort edit op's custom-order and colour levels against pandas itself: the row orders
// tests/tools/generate_sort_order_reference.py drew from DataFrame.sort_values(kind="stable", na_position="last")
// over rank columns, matched id for id.

import { describe } from "node:test";
import { isRecord } from "agentcalc/internal/guards";
import type { StorableCell } from "../../src/core/types.ts";
import { itLandsPandasOrder, referenceCases, sortedIds } from "./sortReference.ts";

type ReferenceValue = number | string | null;
type ReferenceStyle = { fill?: string; color?: string } | null;

interface ReferenceCase {
  rows: ReferenceValue[][];
  styles: ReferenceStyle[][];
  by: ({ column: number; descending: boolean } & Record<string, unknown>)[];
  order: number[];
}

const isCase = (value: unknown): value is ReferenceCase =>
  isRecord(value) && Array.isArray(value["rows"]) && Array.isArray(value["styles"]) && Array.isArray(value["by"]) && Array.isArray(value["order"]);

const cases = referenceCases("sort-order-reference.json", isCase);

function cellOf(value: ReferenceValue, style: ReferenceStyle | undefined): StorableCell {
  const styled = style === null || style === undefined ? {} : { s: style };
  if (value === null) return style === null || style === undefined ? null : { v: null, ...styled };
  return { v: value, ...styled };
}

describe("the sort op's custom order and colour levels against pandas' stable sort_values", () => {
  itLandsPandasOrder(cases, (reference) =>
    sortedIds(
      reference.rows.map((row, rowIndex) => row.map((value, col) => cellOf(value, reference.styles[rowIndex]?.[col]))),
      reference.by,
    ),
  );
});
