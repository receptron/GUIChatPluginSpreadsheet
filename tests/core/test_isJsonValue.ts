// isJsonValue: what accept takes as plain JSON, in both directions. Pure.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sameValue } from "../../src/core/dataDescription/acceptEdit.js";
import { isJsonValue, MAX_JSON_DEPTH } from "../../src/core/dataDescription/checks.js";

class Point {
  x = 1;
}

const sparse = (): unknown[] => {
  const list: unknown[] = [];
  list.length = 1;
  return list;
};

const nested = (depth: number): unknown => Array.from({ length: depth }).reduce<unknown>((inner) => ({ a: inner }), 0);
const cycle: Record<string, unknown> = {};
cycle["self"] = cycle;

const ACCEPTED: [string, unknown][] = [
  ["objects nested to the deepest allowed", nested(MAX_JSON_DEPTH)],
  ["null", null],
  ["text and booleans", ["", "a", true, false]],
  ["finite numbers", [0, 1.5, -2]],
  ["nested plain objects and arrays", { a: [{ b: [] }], c: {} }],
  ["an object without a prototype", Object.assign(Object.create(null), { a: 1 })],
];

const REFUSED: [string, unknown][] = [
  ["undefined", undefined],
  ["NaN", [Number.NaN]],
  ["-0, which JSON writes as 0", [-0]],
  ["Infinity", { a: Number.POSITIVE_INFINITY }],
  ["a function", { f: () => 1 }],
  ["a bigint", [1n]],
  ["a symbol value", [Symbol("s")]],
  ["a Date", new Date(0)],
  ["a Map", new Map()],
  ["a class instance", new Point()],
  ["an object with another prototype", Object.create({ a: 1 })],
  ["an array subclass", new (class extends Array {})()],
  ["an object with the array prototype that is not an array", Object.create(Array.prototype)],
  ["a getter", Object.defineProperty({}, "a", { get: () => 1, enumerable: true })],
  ["a non-enumerable property", Object.defineProperty({}, "a", { value: 1 })],
  ["a symbol key", { [Symbol("s")]: 1 }],
  ["a sparse array", sparse()],
  ["an array with a named property", Object.assign([1], { extra: true })],
  ["a hole made up for by a named property", Object.assign(sparse(), { extra: true })],
  ["a hidden index", Object.defineProperty([42], "0", { enumerable: false })],
  ["a hole made up for by a negative key", Object.assign(sparse(), { "-1": 42 })],
  ["a hole made up for by a fractional key", Object.assign(sparse(), { "0.5": 42 })],
  ["a hole made up for by a padded index", Object.assign(sparse(), { "00": 42 })],
  ["an object with a hidden length", Object.defineProperty({}, "length", { value: 1 })],
  ["a hole made up for by a key past the largest index", Object.assign(sparse(), { "4294967295": 42 })],
  ["an index getter", Object.defineProperty([0], "0", { get: () => 1, enumerable: true })],
  ["a refused value nested deep", { a: [{ b: undefined }] }],
  ["objects nested past the deepest allowed", nested(MAX_JSON_DEPTH + 1)],
  ["valid JSON nested far deeper than the stack allows a comparison", JSON.parse(`${'{"a":'.repeat(2900)}0${"}".repeat(2900)}`)],
  ["a cycle", cycle],
];

describe("isJsonValue", () => {
  it("accepts what JSON writes as it is", () => {
    ACCEPTED.forEach(([name, value]) => assert.equal(isJsonValue(value), true, name));
  });

  it("refuses what JSON would drop, change or read twice", () => {
    REFUSED.forEach(([name, value]) => assert.equal(isJsonValue(value), false, name));
  });

  it("compares equal to its JSON round trip on every accepted case", () => {
    ACCEPTED.forEach(([name, value]) => assert.equal(sameValue(JSON.parse(JSON.stringify(value)), value), true, name));
  });
});
