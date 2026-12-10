// The dirt the data profile finds in a column against pandas itself, over the columns
// tests/tools/generate_column_dirt_reference.py drew: the values written several ways
// (series.str.strip().str.casefold()), and the outliers outside the IQR fences (series.quantile).

import assert from "node:assert/strict";
import { foldedSpelling, spellingVariants } from "../../src/core/spellingVariants.ts";
import { outlierIndices } from "../../src/core/columnOutliers.ts";
import { describeReference, pandasReference } from "../engine/pandasReference.ts";

interface DirtCase {
  texts: string[];
  numbers: number[];
  expected: { folded: string[]; outliers: number[] };
}

const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every((each) => typeof each === "string");
const isNumberList = (value: unknown): value is number[] => Array.isArray(value) && value.every((each) => typeof each === "number");
const isExpected = (value: unknown): value is DirtCase["expected"] =>
  typeof value === "object" && value !== null && "folded" in value && isStringList(value.folded) && "outliers" in value && isNumberList(value.outliers);
const isDirtCase = (value: unknown): value is DirtCase =>
  typeof value === "object" &&
  value !== null &&
  "texts" in value &&
  isStringList(value.texts) &&
  "numbers" in value &&
  isNumberList(value.numbers) &&
  "expected" in value &&
  isExpected(value.expected);

const reference = pandasReference("column-dirt-reference.json", isDirtCase);

describeReference(
  "Column dirt against pandas",
  reference,
  ({ texts, numbers }) => JSON.stringify({ texts, numbers }),
  ({ texts, numbers, expected }) => {
    const folded = spellingVariants(texts).map((group) => foldedSpelling(group[0] ?? ""));
    assert.deepEqual(folded.toSorted(), expected.folded.toSorted());
    assert.deepEqual(outlierIndices(numbers), expected.outliers);
  },
);
