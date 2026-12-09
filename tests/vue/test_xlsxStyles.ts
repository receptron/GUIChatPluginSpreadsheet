import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { workbookForExcel, xlsxBytes } from "../../src/vue/excelDownload.js";
import { withCellStylesXml } from "../../src/vue/xlsxStyles.js";
import { rewrittenPackage } from "../../src/vue/xlsxPackage.js";
import { BORDER_LINES, BORDER_SIDES, type CellStyle } from "../../src/core/cellStyle.js";
import { COLOUR_NAMES, colourHex, readColour } from "../../src/core/styleColour.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };

/** The text of each part of the package `bytes`, by path. */
function partsOf(bytes: Uint8Array): Map<string, string> {
  const parts = new Map<string, string>();
  rewrittenPackage(bytes, (read) => {
    ["xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"].forEach((path) => {
      const text = read(path);
      if (text !== null) parts.set(path, text);
    });
    return new Map();
  });
  return parts;
}

const listOf = (xml: string, list: string, item: string): string[] =>
  new RegExp(`<${list}\\b[^>]*>([\\s\\S]*?)</${list}>`).exec(xml)?.[1]?.match(new RegExp(`<${item}\\b[^>]*?(?:/>|>[\\s\\S]*?</${item}>)`, "g")) ?? [];

const attribute = (xml: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(xml)?.[1];

/** The style the package gives the cell `ref` of its first sheet, read back from its XML, with the cell's number format. */
function styleAt(parts: Map<string, string>, ref: string, sheet = "xl/worksheets/sheet1.xml"): { style: CellStyle; numFmtId: string; cell: string } {
  const styles = parts.get("xl/styles.xml") ?? "";
  const cell = new RegExp(`<c r="${ref}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`).exec(parts.get(sheet) ?? "")?.[0] ?? "";
  const xf = listOf(styles, "cellXfs", "xf")[Number(attribute(cell, "s") ?? 0)] ?? "";
  const font = listOf(styles, "fonts", "font")[Number(attribute(xf, "fontId"))] ?? "";
  const fill = listOf(styles, "fills", "fill")[Number(attribute(xf, "fillId"))] ?? "";
  const border = listOf(styles, "borders", "border")[Number(attribute(xf, "borderId"))] ?? "";
  const style: Record<string, unknown> = {};
  if (font.includes("<b/>")) style["bold"] = true;
  if (font.includes("<i/>")) style["italic"] = true;
  const fontRgb = /<color rgb="FF([0-9A-F]{6})"/.exec(font)?.[1];
  if (fontRgb) style["color"] = `#${fontRgb.toLowerCase()}`;
  const fillRgb = /<fgColor rgb="FF([0-9A-F]{6})"/.exec(fill)?.[1];
  if (fillRgb) style["fill"] = `#${fillRgb.toLowerCase()}`;
  const horizontal = attribute(xf.replace(/^<xf[^>]*>/, ""), "horizontal");
  if (horizontal) style["align"] = horizontal;
  const vertical = attribute(xf.replace(/^<xf[^>]*>/, ""), "vertical");
  if (vertical) style["valign"] = vertical === "center" ? "middle" : vertical;
  if (xf.includes('wrapText="1"')) style["wrap"] = true;
  const sides = Object.fromEntries(
    BORDER_SIDES.flatMap((side) =>
      new RegExp(`<${side} style="(\\w+)"`).exec(border)?.[1] ? [[side, new RegExp(`<${side} style="(\\w+)"`).exec(border)?.[1]]] : [],
    ),
  );
  if (Object.keys(sides).length > 0) style["border"] = sides;
  return { style, numFmtId: attribute(xf, "numFmtId") ?? "", cell };
}

/** `style` as the package writes it: names as their hex, no `false`. */
const asWritten = (style: CellStyle): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(style)
      .filter(([, value]) => value !== false)
      .map(([key, value]) => [key, (key === "color" || key === "fill") && typeof value === "string" ? colourHex(readColour(value) ?? "#000000") : value]),
  );

