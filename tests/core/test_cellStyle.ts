import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BORDER_LINES, BORDER_SIDES, readCellStyle, type CellStyle } from "../../src/core/cellStyle.js";
import { UNDERLINES } from "../../src/core/styleTextParts.js";
import { COLOUR_NAMES, colourHex, formatCodeColour, readColour } from "../../src/core/styleColour.js";
import { styleProblems, styleProblemsNote } from "../../src/core/styleProblems.js";
import { pick, seededRandom, type Random } from "./seededRandom.js";

describe("readColour", () => {
  it("reads hex in either length and case, and the eight format-code names in any case", () => {
    assert.equal(readColour("#FFF2CC"), "#fff2cc");
    assert.equal(readColour("#abc"), "#aabbcc");
    assert.equal(readColour(" Red "), "red");
    assert.equal(readColour("MAGENTA"), "magenta");
  });

  it("names no colour for anything else", () => {
    ["lightgreen", "#ff", "#12345", "#1234567", "#ggg", "rgb(1,2,3)", "", "#", "red;", 0xff0000, null, undefined, true, {}, []].forEach((raw) =>
      assert.equal(readColour(raw), null, JSON.stringify(raw)),
    );
  });

  it("gives each name Excel's value", () => {
    assert.equal(colourHex("red"), "#ff0000");
    assert.equal(colourHex("green"), "#00ff00");
    assert.equal(colourHex("#123456"), "#123456");
  });
});

describe("formatCodeColour", () => {
  it("reads the engine's names for a format code's colours, palette entries included", () => {
    assert.equal(formatCodeColour("red"), "red");
    assert.equal(formatCodeColour("color1"), "black");
    assert.equal(formatCodeColour("color3"), "red");
    assert.equal(formatCodeColour("color10"), "#008000");
    assert.equal(formatCodeColour("color56"), "#333333");
  });

  it("names nothing past the palette or for another word", () => {
    ["color0", "color57", "orange", "", "Color3"].forEach((name) => assert.equal(formatCodeColour(name), null, name));
  });
});

describe("readCellStyle", () => {
  it("reads every part of a full style", () => {
    const { style, problems } = readCellStyle({
      bold: true,
      italic: false,
      wrap: true,
      color: "#C00",
      fill: "Yellow",
      align: "center",
      valign: "middle",
      border: { top: "thin", bottom: "double" },
      font: " Arial Narrow ",
      size: 10.5,
      underline: "double",
      strike: true,
      indent: 2,
      rotate: 255,
    });
    assert.deepEqual(style, {
      bold: true,
      italic: false,
      wrap: true,
      color: "#cc0000",
      fill: "yellow",
      align: "center",
      valign: "middle",
      border: { top: "thin", bottom: "double" },
      font: "Arial Narrow",
      size: 10.5,
      underline: "double",
      strike: true,
      indent: 2,
      rotate: 255,
    });
    assert.deepEqual(problems, []);
  });

  it("reads one border line as all four sides", () => {
    assert.deepEqual(readCellStyle({ border: "medium" }).style, { border: { top: "medium", right: "medium", bottom: "medium", left: "medium" } });
  });

  it("drops each unreadable part, keeps the rest, and names what it dropped", () => {
    const { style, problems } = readCellStyle({ bold: "yes", color: "teal", fill: "#00ff00", shadow: true, align: "fill", size: 500, rotate: 200 });
    assert.deepEqual(style, { fill: "#00ff00" });
    assert.deepEqual(problems, [
      'bold "yes" cannot be read',
      'color "teal" cannot be read',
      '"shadow" is no style property',
      'align "fill" cannot be read',
      "size 500 cannot be read",
      "rotate 200 cannot be read",
    ]);
  });

  it("keeps each readable side of a border and names the sides and keys it drops", () => {
    assert.deepEqual(readCellStyle({ border: { top: "thin", bottom: "invalid" } }), {
      style: { border: { top: "thin" } },
      problems: ['border.bottom "invalid" cannot be read'],
    });
    assert.deepEqual(readCellStyle({ border: { top: "thin", middle: "thin" } }), {
      style: { border: { top: "thin" } },
      problems: ['border "middle" is no side'],
    });
  });

  it("drops a border with no readable side, and names it", () => {
    [{ top: "dotted" }, { middle: "thin" }, {}, "dashed", ["thin"], 1].forEach((border) => {
      const read = readCellStyle({ border });
      assert.equal(read.style, null, JSON.stringify(border));
      assert.equal(read.problems.length, 1, JSON.stringify(border));
    });
  });

  it("has no style for none, and a problem for one that is not an object", () => {
    assert.deepEqual(readCellStyle(undefined), { style: null, problems: [] });
    assert.deepEqual(readCellStyle(null), { style: null, problems: [] });
    assert.deepEqual(readCellStyle({}), { style: null, problems: [] });
    ["bold", 1, true, ["bold"]].forEach((raw) => {
      const read = readCellStyle(raw);
      assert.equal(read.style, null);
      assert.equal(read.problems.length, 1, JSON.stringify(raw));
    });
  });
});

