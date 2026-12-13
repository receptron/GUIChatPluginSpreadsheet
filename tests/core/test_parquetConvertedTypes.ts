// The converted type a Parquet schema element's logical type stands for, where hyparquet decodes a type only from
// the converted one; every other element unchanged.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SchemaElement } from "hyparquet";
import { withConvertedType } from "../../src/core/parquetConvertedTypes.js";

const DECIMAL_PRECISION = 9;
const DECIMAL_SCALE = 2;

describe("withConvertedType", () => {
  it("gives a DATE, DECIMAL or JSON written with the logical type alone its converted type", () => {
    const day: SchemaElement = { name: "day", type: "INT32", logical_type: { type: "DATE" } };
    assert.deepEqual(withConvertedType(day), { ...day, converted_type: "DATE" });
    const json: SchemaElement = { name: "doc", type: "BYTE_ARRAY", logical_type: { type: "JSON" } };
    assert.deepEqual(withConvertedType(json), { ...json, converted_type: "JSON" });
    const decimal: SchemaElement = {
      name: "dec",
      type: "FIXED_LEN_BYTE_ARRAY",
      logical_type: { type: "DECIMAL", precision: DECIMAL_PRECISION, scale: DECIMAL_SCALE },
    };
    assert.deepEqual(withConvertedType(decimal), { ...decimal, converted_type: "DECIMAL", scale: DECIMAL_SCALE, precision: DECIMAL_PRECISION });
  });
  it("reads an ENUM, by either type, as text", () => {
    const logical: SchemaElement = { name: "kind", type: "BYTE_ARRAY", logical_type: { type: "ENUM" } };
    assert.deepEqual(withConvertedType(logical), { ...logical, converted_type: "UTF8" });
    const converted: SchemaElement = { name: "kind", type: "BYTE_ARRAY", converted_type: "ENUM", logical_type: { type: "ENUM" } };
    assert.deepEqual(withConvertedType(converted), { ...converted, converted_type: "UTF8" });
  });
  it("keeps an element that already has its converted type, has no logical type, or whose logical type hyparquet reads", () => {
    const elements: SchemaElement[] = [
      { name: "day", type: "INT32", converted_type: "DATE", logical_type: { type: "DATE" } },
      { name: "dec", type: "INT32", converted_type: "DECIMAL", scale: DECIMAL_SCALE, precision: DECIMAL_PRECISION },
      { name: "plain", type: "INT64" },
      { name: "root", num_children: 1 },
      { name: "s", type: "BYTE_ARRAY", logical_type: { type: "STRING" } },
      { name: "ts", type: "INT64", logical_type: { type: "TIMESTAMP", isAdjustedToUTC: true, unit: "NANOS" } },
      { name: "t", type: "INT64", logical_type: { type: "TIME", isAdjustedToUTC: false, unit: "MICROS" } },
      { name: "id", type: "FIXED_LEN_BYTE_ARRAY", logical_type: { type: "UUID" } },
      { name: "b", type: "BYTE_ARRAY", logical_type: { type: "BSON" } },
      { name: "n", type: "INT32", logical_type: { type: "NULL" } },
    ];
    elements.forEach((element) => assert.equal(withConvertedType(element), element, element.name));
  });
  it("does not change the element it is given", () => {
    const day: SchemaElement = { name: "day", type: "INT32", logical_type: { type: "DATE" } };
    withConvertedType(day);
    assert.deepEqual(day, { name: "day", type: "INT32", logical_type: { type: "DATE" } });
  });
});
