// Conditional formats moved with inserted and deleted rows and columns, as Excel moves them. The generated
// checks print their seed; rerun one with FORMAT_SHIFT_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { shiftedConditionalFormats } from "../../src/core/conditionalFormatShift.ts";
import { withAxisChange } from "../../src/core/axisEdit.ts";
import { readArea } from "../../src/core/conditionalFormat.ts";
import { withReferencesOffset, withReferencesShifted, type SheetAxisChange } from "../../src/engine/referenceShift.ts";
import { indexToColumn } from "../../src/engine/parser.ts";
import { isRecord } from "../../src/engine/guards.ts";
import { pick, seededRandom, type Random } from "../engine/seededRandom.ts";

const HOME = { sheet: "Data", sheetNames: ["Data", "Sums"] };
const OTHER = { sheet: "Sums", sheetNames: ["Data", "Sums"] };
const change = (axis: SheetAxisChange["axis"], kind: SheetAxisChange["kind"], at: number, count: number): SheetAxisChange => ({
  sheet: "Data",
  axis,
  kind,
  at,
  count,
});
const rule = (fields: Record<string, unknown>): Record<string, unknown> => ({ type: "formula", style: { fill: "#FFC7CE" }, ...fields });
const shifted = (rules: unknown, at: SheetAxisChange, home = HOME): unknown => shiftedConditionalFormats(rules, home, at);

describe("shiftedConditionalFormats — rows", () => {
  it("moves a range and its formula down when rows are inserted above it", () => {
    const out = shifted([rule({ range: "B2:D20", formula: "=$C2>100" })], change("row", "insert", 1, 1));
    assert.deepEqual(out, [rule({ range: "B3:D21", formula: "=$C3>100" })]);
  });
  it("grows a range when rows are inserted inside it, keeping a formula written for its top-left", () => {
    const out = shifted([rule({ range: "B2:D20", formula: "=$C2>$C$1" })], change("row", "insert", 5, 2));
    assert.deepEqual(out, [rule({ range: "B2:D22", formula: "=$C2>$C$1" })]);
  });
  it("leaves a range above the inserted rows alone", () => {
    const rules = [rule({ range: "B2:D4", formula: "=$C2>$C$1" })];
    assert.deepEqual(shifted(rules, change("row", "insert", 5, 2)), rules);
  });
  it("shrinks a range when rows inside it are deleted", () => {
    const out = shifted([rule({ range: "A2:D20", formula: "=$C2>100" })], change("row", "delete", 5, 3));
    assert.deepEqual(out, [rule({ range: "A2:D17", formula: "=$C2>100" })]);
  });
  it("rewrites the formula for the first surviving row when the top-left row is deleted", () => {
    const out = shifted([rule({ range: "A2:D20", formula: "=$C2>$C3" })], change("row", "delete", 2, 2));
    assert.deepEqual(out, [rule({ range: "A2:D18", formula: "=$C2>$C3" })]);
  });
  it("turns a reference to a deleted row outside the range into #REF!", () => {
    const out = shifted([rule({ range: "A5:A9", formula: "=A5>$B$2" })], change("row", "delete", 2, 1));
    assert.deepEqual(out, [rule({ range: "A4:A8", formula: "=A4>#REF!" })]);
  });
  it("drops a rule whose every row is deleted, keeping the rules around it in order", () => {
    const rules = [rule({ range: "A1:A2", formula: "=A1" }), rule({ range: "A5:B6", formula: "=A5" }), rule({ range: "A9", formula: "=A9" })];
    assert.deepEqual(shifted(rules, change("row", "delete", 4, 3)), [rule({ range: "A1:A2", formula: "=A1" }), rule({ range: "A6", formula: "=A6" })]);
  });
  it("drops a rule whose range, written with spaces around it, is wholly deleted", () => {
    assert.deepEqual(shifted([rule({ range: " A2:A3 ", formula: "=A2" })], change("row", "delete", 2, 2)), []);
  });
  it("re-anchors a whole-row range's formula when its first row is deleted", () => {
    const out = shifted([rule({ range: "3:4", formula: "=A3" })], change("row", "delete", 3, 1));
    assert.deepEqual(out, [rule({ range: "3:3", formula: "=A3" })]);
  });
  it("re-anchors a reversed range from its first row, and one with a sheet-less spaced colon", () => {
    assert.deepEqual(shifted([rule({ range: "D20:A2", formula: "=$C2>$C3" })], change("row", "delete", 2, 2)), [
      rule({ range: "D18:A2", formula: "=$C2>$C3" }),
    ]);
    assert.deepEqual(shifted([rule({ range: "A2 : D20", formula: "=$C2>$C3" })], change("row", "delete", 2, 2)), [
      rule({ range: "A2 : D18", formula: "=$C2>$C3" }),
    ]);
    assert.deepEqual(shifted([rule({ range: " A2:D20", formula: "=$C2>$C3" })], change("row", "delete", 2, 2)), [
      rule({ range: " A2:D18", formula: "=$C2>$C3" }),
    ]);
  });
  it("leaves a whole-column range alone and re-anchors its formula when row 1 is deleted", () => {
    const out = shifted([rule({ range: "B:B", formula: "=B1>B2" })], change("row", "delete", 1, 1));
    assert.deepEqual(out, [rule({ range: "B:B", formula: "=B1>B2" })]);
  });
});

