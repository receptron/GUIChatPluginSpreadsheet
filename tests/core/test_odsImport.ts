import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { odsNote } from "../../src/core/odsImport.js";

describe("odsNote: what the reply adds for an .ods file", () => {
  it("counts formulas kept as saved values, in the singular and plural, and always speaks of number formats", () => {
    assert.match(odsNote(0), /^ From an \.ods file, number formats are kept/);
    assert.match(odsNote(1), /^ 1 formula could not be read as Excel formulas/);
    assert.match(odsNote(3), /^ 3 formulas could not be read as Excel formulas .* hold the values saved in the file/);
  });
});
