import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MAX_SUGGESTIONS, suggestFunctions, typedNameAt, withSuggestionAccepted } from "../../src/vue/functionSuggestions.js";
import { documentedFunctionNames } from "../../src/vue/functionCatalog.js";

const atEnd = (formula: string) => typedNameAt(formula, formula.length);

describe("typedNameAt: the name being typed at the caret", () => {
  it("finds a name after the =, an operator, a parenthesis, a separator or a space", () => {
    assert.deepEqual(atEnd("=su"), { start: 1, end: 3, prefix: "su" });
    assert.deepEqual(atEnd("=A1+SU"), { start: 4, end: 6, prefix: "SU" });
    assert.deepEqual(atEnd("=IF(A1, VL"), { start: 8, end: 10, prefix: "VL" });
    assert.deepEqual(atEnd("=SUM(A1;co"), { start: 8, end: 10, prefix: "co" });
    assert.deepEqual(atEnd("=STDEV."), { start: 1, end: 7, prefix: "STDEV." });
  });

  it("reaches over the rest of the name past the caret", () => {
    assert.deepEqual(typedNameAt("=SUM(A1)", 3), { start: 1, end: 4, prefix: "SU" });
    assert.deepEqual(typedNameAt("=A1+COU+1", 6), { start: 4, end: 7, prefix: "CO" });
  });

  it("finds none inside quoted text, after a sheet's ! or a range's :, glued to a number, or for a non-name word", () => {
    assert.equal(atEnd("=SUM(A1:AB"), null);
    assert.equal(atEnd('="su'), null);
    assert.equal(atEnd('=CONCAT("a", "su'), null);
    assert.equal(atEnd("=Sheet1!A"), null);
    assert.equal(atEnd("='My sheet'!A"), null);
    assert.equal(atEnd("=1E"), null);
    assert.equal(atEnd("=$A"), null);
    assert.equal(atEnd("=SUM("), null);
    assert.equal(atEnd("=SUM(A1)"), null);
  });

  it("finds none in text that is not a formula, or for a caret outside it", () => {
    assert.equal(atEnd("su"), null);
    assert.equal(atEnd(""), null);
    assert.equal(atEnd("="), null);
    assert.equal(typedNameAt("=su", 0), null);
    assert.equal(typedNameAt("=su", 4), null);
    assert.equal(typedNameAt("=su", 1.5), null);
    assert.equal(typedNameAt("=su", Number.NaN), null);
  });
});

describe("suggestFunctions: the names a prefix starts", () => {
  const names = ["SUMIF", "SUM", "SUBTOTAL", "AVERAGE", "STDEV.S", "STDEV.P"];

  it("matches in any case, sorted", () => {
    assert.deepEqual(suggestFunctions(names, "su"), ["SUBTOTAL", "SUM", "SUMIF"]);
    assert.deepEqual(suggestFunctions(names, "SUM"), ["SUM", "SUMIF"]);
    assert.deepEqual(suggestFunctions(names, "stdev."), ["STDEV.P", "STDEV.S"]);
  });

  it("offers nothing for an empty prefix or one no name starts", () => {
    assert.deepEqual(suggestFunctions(names, ""), []);
    assert.deepEqual(suggestFunctions(names, "ZZ"), []);
    assert.deepEqual(suggestFunctions([], "S"), []);
  });

  it("offers at most MAX_SUGGESTIONS of the engine's documented functions, each starting the prefix", () => {
    const all = documentedFunctionNames();
    const offered = suggestFunctions(all, "c");
    assert.equal(offered.length, MAX_SUGGESTIONS);
    assert.ok(offered.every((name) => name.startsWith("C") && all.includes(name)));
    assert.ok(suggestFunctions(all, "xlook").includes("XLOOKUP"));
  });
});

describe("withSuggestionAccepted: the formula once a name is picked", () => {
  it("replaces the typed part and opens the call, the caret inside it", () => {
    const formula = "=A1+su";
    assert.deepEqual(withSuggestionAccepted(formula, { start: 4, end: 6, prefix: "su" }, "SUM"), { formula: "=A1+SUM(", caret: 8 });
  });

  it("replaces the whole name under the caret and adds no second parenthesis", () => {
    assert.deepEqual(withSuggestionAccepted("=su(A1)", { start: 1, end: 3, prefix: "s" }, "SUMIF"), { formula: "=SUMIF(A1)", caret: 7 });
    assert.deepEqual(withSuggestionAccepted("=A1+COU+1", { start: 4, end: 7, prefix: "CO" }, "COUNT"), { formula: "=A1+COUNT(+1", caret: 10 });
  });

  it("round-trips with typedNameAt over every documented name and a few surroundings", () => {
    const SURROUNDINGS: readonly [string, string][] = [
      ["=", ""],
      ["=A1+", ""],
      ["=IF(A1, ", ", 2)"],
      ["=1-", "*3"],
    ];
    documentedFunctionNames().forEach((name) => {
      SURROUNDINGS.forEach(([before, after]) => {
        const prefix = name.slice(0, 2);
        const formula = `${before}${prefix}${after}`;
        const typed = typedNameAt(formula, before.length + prefix.length);
        assert.ok(typed !== null, formula);
        const accepted = withSuggestionAccepted(formula, typed, name);
        assert.equal(accepted.formula, `${before}${name}(${after}`, formula);
        assert.equal(accepted.formula.slice(0, accepted.caret), `${before}${name}(`, formula);
      });
    });
  });
});
