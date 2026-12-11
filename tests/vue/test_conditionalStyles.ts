import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { mergedLook } from "../../src/core/styleMerge.js";
import { samples } from "../../src/core/samples.js";
import { cellStyleCss, dataBarCss } from "../../src/vue/cellStyleCss.js";
import { cellStyles } from "../../src/vue/styledCells.js";
import { cellIdOf } from "../../src/vue/sheetHeadings.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { readSheets } from "../../src/core/sheetGuards.js";

describe("mergedLook", () => {
  it("lays a rule's fill, colour, bold and italic over the cell's style, keeping its alignment and borders", () => {
    const cell = { bold: true, fill: "#ffffff" as const, align: "right" as const, border: { top: "thin" as const } };
    assert.deepEqual(mergedLook(cell, { fill: "red", italic: true }, null), {
      style: { bold: true, fill: "red", italic: true, align: "right", border: { top: "thin" } },
      formatColour: null,
    });
    assert.deepEqual(mergedLook(cell, { bold: false }, null).style?.bold, false);
  });

  it("lets a rule's text colour win over the number format's, and keeps the format's otherwise", () => {
    assert.deepEqual(mergedLook(null, { color: "blue" }, "red"), { style: { color: "blue" }, formatColour: null });
    assert.deepEqual(mergedLook(null, { fill: "yellow" }, "red"), { style: { fill: "yellow" }, formatColour: "red" });
  });

  it("changes nothing without a rule look", () => {
    assert.deepEqual(mergedLook({ bold: true }, undefined, "red"), { style: { bold: true }, formatColour: "red" });
    assert.deepEqual(mergedLook(null, {}, null), { style: null, formatColour: null });
  });
});

describe("data bars and conditional looks on the card", () => {
  it("draws a bar to its share of the cell, fading, and none for an empty share", () => {
    assert.equal(dataBarCss({ share: 0.5, color: "#638ec6" }), "background-image:linear-gradient(to right,#638ec6cc 0%,#638ec64d 50%,transparent 50%)");
    assert.equal(dataBarCss({ share: 1 / 3, color: "red" }), "background-image:linear-gradient(to right,#ff0000cc 0%,#ff00004d 33.33%,transparent 33.33%)");
    assert.equal(cellStyleCss(null, null, { share: 0, color: "red" }), "");
    assert.match(cellStyleCss({ bold: true }, null, { share: 1, color: "red" }), /^background-image:.*100%\);font-weight:700$/);
  });

  it("takes bold and italic off a cell when a rule sets them false", () => {
    const merged = mergedLook({ bold: true, italic: true }, { bold: false, italic: false }, null);
    assert.equal(cellStyleCss(merged.style, null), "font-weight:400;font-style:normal");
  });

  it("puts a rule's look on its cell, over the cell's own style and its format colour", () => {
    const stored = [[{ v: -5, f: "0;[Red]-0", s: { fill: "#ffffff", align: "right" } }, { v: 3 }]];
    const looks = new Map([
      ["0,0", { style: { color: "blue" as const } }],
      ["0,1", { style: { fill: "#63be7b" as const } }],
    ]);
    const styles = cellStyles({ stored, values: [[-5, 3]], spills: [], looks });
    assert.equal(styles.get(cellIdOf({ row: 0, col: 0 })), "background-color:#ffffff;color:#0000ff;text-align:right");
    assert.equal(styles.get(cellIdOf({ row: 0, col: 1 })), "background-color:#63be7b;color:#000000");
  });
});

describe("the Conditional Formats sample downloaded", () => {
  it("writes its rules into the sheet and keeps its values readable", () => {
    const sample = samples.find((each) => each.name === "Conditional Formats");
    assert.ok(sample);
    const sheets = readSheets(sample.args["sheets"]);
    assert.ok(sheets);
    const bytes = xlsxBytes(sheets, { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false });
    const workbook = XLSX.read(bytes, { type: "array" });
    assert.equal(workbook.Sheets["Stores"]?.["C2"]?.v, 910);
    const cfb = XLSX.CFB.read(bytes, { type: "array" });
    const index = cfb.FullPaths.findIndex((path: string) => path.endsWith("xl/worksheets/sheet1.xml"));
    const entry = cfb.FileIndex[index];
    const xml = new TextDecoder().decode(entry?.content instanceof Uint8Array ? entry.content : new Uint8Array());
    assert.deepEqual(xml.match(/<cfRule type="[a-zA-Z0-9]+"/g), [
      '<cfRule type="expression"',
      '<cfRule type="dataBar"',
      '<cfRule type="colorScale"',
      '<cfRule type="top10"',
      '<cfRule type="iconSet"',
    ]);
  });
});
