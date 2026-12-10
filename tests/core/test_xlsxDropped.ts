import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { droppedFeatures } from "../../src/core/xlsxDropped.js";
import { plainXmlMarkup } from "../../src/core/xmlLexical.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.ts";
import { workBudget } from "./workBudget.ts";

const SHEET = "xl/worksheets/sheet1.xml";
const ELEMENTS: readonly (readonly [feature: string, markup: string])[] = [
  ["conditional formatting", '<x:conditionalFormatting sqref="A1"><x:cfRule type="expression" priority="1"/></x:conditionalFormatting>'],
  ["data validation", '<dataValidations count="1"><dataValidation type="list" sqref="A1"/></dataValidations>'],
];
const NEUTRAL = [
  '<sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData>',
  "<sheetViews/>",
  '<mergeCells count="1"><mergeCell ref="A1:B1"/></mergeCells>',
  "",
];
const HIDDEN: readonly ((markup: string) => { raw: string; plain: string })[] = [
  (markup) => ({ raw: `<!-- ${markup} -->`, plain: "" }),
  (markup) => ({ raw: `<?pi ${markup} ?>`, plain: "" }),
  (markup) => ({ raw: `<![CDATA[${markup}]]>`, plain: markup.replaceAll("<", "&lt;").replaceAll(">", "&gt;") }),
];
const MAX_PIECES = 6;
const SHOWN_SHARE = 0.3;
const HIDDEN_SHARE = 0.4;

/** A generated worksheet written raw (features also hidden in comments, instructions and CDATA) and plain, with the
 *  features it holds outside them in the order the reply names them. */
function sheetPair(random: Random): { raw: string; plain: string; features: string[] } {
  const pieces = Array.from({ length: 1 + Math.floor(random() * MAX_PIECES) }, () => {
    const roll = random();
    const [feature, markup] = pick(random, ELEMENTS);
    if (roll < SHOWN_SHARE) return { raw: markup, plain: markup, feature };
    if (roll < SHOWN_SHARE + HIDDEN_SHARE) return { ...pick(random, HIDDEN)(markup), feature: "" };
    const neutral = pick(random, NEUTRAL);
    return { raw: neutral, plain: neutral, feature: "" };
  });
  const shown = new Set(pieces.map(({ feature }) => feature));
  return {
    raw: pieces.map(({ raw }) => raw).join(""),
    plain: pieces.map(({ plain }) => plain).join(""),
    features: ELEMENTS.map(([feature]) => feature).filter((feature) => shown.has(feature)),
  };
}

const WORKSHEET_OPEN =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';

/** The features named for a worksheet whose root holds `content`. */
const sheetFeatures = (content: string): string[] => droppedFeatures([SHEET], () => `${WORKSHEET_OPEN}${content}</worksheet>`);

describe("droppedFeatures: what a package holds that is not kept", () => {
  it("finds features by their parts, in a fixed order", () => {
    const parts = [
      "xl/workbook.xml",
      "xl/vbaProject.bin",
      "xl/media/image1.png",
      "xl/charts/chart1.xml",
      "xl/charts/style1.xml",
      "xl/pivotTables/pivotTable1.xml",
    ];
    assert.deepEqual(
      droppedFeatures(parts, () => ""),
      ["charts", "pivot tables", "images", "macros"],
    );
    assert.deepEqual(
      droppedFeatures(["xl/charts/colors1.xml", "xl/comments1.xml", "xl/threadedComments/t1.xml"], () => ""),
      ["comments and notes"],
    );
    assert.deepEqual(
      droppedFeatures(["xl/externalLinks/externalLink1.xml", "xl/tables/table1.xml", "xl/slicers/s.xml", "xl/connections.xml"], () => "").length,
      3,
    );
  });

  it("finds conditional formats and validation in worksheet markup only, and keeps merged cells and protection", () => {
    const texts: Record<string, string> = {
      "xl/worksheets/sheet1.xml":
        '<worksheet><mergeCells count="1"><mergeCell ref="A1:B1"/></mergeCells><x:dataValidations><x:dataValidation/></x:dataValidations></worksheet>',
      "xl/worksheets/sheet2.xml": "<worksheet><conditionalFormatting sqref='A1'/><sheetProtection/></worksheet>",
      "xl/sharedStrings.xml": "<sst><si><t>&lt;mergeCell</t></si></sst><mergeCell/>",
    };
    assert.deepEqual(
      droppedFeatures(Object.keys(texts), (part) => texts[part] ?? ""),
      ["conditional formatting", "data validation"],
    );
    assert.deepEqual(
      droppedFeatures(["xl/sharedStrings.xml"], (part) => texts[part] ?? ""),
      [],
    );
    assert.deepEqual(
      droppedFeatures(["xl/worksheets/_rels/sheet1.xml.rels"], () => "<mergeCell/>"),
      [],
    );
  });

  it("finds nothing in an empty package", () => {
    assert.deepEqual(
      droppedFeatures([], () => ""),
      [],
    );
  });

  it("does not count an element inside a comment, processing instruction or CDATA section", () => {
    assert.deepEqual(sheetFeatures('<!-- <mergeCell ref="A1:B1"/> --><?pi <dataValidation/> ?><![CDATA[<conditionalFormatting>]]>'), []);
    assert.deepEqual(sheetFeatures('<!-- x --><dataValidation type="list" sqref="A1"/>'), ["data validation"]);
  });

  const seed = Number(process.env["XLSX_DROPPED_SEED"] ?? Date.now() % 1_000_000);
  const SHEETS = 5000;
  it(`names the features a generated sheet holds outside comments, however it is written (seed ${seed})`, () => {
    const random = seededRandom(seed);
    Array.from({ length: SHEETS }, () => sheetPair(random)).forEach(({ raw, plain, features }) => {
      assert.deepEqual(sheetFeatures(raw), features, `seed ${seed}: ${raw}`);
      assert.deepEqual(sheetFeatures(plain), features, `seed ${seed}: ${plain}`);
    });
  });

  // A worksheet is read once to leave out its sections, then its plain markup once for each feature looked for.
  it("stays linear over sections that never close", () => {
    const REPEATS = 200_000;
    const FEATURES = ["conditional formatting", "data validation"].length;
    ["<!--", "<?", "<![CDATA[", "<dataValidatio"].forEach((start) => {
      const text = `${WORKSHEET_OPEN}${start.repeat(REPEATS)}</worksheet>`;
      const { meter, used } = workBudget((1 + FEATURES) * text.length);
      assert.deepEqual(
        droppedFeatures([SHEET], () => text, meter),
        [],
        start,
      );
      assert.equal(used(), text.length + FEATURES * plainXmlMarkup(text).length, start);
    });
  });
});
