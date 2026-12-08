import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_BAR_COLOUR, readArea, readConditionalFormats } from "../../src/core/conditionalFormat.js";

const SHEET_ROWS = 20;
const read = (raw: unknown) => readConditionalFormats(raw, SHEET_ROWS);

describe("readArea", () => {
  it("reads a range, a cell, absolute parts and a whole column to the sheet's last row", () => {
    assert.deepEqual(readArea("B2:D20", SHEET_ROWS), { top: 1, left: 1, bottom: 19, right: 3 });
    assert.deepEqual(readArea("C5", SHEET_ROWS), { top: 4, left: 2, bottom: 4, right: 2 });
    assert.deepEqual(readArea("$B$2:$B$9", SHEET_ROWS), { top: 1, left: 1, bottom: 8, right: 1 });
    assert.deepEqual(readArea("b:c", SHEET_ROWS), { top: 0, left: 1, bottom: 19, right: 2 });
    assert.deepEqual(readArea("A:A", 0), { top: 0, left: 0, bottom: 0, right: 0 });
    assert.deepEqual(readArea("D9:B2", SHEET_ROWS), { top: 1, left: 1, bottom: 8, right: 3 });
  });

  it("reads no area for another sheet, garbage or a non-string", () => {
    ["Other!A1:B2", "'My Sheet'!A1", "", "A0", "A1:B0", "XFE1", "A1048577", "nonsense", "A1:", ":B2"].forEach((raw) =>
      assert.equal(readArea(raw, SHEET_ROWS), null, raw),
    );
    [null, undefined, 5, {}, ["A1"]].forEach((raw) => assert.equal(readArea(raw, SHEET_ROWS), null, String(raw)));
  });
});