describe("shiftedConditionalFormats — columns", () => {
  it("moves a range right when columns are inserted before it", () => {
    const out = shifted([rule({ range: "B2:C9", formula: "=B2>$A$1" })], change("column", "insert", 1, 2));
    assert.deepEqual(out, [rule({ range: "D2:E9", formula: "=D2>$C$1" })]);
  });
  it("rewrites the formula for the first surviving column when the left column is deleted", () => {
    const out = shifted([rule({ range: "B2:D9", formula: "=B2>C2" })], change("column", "delete", 2, 1));
    assert.deepEqual(out, [rule({ range: "B2:C9", formula: "=B2>C2" })]);
  });
  it("moves a whole-column range and drops one whose columns are all deleted", () => {
    const rules = [rule({ range: "C:D", formula: "=C1>0" }), rule({ range: "B:B", formula: "=B1>0" })];
    assert.deepEqual(shifted(rules, change("column", "delete", 2, 1)), [rule({ range: "B:C", formula: "=B1>0" })]);
  });
  it("leaves a whole-row range alone on a row-free axis and moves it with rows", () => {
    const rules = [rule({ range: "3:4", formula: "=A3>0" })];
    assert.deepEqual(shifted(rules, change("column", "insert", 1, 1)), [rule({ range: "3:4", formula: "=B3>0" })]);
    assert.deepEqual(shifted(rules, change("row", "insert", 1, 1)), [rule({ range: "4:5", formula: "=A4>0" })]);
  });
});

describe("shiftedConditionalFormats — values and kinds", () => {
  it("moves a threshold written as a formula and leaves a number or a text alone", () => {
    const rules = [{ range: "B2:B9", type: "cellValue", operator: "between", value: "=$E$1", value2: 10, style: { bold: true } }];
    const texts = [{ range: "B2:B9", type: "cellValue", operator: "=", value: "A1", value2: "=B2", style: { bold: true } }];
    assert.deepEqual(shifted(rules, change("row", "insert", 1, 1)), [{ ...rules[0], range: "B3:B10", value: "=$E$2" }]);
    assert.deepEqual(shifted(texts, change("row", "insert", 1, 1)), [{ ...texts[0], range: "B3:B10", value2: "=B3" }]);
  });
  it("keeps a formula written without = without one", () => {
    const out = shifted([rule({ range: "A2:A5", formula: "A2>1" })], change("row", "insert", 1, 1));
    assert.deepEqual(out, [rule({ range: "A3:A6", formula: "A3>1" })]);
  });
  it("moves a colour scale's range, which has no formula", () => {
    const rules = [{ range: "C2:C9", type: "colorScale", colors: ["#f8696b", "#63be7b"] }];
    assert.deepEqual(shifted(rules, change("row", "delete", 3, 2)), [{ ...rules[0], range: "C2:C7" }]);
  });
  it("re-anchors a 3-D reference's cell and keeps its sheet span as written", () => {
    const out = shifted([rule({ range: "A2:A5", formula: "=Jan:Mar!A2>A2" })], change("row", "delete", 2, 1));
    assert.deepEqual(out, [rule({ range: "A2:A4", formula: "=Jan:Mar!A3>A2" })]);
  });
  it("re-anchors cells but leaves a table's column names in square brackets alone", () => {
    const out = shifted([rule({ range: "A2:A5", formula: "=Table1[A1]>A2" })], change("row", "delete", 2, 1));
    assert.deepEqual(out, [rule({ range: "A2:A4", formula: "=Table1[A1]>A2" })]);
  });
  it("leaves text in quotes inside a formula alone", () => {
    const out = shifted([rule({ range: "A2:A5", formula: '=A2="B2"' })], change("row", "insert", 1, 1));
    assert.deepEqual(out, [rule({ range: "A3:A6", formula: '=A3="B2"' })]);
  });
});