const seed = Number(process.env["CELL_STYLE_SEED"] ?? Date.now() % 1_000_000);
const CASES = 400;

const isHexColour = (text: string): text is `#${string}` => text.startsWith("#");

/** A style written as a tool call could write it, and the style it should read as. */
function writtenStyle(random: Random): { written: Record<string, unknown>; expected: CellStyle } {
  const written: Record<string, unknown> = {};
  const expected: CellStyle = {};
  if (random() < 0.5) written["bold"] = expected.bold = random() < 0.5;
  if (random() < 0.5) written["wrap"] = expected.wrap = random() < 0.5;
  if (random() < 0.5) {
    const name = pick(random, COLOUR_NAMES);
    written["color"] = random() < 0.5 ? name.toUpperCase() : colourHex(name).toUpperCase();
    const hex = colourHex(name);
    assert.ok(isHexColour(hex), `${name} has a hex colour`);
    expected.color = typeof written["color"] === "string" && written["color"].startsWith("#") ? hex : name;
  }
  if (random() < 0.5) written["size"] = expected.size = pick(random, [1, 8, 10.5, 14, 409]);
  if (random() < 0.5) written["underline"] = expected.underline = pick(random, UNDERLINES);
  if (random() < 0.5) written["rotate"] = expected.rotate = pick(random, [0, 45, 90, 135, 180, 255]);
  if (random() < 0.5) {
    const side = pick(random, BORDER_SIDES);
    const line = pick(random, BORDER_LINES);
    written["border"] = { [side]: line };
    expected.border = { [side]: line };
  }
  return { written, expected };
}

const GARBAGE: readonly unknown[] = [null, 0, -1, 1.5, 410, "", "bold", "#zzz", "dotted", "Arial;x", true, [], {}, { top: 1 }, Number.NaN];
const VOCABULARY = ["bold", "italic", "wrap", "color", "fill", "align", "valign", "border", "font", "size", "underline", "strike", "indent", "rotate"];
const KEYS = [...VOCABULARY, "shadow", "fontSize"];

describe(`generated styles (seed ${seed})`, () => {
  it("a style written in the vocabulary reads back as written, with no problem", () => {
    const random = seededRandom(seed);
    Array.from({ length: CASES }).forEach(() => {
      const { written, expected } = writtenStyle(random);
      const read = readCellStyle(written);
      assert.deepEqual(read.style ?? {}, expected, `seed ${seed}: ${JSON.stringify(written)}`);
      assert.deepEqual(read.problems, [], `seed ${seed}`);
    });
  });

  it("any object reads without throwing, every key either kept or named, and only the vocabulary kept", () => {
    const random = seededRandom(seed + 1);
    Array.from({ length: CASES }).forEach(() => {
      const raw = Object.fromEntries(KEYS.filter(() => random() < 0.4).map((key) => [key, pick(random, GARBAGE)]));
      const { style, problems } = readCellStyle(raw);
      const kept = Object.keys(style ?? {});
      assert.equal(kept.length + problems.length, Object.keys(raw).length, `seed ${seed}: ${JSON.stringify(raw)}`);
      kept.forEach((key) => assert.ok(VOCABULARY.includes(key), key));
    });
  });
});

describe("styleProblems", () => {
  it("names each unreadable part by sheet and cell, and caps the samples", () => {
    const data = [
      [
        { v: 1, s: { color: "teal" } },
        { v: 2, s: { bold: true } },
      ],
      [null, { v: 3, s: "bold" }],
    ];
    const found = styleProblems([{ name: "S", data }]);
    assert.deepEqual(found, { count: 2, samples: ['S!A1: color "teal" cannot be read', 'S!B2: the style "bold" is not an object'] });
    assert.match(styleProblemsNote(found), /2 cell style or rich text part\(s\) could not be read/);
    const many = styleProblems([{ name: "S", data: [Array.from({ length: 8 }, () => ({ v: 1, s: { fill: "x" } }))] }]);
    assert.match(styleProblemsNote(many), /and 3 more\.$/);
  });

  it("says nothing for a workbook whose styles all read", () => {
    assert.equal(styleProblemsNote(styleProblems([{ name: "S", data: [[{ v: 1, s: { bold: true } }, 5, null]] }])), "");
  });
});
