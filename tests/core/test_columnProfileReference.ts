// The column profile of the presentSpreadsheet reply against pandas itself, over the columns
// tests/tools/generate_column_profile_reference.py drew: its blanks, numbers, texts and distinct values
// exactly, and the min, max and mean of its numbers (the mean at a relative error of 1e-9).

import assert from "node:assert/strict";
import { columnProfile } from "../../src/core/columnProfile.ts";
import { closeToPandas, describeReference, isCellList, pandasReference } from "../engine/pandasReference.ts";

interface ProfileExpectation {
  blank: number;
  number: number;
  text: number;
  distinct: number;
  numbers: [number, number, number] | null;
}

interface ColumnCase {
  values: (number | string | null)[];
  expected: ProfileExpectation;
}

const isColumnCase = (value: unknown): value is ColumnCase =>
  typeof value === "object" && value !== null && "values" in value && isCellList(value.values) && "expected" in value && typeof value.expected === "object";

const reference = pandasReference("column-profile-reference.json", isColumnCase);

describeReference(
  "The column profile against pandas",
  reference,
  ({ values }) => JSON.stringify(values),
  ({ values, expected }) => {
    const profile = columnProfile(values.map((value) => ({ value: value ?? "", blank: value === null, formula: false, date: false })));
    assert.deepEqual(
      [profile.counts.blank, profile.counts.number, profile.counts.text, profile.distinct],
      [expected.blank, expected.number, expected.text, expected.distinct],
    );
    const summary = profile.numbers === null ? null : [profile.numbers.min, profile.numbers.max, profile.numbers.mean];
    if (expected.numbers === null || summary === null) assert.equal(summary, expected.numbers);
    else expected.numbers.forEach((want, at) => assert.ok(closeToPandas(summary[at] ?? Number.NaN, want), `${String(summary[at])} vs ${want}`));
  },
);