describe("readConditionalFormats", () => {
  it("reads every rule type, with Excel's defaults where a part is left out", () => {
    const { formats, problems } = read([
      { range: "B2:B9", type: "cellValue", operator: ">", value: 5, style: { fill: "#FFC7CE" } },
      { range: "B2:B9", type: "cellValue", operator: "between", value: 1, value2: "=$D$1", style: { bold: true } },
      { range: "A2:D9", type: "formula", formula: "$D2>$C2", style: { color: "red" }, stopIfTrue: true },
      { range: "A2:A9", type: "containsText", text: "late", style: { italic: true } },
      { range: "B2:B9", type: "top", style: { fill: "green" } },
      { range: "B2:B9", type: "bottom", rank: 20, percent: true, style: { fill: "red" } },
      { range: "B2:B9", type: "duplicate", style: { fill: "yellow" } },
      { range: "B2:B9", type: "colorScale" },
      {
        range: "B2:B9",
        type: "colorScale",
        colors: ["white", "#00F"],
        stops: [
          { type: "number", value: 0 },
          { type: "percent", value: 80 },
        ],
      },
      { range: "B2:B9", type: "dataBar" },
    ]);
    assert.deepEqual(problems, []);
    assert.equal(formats.length, 10);
    assert.deepEqual(formats[0], {
      type: "cellValue",
      operator: ">",
      value: 5,
      range: "B2:B9",
      area: { top: 1, left: 1, bottom: 8, right: 1 },
      style: { fill: "#ffc7ce" },
      stopIfTrue: false,
    });
    assert.equal(formats[2]?.type === "formula" && formats[2].formula, "=$D2>$C2");
    assert.equal(formats[2]?.stopIfTrue, true);
    assert.deepEqual(formats[4]?.type === "top" && [formats[4].rank, formats[4].percent], [10, false]);
    assert.deepEqual(formats[7]?.type === "colorScale" && formats[7].stops, [{ type: "min" }, { type: "percentile", value: 50 }, { type: "max" }]);
    assert.deepEqual(formats[7]?.type === "colorScale" && formats[7].colors, ["#f8696b", "#ffeb84", "#63be7b"]);
    assert.deepEqual(formats[8]?.type === "colorScale" && formats[8].colors, ["white", "#0000ff"]);
    assert.deepEqual(formats[9], {
      type: "dataBar",
      color: DEFAULT_BAR_COLOUR,
      min: { type: "min" },
      max: { type: "max" },
      range: "B2:B9",
      area: { top: 1, left: 1, bottom: 8, right: 1 },
      style: {},
      stopIfTrue: false,
    });
  });

  it("leaves out a rule with an unreadable colour, and names it, keeping the others", () => {
    const { formats, problems } = read([
      { range: "B2:B9", type: "dataBar", color: "teal" },
      { range: "B2:B9", type: "colorScale", colors: ["red", "lightgreen"] },
      { range: "B2:B9", type: "cellValue", operator: ">", value: 1, style: { fill: "#12345" } },
      { range: "B2:B9", type: "cellValue", operator: ">", value: 1, style: { fill: "#123456", color: "orange" } },
    ]);
    assert.equal(formats.length, 1);
    assert.deepEqual(formats[0]?.style, { fill: "#123456" });
    assert.deepEqual(problems, [
      'rule 1: color "teal" cannot be read',
      'rule 2: colors ["red","lightgreen"] holds a value that is no colour',
      'rule 3: fill "#12345" cannot be read',
      "rule 3: the style sets nothing to draw (fill, color, bold or italic)",
      'rule 4: color "orange" cannot be read',
    ]);
  });

  it("names each kind of unreadable rule", () => {
    const cases: [unknown, RegExp][] = [
      ["x", /is not a rule object/],
      [{ range: "Other!A1", type: "unique", style: { bold: true } }, /no A1 range on this sheet/],
      [{ range: "A1", type: "heat" }, /type "heat" is no rule type/],
      [{ range: "A1", type: "cellValue", operator: "~", value: 1, style: { bold: true } }, /operator "~" is not one of/],
      [{ range: "A1", type: "cellValue", operator: ">", value: null, style: { bold: true } }, /value null is no number/],
      [{ range: "A1", type: "cellValue", operator: ">", value: Number.NaN, style: { bold: true } }, /value null is no number/],
      [{ range: "A1", type: "cellValue", operator: "between", value: 1, style: { bold: true } }, /between needs a value2/],
      [{ range: "A1", type: "top", rank: 0, style: { bold: true } }, /rank 0 is not a whole number from 1 to 1000/],
      [{ range: "A1", type: "top", rank: 101, percent: true, style: { bold: true } }, /from 1 to 100/],
      [{ range: "A1", type: "top", rank: 2.5, style: { bold: true } }, /rank 2.5/],
      [{ range: "A1", type: "formula", formula: "", style: { bold: true } }, /formula "" is no text/],
      [{ range: "A1", type: "containsText", style: { bold: true } }, /text undefined is no text/],
      [{ range: "A1", type: "colorScale", colors: ["red"] }, /two or three colours/],
      [{ range: "A1", type: "colorScale", colors: "red" }, /colors "red" is not a list of colours/],
      [{ range: "A1", type: "colorScale", colors: null }, /colors null is not a list of colours/],
      [{ range: "A1", type: "colorScale", stops: [{ type: "min" }] }, /one threshold per colour/],
      [
        { range: "A1", type: "colorScale", colors: ["red", "blue"], stops: [{ type: "min" }, { type: "percent", value: 120 }] },
        /threshold that cannot be read/,
      ],
      [{ range: "A1", type: "dataBar", min: { type: "number" } }, /min or max is a threshold/],
      [{ range: "A1", type: "colorScale", colors: ["#000", "#fff"], stops: [{ type: "max" }, { type: "min" }] }, /do not run from low to high/],
      [
        {
          range: "A1",
          type: "colorScale",
          colors: ["#000", "#fff"],
          stops: [
            { type: "number", value: 9 },
            { type: "number", value: 1 },
          ],
        },
        /do not run from low to high/,
      ],
      [{ range: "A1", type: "colorScale", stops: [{ type: "min" }, { type: "max" }, { type: "max" }] }, /do not run from low to high/],
      [{ range: "A1", type: "dataBar", min: { type: "percent", value: 80 }, max: { type: "percent", value: 20 } }, /min and max do not run from low to high/],
      [{ range: "A1", type: "dataBar", min: { type: "max" } }, /min and max do not run from low to high/],
      [{ range: "A1", type: "unique" }, /sets nothing to draw/],
      [{ range: "A1", type: "unique", style: { bold: true, border: "thin" } }, /border is not drawn by a conditional format/],
    ];
    cases.forEach(([raw, expected]) => {
      const { problems } = read([raw]);
      assert.ok(
        problems.some((problem) => expected.test(problem)),
        `${JSON.stringify(raw)}: ${problems.join(" | ")}`,
      );
    });
  });

  it("reads nothing for none, and one problem for a value that is not a list", () => {
    assert.deepEqual(read(undefined), { formats: [], problems: [] });
    assert.deepEqual(read(null), { formats: [], problems: [] });
    assert.deepEqual(read([]), { formats: [], problems: [] });
    assert.deepEqual(read({ range: "A1" }), { formats: [], problems: ["conditionalFormats is not a list of rules"] });
  });
});
