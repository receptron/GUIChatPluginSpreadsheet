// The mini editor's fields for a stored cell: a bare value opens as the `{ v }` it stands for.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { editorFieldsFor, type EditorFields } from "../../src/vue/editorFields.ts";
import type { StorableCell } from "../../src/core/types.ts";

const text = (value: string): EditorFields => ({ type: "string", value, formula: "", format: "", referencedCells: [] });
const FORMULA_A1_TIMES_3: EditorFields = { type: "object", value: "", formula: "A1*3", format: "", referencedCells: [{ row: 0, col: 0 }] };
const NUMBER_5: EditorFields = { type: "object", value: "", formula: "5", format: "", referencedCells: [] };

describe("editorFieldsFor", () => {
  it("opens a bare value as the same value written as { v }", () => {
    const pairs: readonly [StorableCell, StorableCell][] = [
      ["=A1*3", { v: "=A1*3" }],
      [5, { v: 5 }],
      [-2.5, { v: -2.5 }],
      ["hello", { v: "hello" }],
      ["2024-01-10", { v: "2024-01-10" }],
      [true, { v: true }],
      ["", { v: "" }],
    ];
    pairs.forEach(([bare, written]) => assert.deepEqual(editorFieldsFor(bare), editorFieldsFor(written), JSON.stringify(bare)));
  });

  it("opens a formula with its references and a number as the object form, keeping the format", () => {
    assert.deepEqual(editorFieldsFor("=A1*3"), FORMULA_A1_TIMES_3);
    assert.deepEqual(editorFieldsFor(5), NUMBER_5);
    assert.deepEqual(editorFieldsFor({ v: 5, f: "$#,##0" }), { ...NUMBER_5, format: "$#,##0" });
    assert.deepEqual(editorFieldsFor({ v: "=A1*3", f: "0%" }), { ...FORMULA_A1_TIMES_3, format: "0%" });
  });

  it("opens other text and logical values as text, dropping the format", () => {
    assert.deepEqual(editorFieldsFor({ v: "hello", f: "0%" }), text("hello"));
    assert.deepEqual(editorFieldsFor(false), text("false"));
    assert.deepEqual(editorFieldsFor("="), { type: "object", value: "", formula: "", format: "", referencedCells: [] });
  });

  it("opens a cell holding no value as empty text", () => {
    [null, {}, { f: "0%" }, { v: null }].forEach((cell) => assert.deepEqual(editorFieldsFor(cell), text(""), JSON.stringify(cell)));
  });
});