describe("xlsxBytes", () => {
  const sheets: SpreadsheetSheet[] = [
    {
      name: "S",
      data: [
        [
          { v: "Item", s: { bold: true, fill: "#DDE8FF", border: { bottom: "medium" } } },
          { v: "Amount", s: { bold: true, align: "right" } },
        ],
        [{ v: "Rent" }, { v: -1500, f: "#,##0;[Red]-#,##0", s: { italic: true } }],
        [
          { v: "Wraps", s: { wrap: true, valign: "middle", color: "blue" } },
          { v: "=B2*2", f: "0.00", s: { fill: "yellow", border: "thin" } },
        ],
        [{ s: { fill: "red" } }, { v: 3, s: { color: "teal" } }],
      ],
    },
  ];
  const bytes = xlsxBytes(sheets, OPTIONS);
  const parts = partsOf(bytes);

  it("writes each cell's style, read back from the package", () => {
    assert.deepEqual(styleAt(parts, "A1").style, { bold: true, fill: "#dde8ff", border: { bottom: "medium" } });
    assert.deepEqual(styleAt(parts, "B1").style, { bold: true, align: "right" });
    assert.deepEqual(styleAt(parts, "A3").style, { color: "#0000ff", valign: "middle", wrap: true });
    assert.deepEqual(styleAt(parts, "B3").style, { fill: "#ffff00", border: { top: "thin", right: "thin", bottom: "thin", left: "thin" } });
  });

  it("keeps each styled cell's number format, and its formula and value", () => {
    const red = styleAt(parts, "B2");
    assert.deepEqual(red.style, { italic: true });
    const formats = listOf(parts.get("xl/styles.xml") ?? "", "numFmts", "numFmt");
    assert.ok(formats.some((format) => attribute(format, "numFmtId") === red.numFmtId && format.includes("#,##0;[Red]-#,##0")));
    assert.equal(styleAt(parts, "B3").numFmtId, "2");
    const read = XLSX.read(bytes, { type: "array" }).Sheets["S"];
    assert.equal(read?.["B2"]?.v, -1500);
    assert.equal(read?.["B3"]?.f, "B2*2");
    assert.equal(read?.["B3"]?.v, -3000);
  });

  it("writes a styled blank as an empty cell with its style, not as a value", () => {
    const blank = styleAt(parts, "A4");
    assert.deepEqual(blank.style, { fill: "#ff0000" });
    assert.match(blank.cell, /^<c r="A4" s="\d+"\/>$/);
    const read = XLSX.read(bytes, { type: "array", cellStyles: true }).Sheets["S"];
    assert.equal(read?.["A4"]?.v, undefined);
    assert.equal(read?.["!ref"], "A1:B4");
  });

  it("grows the sheet's range to hold a styled blank past its values", () => {
    const grown = xlsxBytes([{ name: "S", data: [[{ v: 1 }], [null, null, { s: { border: "thin" } }]] }], OPTIONS);
    assert.equal(XLSX.read(grown, { type: "array" }).Sheets["S"]?.["!ref"], "A1:C2");
    assert.deepEqual(styleAt(partsOf(grown), "C2").style, { border: { top: "thin", right: "thin", bottom: "thin", left: "thin" } });
  });

  it("leaves an unreadable part out and writes the rest", () => {
    assert.deepEqual(styleAt(parts, "B4").style, {});
    assert.equal(XLSX.read(bytes, { type: "array" }).Sheets["S"]?.["B4"]?.v, 3);
  });

  it("reads as SheetJS reads its own files: fills and number formats included", () => {
    const read = XLSX.read(bytes, { type: "array", cellStyles: true }).Sheets["S"];
    assert.deepEqual(read?.["B3"]?.s?.fgColor, { rgb: "FFFF00" });
    assert.equal(read?.["B2"]?.z, "#,##0;[Red]-#,##0");
  });

  it("writes the same cells and values as a workbook without styles", () => {
    const plain: SpreadsheetSheet[] = JSON.parse(JSON.stringify(sheets, (key, value: unknown) => (key === "s" ? undefined : value)));
    const styledRead = XLSX.read(bytes, { type: "array" }).Sheets["S"];
    const plainRead = XLSX.read(XLSX.write(workbookForExcel(plain, OPTIONS), { type: "array", bookType: "xlsx" }), { type: "array" }).Sheets["S"];
    ["A1", "B1", "A2", "B2", "A3", "B3", "B4"].forEach((ref) =>
      assert.deepEqual([styledRead?.[ref]?.v, styledRead?.[ref]?.f], [plainRead?.[ref]?.v, plainRead?.[ref]?.f], ref),
    );
  });

  it("styles the cells of a second sheet in its own part", () => {
    const two = xlsxBytes(
      [
        { name: "A", data: [[1]] },
        { name: "B", data: [[{ v: 2, s: { bold: true } }]] },
      ],
      OPTIONS,
    );
    const twoParts = partsOf(two);
    assert.deepEqual(styleAt(twoParts, "A1").style, {});
    assert.deepEqual(styleAt(twoParts, "A1", "xl/worksheets/sheet2.xml").style, { bold: true });
  });
});

