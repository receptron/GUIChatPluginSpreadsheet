// The rules the data profile finds a column's dirt by: stray spaces, one value written several ways,
// and outliers by the IQR rule.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { straySpaces } from "../../src/core/textSpaces.ts";
import { foldedSpelling, spellingVariants } from "../../src/core/spellingVariants.ts";
import { outlierIndices, profiledOutlierIndices } from "../../src/core/columnOutliers.ts";

describe("straySpaces", () => {
  it("finds leading, trailing, doubled and non-breaking spaces", () => {
    assert.deepEqual(straySpaces(" NY"), ["leading"]);
    assert.deepEqual(straySpaces("ny "), ["trailing"]);
    assert.deepEqual(straySpaces("New  York"), ["doubled"]);
    assert.deepEqual(straySpaces("New York"), ["non-breaking"]);
    assert.deepEqual(straySpaces("\tx  y "), ["leading", "trailing", "doubled", "non-breaking"]);
  });

  it("finds none in clean text, empty text, or text written over lines", () => {
    assert.deepEqual(straySpaces("New York"), []);
    assert.deepEqual(straySpaces(""), []);
    assert.deepEqual(straySpaces("line one\nline two"), []);
    assert.deepEqual(straySpaces("a\r\n\r\nb"), []);
  });

  it("counts Python's spaces JavaScript's \\s leaves out, and not the byte-order mark it adds", () => {
    assert.deepEqual(straySpaces("\u001CA"), ["leading"]);
    assert.deepEqual(straySpaces("A\u0085"), ["trailing"]);
    assert.deepEqual(straySpaces("\uFEFFA"), []);
  });

  it("does not count a long leading run as doubled too", () => {
    assert.deepEqual(straySpaces("   x"), ["leading"]);
  });
});

describe("spellingVariants", () => {
  it("groups spellings differing only in case or surrounding spaces, in order of appearance", () => {
    assert.deepEqual(spellingVariants(["NY", "ny ", " New York", "LA", "LA", "Boston"]), [["NY", "ny "]]);
    assert.deepEqual(spellingVariants(["Straße", "STRASSE"]), [["Straße", "STRASSE"]]);
  });

  it("finds none in distinct values, repeats of one spelling, internal spacing, or nothing", () => {
    assert.deepEqual(spellingVariants(["LA", "LA", "NY"]), []);
    assert.deepEqual(spellingVariants(["New York", "New  York"]), []);
    assert.deepEqual(spellingVariants([]), []);
  });

  it("folds as pandas' strip and casefold", () => {
    assert.equal(foldedSpelling("  Ab\t"), "ab");
    assert.equal(foldedSpelling("ß"), "ss");
    assert.equal(foldedSpelling("\u1E9E"), "ss");
    assert.equal(foldedSpelling("\u0131"), "\u0131");
    assert.deepEqual(spellingVariants(["\u1E9E", "SS"]), [["\u1E9E", "SS"]]);
    assert.deepEqual(spellingVariants(["\u0131", "I"]), []);
    assert.deepEqual(spellingVariants(["\u001CA", "a"]), [["\u001CA", "a"]]);
    assert.deepEqual(spellingVariants(["\uFEFFa", "a"]), []);
  });
});

describe("outlierIndices", () => {
  it("names the values beyond 1.5 interquartile ranges, as OUTLIERS", () => {
    assert.deepEqual(outlierIndices([10, 12, 11, 13, 9000, 14]), [4]);
    assert.deepEqual(outlierIndices([-9000, 10, 12, 11, 13, 14]), [0]);
  });

  it("names none for no values, one value, an even spread, or a spread past the largest number", () => {
    assert.deepEqual(outlierIndices([]), []);
    assert.deepEqual(outlierIndices([5]), []);
    assert.deepEqual(outlierIndices([1, 2, 3, 4, 5, 6]), []);
    assert.deepEqual(outlierIndices([-Number.MAX_VALUE, Number.MAX_VALUE, 0, 1]), []);
  });
});

describe("profiledOutlierIndices", () => {
  it("names OUTLIERS' outliers when the middle half spans more than one value", () => {
    assert.deepEqual(profiledOutlierIndices([10, 12, 11, 13, 9000, 14]), [4]);
  });

  it("names none when the quartiles meet, where OUTLIERS flags every value off the common one", () => {
    assert.deepEqual(outlierIndices([1, 1, 1, 1, 2]), [4]);
    assert.deepEqual(profiledOutlierIndices([1, 1, 1, 1, 2]), []);
    assert.deepEqual(profiledOutlierIndices([]), []);
  });
});
