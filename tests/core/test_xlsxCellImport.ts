import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { importedCell, readsAsOtherThanText, storedValue, textValue } from "../../src/core/xlsxCellImport.js";
import { calculateSheet } from "../../src/engine/index.js";
import { pick, seededRandom } from "../engine/seededRandom.js";

const NO_NAMES: ReadonlySet<string> = new Set();

/** The value an imported cell holds: its formula, for a formula cell. */
const formula = (cell: Parameters<typeof importedCell>[0]): unknown => importedCell(cell, NO_NAMES).cell?.v;
/** `f` stored without the dynamic-array flag, as imported. */
const legacy = (f: string): string => String(formula({ t: "n", f }));

describe("storedValue: a cell's value with its type", () => {
  it("keeps numbers, logicals and text, and writes errors as their literal", () => {
    assert.equal(storedValue({ t: "n", v: 1.5 }), 1.5);
    assert.equal(storedValue({ t: "b", v: false }), false);
    assert.equal(storedValue({ t: "s", v: "Revenue" }), "Revenue");
    assert.equal(storedValue({ t: "e", v: 7, w: "#DIV/0!" }), "=#DIV/0!");
    assert.equal(storedValue({ t: "e", v: 42 }), "=#N/A");
    assert.equal(storedValue({ t: "e", v: 0x2b, w: "#GETTING_DATA" }), "=#ERROR!");
    assert.equal(storedValue({ t: "e", w: "#SPILL!" }), "=#SPILL!");
  });

  it("answers null for a blank, a stub, or a value that does not fit its type", () => {
    [{ t: "z" }, { t: "n", v: Number.NaN }, { t: "n", v: "1" }, { t: "s", v: 3 }, { t: "b", v: 1 }, { t: "d", v: new Date(0) }, { t: "n" }].forEach((cell) =>
      assert.equal(storedValue(cell), null, JSON.stringify(cell)),
    );
  });
});

describe("textValue: text that stays the same text", () => {
  it("keeps plain text as it is and writes text the engine would read otherwise as a formula answering it", () => {
    assert.equal(textValue("Tokyo, Japan"), "Tokyo, Japan");
    assert.equal(textValue("TRUE"), "TRUE");
    assert.equal(textValue("007"), '="007"');
    assert.equal(textValue("1,200"), '="1,200"');
    assert.equal(textValue("25%"), '="25%"');
    assert.equal(textValue("2025-01-15"), '="2025-01-15"');
    assert.equal(textValue("15/01/2025"), '="15/01/2025"');
    assert.equal(textValue('=SUM("a")'), '="=SUM(""a"")"');
    assert.equal(textValue(""), '=""');
    assert.equal(textValue("   "), '="   "');
  });

  it("reads each generated text back unchanged", () => {
    const SEED = 1081;
    const CASES = 400;
    const random = seededRandom(SEED);
    const pieces = ["0", "7", "12", "/", "-", ".", ",", "%", "$", "=", " ", '"', "a", "Jan", "TRUE", "e3", ":", "#N/A", "(", "'"];
    const texts = Array.from({ length: CASES }, () => Array.from({ length: 1 + Math.floor(random() * 5) }, () => pick(random, pieces)).join(""));
    const sheet = { name: "S", data: [texts.map((text) => ({ v: textValue(text) }))] };
    const calculated = calculateSheet(sheet, [sheet], { skipFormatting: true }).data[0] ?? [];
    texts.forEach((text, col) => assert.equal(calculated[col], text, `seed ${SEED}: ${JSON.stringify(text)} as ${textValue(text)}`));
  });

  it("says which texts would read otherwise", () => {
    assert.equal(readsAsOtherThanText("Q1"), false);
    assert.equal(readsAsOtherThanText("1e3"), true);
    assert.equal(readsAsOtherThanText("=A1"), true);
  });
});

describe("importedCell: a cell with its format and formula", () => {
  it("keeps the number format, but not General", () => {
    assert.deepEqual(importedCell({ t: "n", v: 45000, z: "yyyy-mm-dd" }, NO_NAMES), { cell: { v: 45000, f: "yyyy-mm-dd" } });
    assert.deepEqual(importedCell({ t: "n", v: 3, z: "General" }, NO_NAMES), { cell: { v: 3 } });
    assert.deepEqual(importedCell({ t: "n", v: 3, z: 14 }, NO_NAMES), { cell: { v: 3 } });
    assert.deepEqual(importedCell({ t: "z" }, NO_NAMES), { cell: null });
  });

  it("keeps a formula in this engine's spelling, with the cell's format", () => {
    assert.deepEqual(importedCell({ t: "n", v: 0.25, f: "_xlfn.XLOOKUP(A1,B:B,C:C)", z: "0%" }, NO_NAMES), { cell: { v: "=XLOOKUP(A1,B:B,C:C)", f: "0%" } });
    assert.deepEqual(importedCell({ t: "s", v: "x", f: "" }, NO_NAMES), { cell: { v: "x" } });
  });

  it("writes a legacy formula with the @ Excel 365 shows for it; a dynamic-array or Ctrl+Shift+Enter one as it is", () => {
    assert.equal(formula({ t: "n", v: 8, f: "FLOOR($A3,$AD$47:$AH$47)" }), "=FLOOR($A3,@$AD$47:$AH$47)");
    assert.equal(formula({ t: "s", v: "January", f: "L:L" }), "=@L:L");
    assert.equal(formula({ t: "n", v: 3, f: "ROW(L3:Q8)" }), "=@ROW(L3:Q8)");
    assert.equal(formula({ t: "n", v: 2, f: "_xlfn.SINGLE(A1:A3)*2" }), "=@A1:A3*2");
    assert.equal(formula({ t: "n", v: 3, f: "ROW(L3:Q8)", F: "F4", D: true }), "=ROW(L3:Q8)");
    assert.equal(formula({ t: "n", v: 3, f: "ROW(L3:Q8)", F: "F4:F9" }), "=ROW(L3:Q8)");
    assert.equal(formula({ t: "n", v: 3, f: "ROW(L3:Q8)", F: "F4" }), "=ROW(L3:Q8)");
  });

  it("answers a legacy formula as Excel does, by implicit intersection on the formula's row or column", () => {
    const data = [
      [{ v: 1 }, { v: legacy("$C$1:$C$3*10") }, { v: 5 }, { v: legacy("ROW(C2:C3)") }],
      [{ v: 2 }, { v: legacy("SUM(A1:A3*2)") }, { v: 6 }, { v: legacy("FLOOR(17,A1:A3)") }],
      [{ v: 3 }, { v: legacy("SUMPRODUCT(A1:A3*C1:C3)") }, { v: 7 }, { v: legacy("A:A") }],
    ];
    const values = calculateSheet({ name: "S", data }, undefined, { skipFormatting: true }).data;
    assert.deepEqual(
      values.map((row) => [row[1], row[3]]),
      [
        [50, 2],
        [4, 16],
        [38, 3],
      ],
    );
  });

  it("keeps a formula it cannot hold as the value Excel saved, and says why", () => {
    assert.deepEqual(importedCell({ t: "n", v: 12, f: "[1]Sheet1!A1", z: "0.0" }, NO_NAMES), { cell: { v: 12, f: "0.0" }, blocker: "external", names: [] });
    assert.deepEqual(importedCell({ t: "s", f: "Rate*2" }, new Set(["RATE"])), { cell: null, blocker: "name", names: ["Rate"] });
  });
});
