// Sheet protection in the Excel download, read back from the package's own XML through SheetJS's zip
// reader: SheetJS's community build writes `sheetProtection` but reads back neither it nor a cell
// format's `protection`.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { rewrittenPackage } from "../../src/vue/xlsxPackage.js";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.js";
import { protectionOf } from "../../src/core/sheetProtection.js";
import { mayEditCell } from "../../src/core/editableCell.js";
import { BORDER_LINES, BORDER_SIDES } from "../../src/core/cellStyle.js";
import { COLOUR_NAMES } from "../../src/core/styleColour.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";
import * as XLSX from "xlsx";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
const STYLES = "xl/styles.xml";
const sheetPath = (index: number): string => `xl/worksheets/sheet${index + 1}.xml`;

function partsOf(bytes: Uint8Array, sheets: number): Map<string, string> {
  const parts = new Map<string, string>();
  rewrittenPackage(bytes, (read) => {
    [STYLES, ...Array.from({ length: sheets }, (_, index) => sheetPath(index))].forEach((path) => parts.set(path, read(path) ?? ""));
    return new Map();
  });
  return parts;
}

const cellXfs = (styles: string): string[] => /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1]?.match(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g) ?? [];

/** The cell `ref`'s XML and its cell format's, or "" for a cell the sheet does not write. */
function cellAt(parts: Map<string, string>, ref: string, index = 0): { cell: string; xf: string } {
  const cell = new RegExp(`<c r="${ref}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`).exec(parts.get(sheetPath(index)) ?? "")?.[0] ?? "";
  const xf = cellXfs(parts.get(STYLES) ?? "")[Number(/\ss="(\d+)"/.exec(cell)?.[1] ?? 0)] ?? "";
  return { cell, xf };
}

const isUnlocked = (xf: string): boolean => /<protection locked="0"\/>/.test(xf) && xf.includes('applyProtection="1"');

