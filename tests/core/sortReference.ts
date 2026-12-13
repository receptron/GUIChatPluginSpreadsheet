// What the sort op's reference tests share: reading a fixture of pandas' row orders, and the order the sort op lands.

import { it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.ts";
import { readEdits } from "../../src/core/editRequests.ts";
import { indexToColumn } from "agentcalc/internal/parser";
import { isRecord } from "agentcalc/internal/guards";
import type { StorableCell } from "../../src/core/types.ts";

/** The cases of `tests/core/fixtures/<file>` that `isCase` accepts. */
export function referenceCases<Case>(file: string, isCase: (value: unknown) => value is Case): Case[] {
  const fixture: unknown = JSON.parse(readFileSync(new URL(`./fixtures/${file}`, import.meta.url), "utf8"));
  return isRecord(fixture) && Array.isArray(fixture["cases"]) ? fixture["cases"].filter(isCase) : [];
}

/** The first-column ids of `rows` after the sort op sorts the whole of them by `by`, whose columns count from 0. */
export function sortedIds(rows: StorableCell[][], by: ({ column: number } & Record<string, unknown>)[]): unknown[] | undefined {
  const width = rows[0]?.length ?? 1;
  const range = `Data!A1:${indexToColumn(width - 1)}${rows.length}`;
  const read = readEdits([{ op: "sort", range, by: by.map((level) => ({ ...level, column: indexToColumn(level.column) })) }]);
  assert.deepEqual(read.problems, []);
  const outcome = applyWorkbookEdits([{ name: "Data", data: rows }], read.requests);
  assert.ok(outcome.ok, outcome.ok ? "" : outcome.problems.join("; "));
  return outcome.sheets[0]?.data.map((row) => (isRecord(row[0]) ? row[0]["v"] : row[0]));
}

/** One test that the fixture has cases, and one per case that the sort op lands `idsOf` its rows in pandas' order. */
export function itLandsPandasOrder<Case extends { order: number[] }>(cases: Case[], idsOf: (reference: Case) => unknown[] | undefined): void {
  it("reads every case of the fixture", () => assert.ok(cases.length > 0));
  cases.forEach((reference, index) => {
    it(`case ${index + 1}: lands the rows in pandas' order`, () => assert.deepEqual(idsOf(reference), reference.order));
  });
}
