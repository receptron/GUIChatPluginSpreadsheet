import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { argumentHint, exampleArguments, type ArgumentHint } from "../../src/vue/argumentHint.js";
import { documentedFunctionNames, functionHelpFor } from "../../src/vue/functionCatalog.js";

const address = { name: "ADDRESS", description: "Builds a reference", examples: ["ADDRESS(2, 3)", 'ADDRESS(2, 3, 1, FALSE, "Sheet 2")'] };
const written = (hint: ArgumentHint): string => `${hint.before}${hint.active}${hint.after}`;

describe("exampleArguments: an example's arguments to its call of the function", () => {
  it("splits the call's own arguments, keeping quoted text, arrays and nested calls whole", () => {
    assert.deepEqual(exampleArguments('ADDRESS(2, 3, 1, FALSE, "a, b")', "ADDRESS"), ["2", "3", "1", "FALSE", '"a, b"']);
    assert.deepEqual(exampleArguments("SUM(OFFSET(A1, 1, 0, 3, 1))", "OFFSET"), ["A1", "1", "0", "3", "1"]);
    assert.deepEqual(exampleArguments("FILTER(A2:D9, DUPLICATED(A2:D9, {1,2}, MAX(1, 2)))", "DUPLICATED"), ["A2:D9", "{1,2}", "MAX(1, 2)"]);
    assert.deepEqual(exampleArguments("PI()*2", "PI"), []);
  });

  it("answers null when the example never calls the function, and reads an unclosed call to the end", () => {
    assert.equal(exampleArguments("SUM(A1#)", "ANCHORARRAY"), null);
    assert.equal(exampleArguments("", "SUM"), null);
    assert.equal(exampleArguments("SUM (A1)", "SUM"), null);
    assert.deepEqual(exampleArguments("SUM(A1, B1", "SUM"), ["A1", "B1"]);
  });
});

describe("argumentHint: the example with the caret's argument marked", () => {
  it("marks the argument, from an example that reaches it", () => {
    assert.deepEqual(argumentHint(address, 0), { before: "ADDRESS(", active: "2", after: ", 3)", description: "Builds a reference" });
    assert.deepEqual(argumentHint(address, 1), { before: "ADDRESS(2, ", active: "3", after: ")", description: "Builds a reference" });
    assert.deepEqual(argumentHint(address, 4), { before: "ADDRESS(2, 3, 1, FALSE, ", active: '"Sheet 2"', after: ")", description: "Builds a reference" });
  });

  it("marks nothing past every example's last argument", () => {
    assert.deepEqual(argumentHint(address, 5), { before: 'ADDRESS(2, 3, 1, FALSE, "Sheet 2"', active: "", after: ")", description: "Builds a reference" });
  });

  it("writes the bare call when no example calls the function, or there are none", () => {
    assert.deepEqual(argumentHint({ name: "ANCHORARRAY", examples: ["SUM(A1#)"] }, 0), { before: "ANCHORARRAY(", active: "", after: "…)", description: "" });
    assert.deepEqual(argumentHint({ name: "X" }, 2), { before: "X(", active: "", after: "…)", description: "" });
    assert.deepEqual(argumentHint({ name: "PI", examples: ["PI()*2"] }, 0), { before: "PI(", active: "", after: ")", description: "" });
  });

  it("writes a call of the function for every documented one, any argument", () => {
    const ARGUMENTS_TRIED = 8;
    documentedFunctionNames().forEach((name) => {
      const help = functionHelpFor(name);
      assert.ok(help !== null, name);
      Array.from({ length: ARGUMENTS_TRIED }, (_, index) => {
        const hint = argumentHint(help, index);
        assert.ok(written(hint).startsWith(`${name}(`) && written(hint).endsWith(")"), `${name} ${index}: ${written(hint)}`);
      });
    });
  });

  it("knows nothing of a name the registry lacks or keeps internal, and nothing internal is suggested", () => {
    assert.equal(functionHelpFor("NOSUCHFUNCTION"), null);
    assert.equal(functionHelpFor("ARRAY.BLANK"), null);
    assert.ok(!documentedFunctionNames().includes("ARRAY.BLANK"));
    assert.equal(functionHelpFor(""), null);
  });
});