describe("xlsxBytes with sheet protection", () => {
  const sheets: SpreadsheetSheet[] = [
    {
      name: "Model",
      data: [
        [{ v: "Rate" }, { v: 0.05, f: "0.00%" }],
        [{ v: "Total" }, { v: "=B1*100", s: { bold: true } }],
        [{ v: "Input" }, { v: 7, s: { fill: "#FFF2CC", align: "center" } }],
      ],
      protection: { unlocked: ["B1", "B3:C4"] },
    },
    { name: "Open", data: [[{ v: 1 }]] },
  ];
  const parts = partsOf(xlsxBytes(sheets, OPTIONS), sheets.length);

  it("protects the protected sheet as Excel's dialog does, without a password, and leaves the other alone", () => {
    const protectedSheet = parts.get(sheetPath(0)) ?? "";
    assert.match(protectedSheet, /<\/sheetData><sheetProtection sheet="1" objects="1" scenarios="1"\/>/);
    assert.doesNotMatch(protectedSheet, /password|hashValue/);
    assert.doesNotMatch(parts.get(sheetPath(1)) ?? "", /sheetProtection/);
  });

  it("marks the unlocked cells' formats unlocked, keeping their number format and style", () => {
    const rate = cellAt(parts, "B1");
    assert.ok(isUnlocked(rate.xf), rate.xf);
    assert.match(rate.xf, /numFmtId="10"/);
    const input = cellAt(parts, "B3");
    assert.ok(isUnlocked(input.xf), input.xf);
    // CT_Xf: alignment before protection.
    assert.match(input.xf, /<alignment horizontal="center"\/><protection locked="0"\/><\/xf>$/);
    assert.match(input.cell, /<v>7<\/v>/);
  });

  it("writes an unlocked blank as an empty cell in an unlocked format", () => {
    ["C3", "B4", "C4"].forEach((ref) => {
      const { cell, xf } = cellAt(parts, ref);
      assert.match(cell, new RegExp(`^<c r="${ref}" s="\\d+"/>$`), ref);
      assert.ok(isUnlocked(xf), ref);
    });
  });

  it("leaves every other cell locked, styled or not", () => {
    ["A1", "A2", "B2", "A3"].forEach((ref) => assert.equal(isUnlocked(cellAt(parts, ref).xf), false, ref));
    assert.match(cellAt(parts, "B2").xf, /fontId="[1-9]/);
    assert.equal(isUnlocked(cellAt(parts, "A1", 1).xf), false);
  });

  it("protects a sheet with nothing unlocked and no style through the same patch", () => {
    const locked = partsOf(xlsxBytes([{ name: "L", data: [[{ v: 1 }]], protection: true }], OPTIONS), 1);
    assert.match(locked.get(sheetPath(0)) ?? "", /<sheetProtection sheet="1" objects="1" scenarios="1"\/>/);
    assert.equal(cellXfs(locked.get(STYLES) ?? "").some(isUnlocked), false);
  });

  it("writes each action `allow` lists as Excel's attribute that allows it, and no other", () => {
    const allowing = partsOf(xlsxBytes([{ name: "L", data: [[{ v: 1 }]], protection: { allow: ["insertRows", "deleteColumns"] } }], OPTIONS), 1);
    const tag = /<sheetProtection [^>]*\/>/.exec(allowing.get(sheetPath(0)) ?? "")?.[0] ?? "";
    assert.match(tag, /insertRows="0"/);
    assert.match(tag, /deleteColumns="0"/);
    assert.doesNotMatch(tag, /deleteRows|insertColumns|pivotTables/);
  });

  it('writes pivotTables="0" when `allow` lists pivotTables', () => {
    const allowing = partsOf(xlsxBytes([{ name: "P", data: [[{ v: 1 }]], protection: { allow: ["pivotTables"] } }], OPTIONS), 1);
    const tag = /<sheetProtection [^>]*\/>/.exec(allowing.get(sheetPath(0)) ?? "")?.[0] ?? "";
    assert.match(tag, /pivotTables="0"/);
    assert.doesNotMatch(tag, /insertRows|deleteColumns/);
  });
});

const seed = Number(process.env["XLSX_PROTECTION_SEED"] ?? Date.now() % 1_000_000);
const CASES = 40;
const ROWS = 5;
const COLS = 4;

function generatedStyle(random: Random): Record<string, unknown> | undefined {
  if (random() < 0.4) return undefined;
  return {
    ...(random() < 0.4 ? { bold: true } : {}),
    ...(random() < 0.4 ? { fill: pick(random, COLOUR_NAMES) } : {}),
    ...(random() < 0.3 ? { align: pick(random, ["left", "center", "right"]) } : {}),
    ...(random() < 0.3 ? { border: { [pick(random, BORDER_SIDES)]: pick(random, BORDER_LINES) } } : {}),
  };
}

function generatedCell(random: Random): StorableCell {
  const value = random() < 0.3 ? null : random() < 0.5 ? Math.round(random() * 100) : "t";
  const style = generatedStyle(random);
  const format = random() < 0.3 ? { f: "0.00%" } : {};
  return value === null && style === undefined ? null : { v: value, ...format, ...(style ? { s: style } : {}) };
}

function generatedRange(random: Random): string {
  const corner = () => XLSX.utils.encode_cell({ r: Math.floor(random() * (ROWS + 1)), c: Math.floor(random() * (COLS + 1)) });
  const column = XLSX.utils.encode_col(Math.floor(random() * COLS));
  return random() < 0.2 ? `${column}:${column}` : `${corner()}:${corner()}`;
}

/** What a cell format draws: its number format, font, fill, border and alignment; not whether it is locked. */
const drawnBy = (xf: string): string[] => [
  ...["numFmtId", "fontId", "fillId", "borderId"].map((name) => new RegExp(`\\s${name}="(\\d+)"`).exec(xf)?.[1] ?? "0"),
  /<alignment\b[^>]*\/>/.exec(xf)?.[0] ?? "",
];

const cellRefs = (sheetXml: string): string[] => [...sheetXml.matchAll(/<c r="([A-Z]+\d+)"/g)].map((match) => match[1] ?? "");

describe(`generated protections written beside generated styles (seed ${seed})`, () => {
  it("changes nothing but the sheet's protection and which cells are unlocked", () => {
    const random = seededRandom(seed);
    Array.from({ length: CASES }, () => {
      const data = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => generatedCell(random)));
      const unlocked = Array.from({ length: Math.floor(random() * 3) }, () => generatedRange(random));
      return { data, unlocked };
    }).forEach(({ data, unlocked }) => {
      const sheet: SpreadsheetSheet = { name: "G", data, protection: { unlocked } };
      const protectedParts = partsOf(xlsxBytes([sheet], OPTIONS), 1);
      const openParts = partsOf(xlsxBytes([{ name: "G", data }], OPTIONS), 1);
      const protection = protectionOf(sheet);
      const context = `seed ${seed}: ${JSON.stringify(unlocked)}`;
      const openRefs = cellRefs(openParts.get(sheetPath(0)) ?? "");
      cellRefs(protectedParts.get(sheetPath(0)) ?? "").forEach((ref) => {
        const { r, c } = XLSX.utils.decode_cell(ref);
        const written = cellAt(protectedParts, ref);
        assert.equal(isUnlocked(written.xf), mayEditCell(protection, r, c), `${context} ${ref}`);
        if (!openRefs.includes(ref)) {
          assert.match(written.cell, /\/>$/, `${context} ${ref} is an added blank`);
          return;
        }
        const open = cellAt(openParts, ref);
        assert.equal(written.cell.replace(/ s="\d+"/, ""), open.cell.replace(/ s="\d+"/, ""), `${context} ${ref}`);
        assert.deepEqual(drawnBy(written.xf), drawnBy(open.xf), `${context} ${ref}`);
      });
      openRefs.forEach((ref) => assert.ok(cellAt(protectedParts, ref).cell !== "", `${context} ${ref} kept`));
    });
  });
});