describe("shiftedConditionalFormats — other sheets", () => {
  it("moves another sheet's rule formula reading the changed sheet, not its range", () => {
    const out = shifted([rule({ range: "A2:A5", formula: "=A2>Data!$B$3" })], change("row", "insert", 1, 1), OTHER);
    assert.deepEqual(out, [rule({ range: "A2:A5", formula: "=A2>Data!$B$4" })]);
  });
  it("keeps another sheet's rule even when every one of the same rows is deleted on the changed sheet", () => {
    const rules = [rule({ range: "A2:A3", formula: "=A2>0" })];
    assert.deepEqual(shifted(rules, change("row", "delete", 1, 5), OTHER), rules);
  });
});

describe("shiftedConditionalFormats — what it cannot read", () => {
  it("keeps anything that is not a list, and any entry that is not an object", () => {
    const at = change("row", "insert", 1, 1);
    [undefined, null, "rules", { range: "A1" }].forEach((raw) => assert.deepEqual(shifted(raw, at), raw));
    assert.deepEqual(shifted([null, 3, "x"], at), [null, 3, "x"]);
  });
  it("keeps a rule with no range or a range that is no reference", () => {
    const rules = [rule({ formula: "=A1" }), rule({ range: 7, formula: "=A1" }), rule({ range: "#REF!", formula: "=A1" })];
    assert.deepEqual(shifted(rules, change("row", "insert", 1, 1)), [
      rule({ formula: "=A2" }),
      rule({ range: 7, formula: "=A2" }),
      rule({ range: "#REF!", formula: "=A2" }),
    ]);
  });
  it("keeps a formula that is not text", () => {
    const rules = [rule({ range: "A1:A3", formula: 5 })];
    assert.deepEqual(shifted(rules, change("row", "insert", 1, 1)), [rule({ range: "A2:A4", formula: 5 })]);
  });
});

describe("withAxisChange and conditional formats", () => {
  const sheets = [
    { name: "Data", data: [[1], [2], [3]], conditionalFormats: [rule({ range: "A1:A3", formula: "=A1>1" })] },
    { name: "Sums", data: [["=SUM(Data!A1:A3)"]], conditionalFormats: [rule({ range: "A1", formula: "=A1>Data!$A$3" })] },
    { name: "Bare", data: [[1]] },
  ];
  it("moves every sheet's rules with the change and adds none where there were none", () => {
    const out = withAxisChange(sheets, change("row", "insert", 1, 1));
    assert.ok(Array.isArray(out));
    assert.deepEqual(out[0]?.conditionalFormats, [rule({ range: "A2:A4", formula: "=A2>1" })]);
    assert.deepEqual(out[1]?.conditionalFormats, [rule({ range: "A1", formula: "=A1>Data!$A$4" })]);
    assert.equal(out[2] !== undefined && "conditionalFormats" in out[2], false);
  });
});

// ---- generated: an independent model of where a rule's cells go ----

const SMALL = 8;
const ROUNDS = 300;
const baseSeed = Number(process.env["FORMAT_SHIFT_SEED"] ?? Date.now() % 1_000_000);

