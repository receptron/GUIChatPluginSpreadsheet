// The rule a sheet's csv and json share for their source: exactly one of file and text, given as a string.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isOneStringSource } from "../../src/core/sourceFields.js";

const STRINGS: unknown[] = ["", "a,b", "artifacts/d/x.csv"];
const NOT_STRINGS: unknown[] = [0, 5, Number.NaN, null, true, false, {}, [], ["a"]];

/** `fields` with `file` and `text` set, a key left out when its value is undefined. */
function source(file: unknown, text: unknown): Record<string, unknown> {
  return Object.fromEntries(Object.entries({ file, text }).filter(([, value]) => value !== undefined));
}

describe("isOneStringSource", () => {
  it("takes one string, file or text, the other left out or undefined", () => {
    STRINGS.forEach((value) => {
      assert.equal(isOneStringSource(source(value, undefined)), true);
      assert.equal(isOneStringSource(source(undefined, value)), true);
      assert.equal(isOneStringSource({ file: value, text: undefined }), true);
      assert.equal(isOneStringSource({ file: undefined, text: value }), true);
    });
  });
  it("refuses a wrongly typed field even beside a valid one, in either place", () => {
    STRINGS.forEach((valid) =>
      NOT_STRINGS.forEach((wrong) => {
        assert.equal(isOneStringSource(source(wrong, valid)), false, `file ${String(wrong)}`);
        assert.equal(isOneStringSource(source(valid, wrong)), false, `text ${String(wrong)}`);
      }),
    );
  });
  it("refuses neither, both, or a lone field that is not a string", () => {
    assert.equal(isOneStringSource({}), false);
    assert.equal(isOneStringSource({ file: undefined, text: undefined }), false);
    assert.equal(isOneStringSource(source("a", "b")), false);
    NOT_STRINGS.forEach((wrong) => {
      assert.equal(isOneStringSource(source(wrong, undefined)), false);
      assert.equal(isOneStringSource(source(undefined, wrong)), false);
    });
  });
  it("over every pairing, takes a call exactly when one field is given and it is a string", () => {
    const values: unknown[] = [undefined, ...STRINGS, ...NOT_STRINGS];
    values.forEach((file) =>
      values.forEach((text) => {
        const given = [file, text].filter((value) => value !== undefined);
        assert.equal(isOneStringSource(source(file, text)), given.length === 1 && typeof given[0] === "string");
      }),
    );
  });
});
