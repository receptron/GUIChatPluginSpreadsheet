import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import "agentcalc/internal/functions/index";
import { calculateSheet, normalizeData } from "agentcalc/internal/index";
import { cellStyleCss, luminanceOf, textOnFill } from "../../src/vue/cellStyleCss.js";
import { cellStyles, drawsFormatColours, withCellStyles } from "../../src/vue/styledCells.js";
import { withErrorMarks } from "../../src/vue/errorCells.js";
import { TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";
import { withStyleOf } from "../../src/vue/editorFields.js";
import type { Icon } from "../../src/core/iconSets.js";

const ICON: Icon = { shape: "circle", colour: "green" };

describe("cellStyleCss", () => {
  it("draws nothing for no style and no format colour", () => {
    assert.equal(cellStyleCss(null, null), "");
    assert.equal(cellStyleCss({}, null), "");
  });

  it("writes each part of a style", () => {
    const css = cellStyleCss({ bold: true, italic: true, align: "center", valign: "top", wrap: true, border: { top: "thin", bottom: "double" } }, null);
    assert.equal(
      css,
      "font-weight:700;font-style:italic;text-align:center;vertical-align:top;--ss-cell-cut:start;white-space:normal;overflow-wrap:anywhere;border-top:1px solid var(--ss-text);border-bottom:3px double var(--ss-text);--ss-cell-border-top:1px;--ss-cell-border-bottom:3px",
    );
    assert.equal(cellStyleCss({ bold: false }, null), "font-weight:400");
  });

  it("draws each border line at its width, and says what the top and bottom take only when the cell sets either", () => {
    assert.equal(cellStyleCss({ border: { left: "thin" } }, null), "border-left:1px solid var(--ss-text)");
    assert.equal(cellStyleCss({ border: { right: "medium" } }, null), "border-right:2px solid var(--ss-text)");
    assert.equal(cellStyleCss({ border: { top: "thick" } }, null), "border-top:3px solid var(--ss-text);--ss-cell-border-top:3px");
    assert.equal(cellStyleCss({ border: { bottom: "double" } }, null), "border-bottom:3px double var(--ss-text);--ss-cell-border-bottom:3px");
    assert.equal(
      cellStyleCss({ border: { top: "thick", bottom: "thick", left: "double" } }, null),
      "border-top:3px solid var(--ss-text);border-bottom:3px solid var(--ss-text);border-left:3px double var(--ss-text);--ss-cell-border-top:3px;--ss-cell-border-bottom:3px",
    );
  });

  it("draws a face with the card's faces behind it, a size in points, underlines and strike-through", () => {
    assert.equal(
      cellStyleCss({ font: "Arial", size: 14 }, null),
      "font-family:'Arial',ui-sans-serif,system-ui,sans-serif;font-size:14pt;line-height:min(1.2em,var(--ss-row-room,1.2em))",
    );
    assert.equal(cellStyleCss({ underline: "single" }, null), "text-decoration-line:underline");
    assert.equal(cellStyleCss({ underline: "single", strike: true }, null), "text-decoration-line:underline line-through");
    assert.equal(cellStyleCss({ underline: "double" }, null), "text-decoration-line:underline;text-decoration-style:double");
    assert.equal(cellStyleCss({ underline: "double", strike: true }, null), "text-decoration-line:underline;text-decoration-style:double");
    assert.equal(cellStyleCss({ strike: true }, null), "text-decoration-line:line-through");
    assert.equal(cellStyleCss({ strike: false, indent: 0, rotate: 0 }, null), "");
  });

  it("indents from the side the text starts on, and wraps justified text", () => {
    assert.equal(cellStyleCss({ indent: 2 }, null), "text-align:left;padding-left:calc(0.75rem + 2 * 1ch)");
    assert.equal(cellStyleCss({ indent: 2, align: "left" }, null), "text-align:left;padding-left:calc(0.75rem + 2 * 1ch)");
    assert.equal(cellStyleCss({ indent: 2, align: "center" }, null), "text-align:center;padding-left:calc(0.75rem + 2 * 1ch)");
    assert.equal(cellStyleCss({ indent: 1, align: "right" }, null), "text-align:right;padding-right:calc(0.75rem + 1 * 1ch)");
    assert.equal(cellStyleCss({ align: "justify" }, null), "text-align:justify;white-space:normal;overflow-wrap:anywhere");
  });

  it("indents past an icon's room on the left, and from the cell's padding on the right", () => {
    const icon = { icon: ICON, showValue: true };
    const left = cellStyleCss({ indent: 2 }, null, undefined, icon).split(";");
    assert.equal(left.filter((declaration) => declaration.startsWith("padding-left:")).at(-1), "padding-left:calc(19px + 2 * 1ch)");
    const right = cellStyleCss({ indent: 1, align: "right" }, null, undefined, icon).split(";");
    assert.deepEqual(
      right.filter((declaration) => declaration.startsWith("padding-")),
      ["padding-left:19px", "padding-right:calc(0.75rem + 1 * 1ch)"],
    );
  });

  it("draws stacked text and quarter turns as a writing mode, and leaves other angles to the turned text", () => {
    assert.equal(cellStyleCss({ rotate: 255 }, null), "writing-mode:vertical-rl;text-orientation:upright");
    assert.equal(cellStyleCss({ rotate: 90 }, null), "writing-mode:sideways-lr");
    assert.equal(cellStyleCss({ rotate: 180 }, null), "writing-mode:vertical-rl;text-orientation:sideways");
    assert.equal(cellStyleCss({ rotate: 45 }, null), "");
  });

  it("draws a named text colour through the theme on the card, and as written on a fill", () => {
    assert.equal(cellStyleCss({ color: "red" }, null), "color:var(--ss-colour-red)");
    assert.equal(cellStyleCss({ color: "red", fill: "yellow" }, null), "background-color:#ffff00;color:#ff0000");
    assert.equal(cellStyleCss({ color: "#123456" }, null), "color:#123456");
  });

  it("gives a fill without a text colour black or white text, whichever reads", () => {
    assert.equal(cellStyleCss({ fill: "#fff2cc" }, null), "background-color:#fff2cc;color:#000000");
    assert.equal(cellStyleCss({ fill: "#1f4e79" }, null), "background-color:#1f4e79;color:#ffffff");
    assert.equal(textOnFill("yellow"), "#000000");
    assert.equal(textOnFill("blue"), "#ffffff");
  });

  it("lets the format colour win over the style's text colour, as Excel does", () => {
    assert.equal(cellStyleCss({ color: "blue", bold: true }, "red"), "color:var(--ss-colour-red);font-weight:700");
    assert.equal(cellStyleCss(null, "#008000"), "color:#008000");
    assert.equal(cellStyleCss({ fill: "#1f4e79" }, "red"), "background-color:#1f4e79;color:#ff0000");
  });

  it("measures luminance as WCAG does", () => {
    assert.equal(luminanceOf("#000000"), 0);
    assert.equal(luminanceOf("#ffffff"), 1);
    assert.ok(Math.abs(luminanceOf("#808080") - 0.2158605) < 1e-6);
  });
});

const tableOf = (rows: unknown[][]): string => withHeadings(XLSX.utils.sheet_to_html(XLSX.utils.aoa_to_sheet(rows), { id: TABLE_ID, editable: false }));

/** Each cell's inline style as the card would draw it, calculating the sheet as the View does. */
function stylesOf(data: unknown[][]): ReadonlyMap<string, string> {
  const stored = normalizeData(data);
  const calculated = calculateSheet({ name: "S", data: stored }, [{ name: "S", data: stored }], { skipFormatting: true });
  return cellStyles({ stored, values: calculated.data, spills: calculated.spills ?? [] });
}

describe("cellStyles", () => {
  it("draws a negative number under #,##0;[Red]-#,##0 red, and a positive one in no colour", () => {
    const styles = stylesOf([
      [
        { v: -1500, f: "#,##0;[Red]-#,##0" },
        { v: 1500, f: "#,##0;[Red]-#,##0" },
      ],
    ]);
    assert.equal(styles.get(`${TABLE_ID}-A1`), "color:var(--ss-colour-red)");
    assert.equal(styles.has(`${TABLE_ID}-B1`), false);
  });

  it("reads a formula's calculated value, and recolours when it changes sign", () => {
    const format = "#,##0;[Red]-#,##0";
    assert.equal(stylesOf([[{ v: 5 }, { v: "=A1-10", f: format }]]).get(`${TABLE_ID}-B1`), "color:var(--ss-colour-red)");
    assert.equal(stylesOf([[{ v: 15 }, { v: "=A1-10", f: format }]]).has(`${TABLE_ID}-B1`), false);
  });

  it("draws a spilled cell in its formula's format colour, and its own format over it", () => {
    const styles = stylesOf([[{ v: "=SEQUENCE(4,1,1,-1)", f: "0;[Blue]-0" }], [null], [{ v: null, f: "0;[Green]-0" }], [null]]);
    assert.equal(styles.has(`${TABLE_ID}-A1`), false);
    assert.equal(styles.has(`${TABLE_ID}-A2`), false);
    assert.equal(styles.get(`${TABLE_ID}-A3`), "color:var(--ss-colour-green)");
    assert.equal(styles.get(`${TABLE_ID}-A4`), "color:var(--ss-colour-blue)");
  });

  it("draws a styled blank, and ignores an unreadable style without dropping the rest", () => {
    const styles = stylesOf([[{ s: { fill: "#ff0000" } }, { v: 1, s: { color: "teal", bold: true } }, { v: 2, s: "bold" }, 7]]);
    assert.equal(styles.get(`${TABLE_ID}-A1`), "background-color:#ff0000;color:#000000");
    assert.equal(styles.get(`${TABLE_ID}-B1`), "font-weight:700");
    assert.equal(styles.size, 2);
  });

  it("needs the values only when a format can draw a colour", () => {
    assert.equal(
      drawsFormatColours([
        [
          { v: 1, f: "#,##0" },
          { v: 2, s: { bold: true } },
        ],
      ]),
      false,
    );
    assert.equal(drawsFormatColours([[{ v: 1, f: "0;[Red]-0" }]]), true);
    assert.equal(drawsFormatColours([[{ v: 1, f: "0;［Red］-0" }]]), true);
    assert.equal(drawsFormatColours([[]]), false);
  });
});

describe("withCellStyles", () => {
  it("puts each style on its cell by id, and leaves the headings and other cells alone", () => {
    const html = tableOf([
      ["a", 1],
      ["b", 2],
    ]);
    const styled = withCellStyles(html, new Map([[`${TABLE_ID}-B2`, "font-weight:700"]]));
    assert.match(styled, new RegExp(`id="${TABLE_ID}-B2" style="font-weight:700"`));
    assert.equal(styled.match(/style="/g)?.length, 1);
    assert.equal(withCellStyles(html, new Map()), html);
  });

  it("keeps an error cell's class and tooltip beside its style", () => {
    const html = withErrorMarks(tableOf([["x"]]), [{ coord: { row: 0, col: 0 }, title: "#N/A" }]);
    const styled = withCellStyles(html, new Map([[`${TABLE_ID}-A1`, "font-weight:700"]]));
    assert.match(styled, /style="font-weight:700" class="ss-error" title="#N\/A"/);
  });

  it("does not take a column heading's id for a cell's", () => {
    const styled = withCellStyles(tableOf([["a"]]), new Map([[`${TABLE_ID}-col-A`, "color:red"]]));
    assert.equal(styled.includes("style="), false);
  });
});

describe("withStyleOf", () => {
  it("keeps the replaced cell's style on the edited one", () => {
    assert.deepEqual(withStyleOf({ v: 1, s: { bold: true } }, { v: 2 }), { v: 2, s: { bold: true } });
    assert.deepEqual(withStyleOf({ v: 1 }, { v: 2 }), { v: 2 });
    assert.deepEqual(withStyleOf(5, { v: 2 }), { v: 2 });
    assert.deepEqual(withStyleOf(null, { v: 2 }), { v: 2 });
  });
});