interface Box {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

const between = (random: Random, low: number, high: number): number => low + Math.floor(random() * (high - low + 1));
const pinned = (random: Random): string => pick(random, ["", "$"]);
const cellText = (random: Random): string => `${pinned(random)}${indexToColumn(between(random, 0, SMALL))}${pinned(random)}${between(random, 1, SMALL + 1)}`;

function randomBox(random: Random): Box {
  const [top, bottom] = [between(random, 1, SMALL), between(random, 1, SMALL)].toSorted((a, b) => a - b);
  const [left, right] = [between(random, 1, SMALL), between(random, 1, SMALL)].toSorted((a, b) => a - b);
  return { top: top ?? 1, left: left ?? 1, bottom: bottom ?? 1, right: right ?? 1 };
}

const boxText = (box: Box): string => `${indexToColumn(box.left - 1)}${box.top}:${indexToColumn(box.right - 1)}${box.bottom}`;
const randomChange = (random: Random): SheetAxisChange =>
  change(pick(random, ["row", "column"]), pick(random, ["insert", "delete"]), between(random, 1, SMALL), between(random, 1, 3));

/** Where one index goes, one index at a time: null when deleted. */
function modelIndex(index: number, at: SheetAxisChange): number | null {
  if (index < at.at) return index;
  if (at.kind === "insert") return index + at.count;
  return index < at.at + at.count ? null : index - at.count;
}

const indexes = (low: number, high: number): number[] => Array.from({ length: high - low + 1 }, (_, step) => low + step);

/** The surviving cells of a box, old and new place, along the changed axis. */
function survivors(box: Box, at: SheetAxisChange): { old: number; moved: number }[] {
  const [low, high] = at.axis === "row" ? [box.top, box.bottom] : [box.left, box.right];
  return indexes(low, high).flatMap((old) => {
    const moved = modelIndex(old, at);
    return moved === null ? [] : [{ old, moved }];
  });
}

const textOfRule = (rules: unknown, key: string): unknown => (Array.isArray(rules) && isRecord(rules[0]) ? rules[0][key] : undefined);

describe("shiftedConditionalFormats — generated against a model", () => {
  it(`puts each range on its surviving cells and its formula on the first of them (seed ${baseSeed})`, () => {
    const random = seededRandom(baseSeed);
    indexes(1, ROUNDS).forEach(() => {
      const box = randomBox(random);
      const formula = `=${cellText(random)}+${cellText(random)}`;
      const at = randomChange(random);
      const out = shifted([rule({ range: boxText(box), formula })], at);
      const kept = survivors(box, at);
      const context = JSON.stringify({ box, formula, at });
      if (kept.length === 0) return assert.deepEqual(out, [], context);
      const area = readArea(textOfRule(out, "range"), SMALL);
      const [newLow, newHigh] = at.axis === "row" ? [area?.top, area?.bottom] : [area?.left, area?.right];
      assert.deepEqual([newLow, newHigh], [Math.min(...kept.map((k) => k.moved)) - 1, Math.max(...kept.map((k) => k.moved)) - 1], context);
      const first = kept[0]?.old ?? 0;
      const distance = first - (at.axis === "row" ? box.top : box.left);
      const offset = at.axis === "row" ? { rows: distance, cols: 0 } : { rows: 0, cols: distance };
      assert.equal(textOfRule(out, "formula"), withReferencesShifted(withReferencesOffset(formula, offset), HOME, at), context);
    });
  });
  it(`gives back every rule when rows or columns are inserted and then deleted (seed ${baseSeed + 1})`, () => {
    const random = seededRandom(baseSeed + 1);
    indexes(1, ROUNDS).forEach(() => {
      const rules = [rule({ range: boxText(randomBox(random)), formula: `=${cellText(random)}>${cellText(random)}` })];
      const drawn = randomChange(random);
      const inserted = change(drawn.axis, "insert", drawn.at, drawn.count);
      const back = shifted(shifted(rules, inserted), { ...inserted, kind: "delete" });
      assert.deepEqual(back, rules, JSON.stringify({ rules, inserted }));
    });
  });
});