describe("withCellStylesXml", () => {
  const STYLES =
    '<styleSheet><fonts count="1"><font/></fonts><fills count="2"><fill/><fill/></fills><borders count="1"><border/></borders><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="9"/></cellXfs></styleSheet>';
  const SHEET = '<sheetData><row r="1"><c r="A1" s="1"><v>1</v></c><c r="B1"><v>2</v></c><c r="C1" t="str"><v>x</v></c></row></sheetData>';

  it("gives cells with the same number format and style one cell format", () => {
    const bold: CellStyle = { bold: true };
    const out = withCellStylesXml(
      STYLES,
      [SHEET],
      [
        {
          styled: new Map([
            ["B1", bold],
            ["C1", { bold: true }],
          ]),
          blanks: new Set(),
        },
      ],
    );
    assert.match(out.sheetXmls[0] ?? "", /<c r="B1" s="2"><v>2<\/v><\/c><c r="C1" t="str" s="2">/);
    assert.match(out.stylesXml, /<cellXfs count="3">/);
    assert.match(out.stylesXml, /<fonts count="2">/);
  });

  it("keeps a cell's own number format beside its new style", () => {
    const out = withCellStylesXml(STYLES, [SHEET], [{ styled: new Map([["A1", { fill: "red" }]]), blanks: new Set() }]);
    assert.match(out.sheetXmls[0] ?? "", /<c r="A1" s="2">/);
    assert.match(out.stylesXml, /<xf numFmtId="9" fontId="0" fillId="2" borderId="0"/);
  });

  it("changes nothing without styles", () => {
    assert.deepEqual(withCellStylesXml(STYLES, [SHEET], [{ styled: new Map(), blanks: new Set() }]), { stylesXml: STYLES, sheetXmls: [SHEET] });
    assert.deepEqual(withCellStylesXml(STYLES, [SHEET], []), { stylesXml: STYLES, sheetXmls: [SHEET] });
  });

  it("leaves a cell the sheet does not have alone", () => {
    const out = withCellStylesXml(STYLES, [SHEET], [{ styled: new Map([["Z9", { bold: true }]]), blanks: new Set() }]);
    assert.equal(out.sheetXmls[0], SHEET);
  });
});

const seed = Number(process.env["XLSX_STYLE_SEED"] ?? Date.now() % 1_000_000);
const CELLS = 60;

function generatedStyle(random: Random): CellStyle {
  const style: CellStyle = {};
  if (random() < 0.4) style.bold = true;
  if (random() < 0.3) style.italic = true;
  if (random() < 0.3) style.wrap = true;
  if (random() < 0.4) style.color = pick(random, COLOUR_NAMES);
  if (random() < 0.4)
    style.fill =
      random() < 0.5
        ? pick(random, COLOUR_NAMES)
        : `#${Math.floor(random() * 0xffffff)
            .toString(16)
            .padStart(6, "0")}`;
  if (random() < 0.3) style.align = pick(random, ["left", "center", "right"] as const);
  if (random() < 0.3) style.valign = pick(random, ["top", "middle", "bottom"] as const);
  if (random() < 0.3) style.border = { [pick(random, BORDER_SIDES)]: pick(random, BORDER_LINES) };
  return style;
}

describe(`generated styles written and read back (seed ${seed})`, () => {
  it("each cell reads back in its own style and value, blanks included", () => {
    const random = seededRandom(seed);
    const styles = Array.from({ length: CELLS }, () => generatedStyle(random));
    const values = styles.map(() => (random() < 0.2 ? null : random() < 0.5 ? Math.round(random() * 1000) : "t"));
    const width = 6;
    const data = Array.from({ length: CELLS / width }, (_, row) =>
      Array.from({ length: width }, (__, col) => ({ v: values[row * width + col], s: styles[row * width + col] })),
    );
    const bytes = xlsxBytes([{ name: "G", data }], OPTIONS);
    const parts = partsOf(bytes);
    const read = XLSX.read(bytes, { type: "array" }).Sheets["G"];
    styles.forEach((style, index) => {
      const ref = XLSX.utils.encode_cell({ r: Math.floor(index / width), c: index % width });
      assert.deepEqual(styleAt(parts, ref).style, asWritten(style), `seed ${seed}: ${ref} ${JSON.stringify(style)}`);
      assert.equal(read?.[ref]?.v ?? null, values[index], `seed ${seed}: ${ref}`);
    });
  });
});
