// The generated check prints its seed; rerun one with XML_PART_SEED=<seed>.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { attributesOf, dataTablesInSheetXml, worksheetParts } from "../../src/core/xlsxDataTableImport.ts";
import { xmlElements } from "../../src/core/xmlElements.ts";
import { plainXmlMarkup } from "../../src/core/xmlLexical.ts";
import { seededRandom } from "../engine/seededRandom.ts";
import { partPair } from "./xmlPartPairs.ts";

const RELS = '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>';
const TABLE = '<c r="B3"><f t="dataTable" ref="B3:B4" r1="A1"/></c>';
const READ_TABLE = { range: "A2:B4", columnInput: "A1" };

/** What a part reads as: its worksheet parts, read as both workbook and relationships, and its data tables. */
const reading = (xml: string): string => JSON.stringify([[...worksheetParts(xml, xml)], dataTablesInSheetXml(xml)]);

describe("reading data-table tags: a quoted `>` and markup in comments", () => {
  it("reads a tag whole when a quoted value holds `>`, in either quotes", () => {
    ['<sheet name="In>Out" r:id="rId1"/>', "<sheet name='In>Out' r:id = 'rId1'/>", '<sheet name="In&gt;Out" r:id="rId1"/>'].forEach((sheet) =>
      assert.deepEqual([...worksheetParts(`<sheets>${sheet}</sheets>`, RELS)], [["In>Out", "xl/worksheets/sheet1.xml"]], sheet),
    );
    assert.deepEqual(dataTablesInSheetXml('<f ref="B3:B4" x:note="A1>0" t="dataTable" r1="A1"/>'), [READ_TABLE]);
  });

  it("reads no tag inside a comment, processing instruction or CDATA section", () => {
    const hidden = [
      '<!-- <f t="dataTable" ref="C3:C4" r1="A9"> -->',
      '<?pi <f t="dataTable" ref="C3:C4" r1="A9"> ?>',
      '<![CDATA[<f t="dataTable" ref="C3:C4" r1="A9">]]>',
    ];
    hidden.forEach((markup) => assert.deepEqual(dataTablesInSheetXml(`${markup}${TABLE}`), [READ_TABLE], markup));
    assert.deepEqual([...worksheetParts('<sheets><!-- <sheet name="Ghost" r:id="rId1"/> --></sheets>', RELS)], []);
  });

  it("leaves out a tag whose attributes are not well formed", () => {
    ['<f t="dataTable" ref="B3:B4" r1="A1" x="<"/>', "<f t=dataTable ref=B3:B4 r1=A1/>", '<f-x t="dataTable" ref="B3:B4" r1="A1"/>'].forEach((tag) =>
      assert.deepEqual(dataTablesInSheetXml(tag), [], tag),
    );
  });

  const baseSeed = Number(process.env["XML_PART_SEED"] ?? Date.now() % 1_000_000);
  const PARTS = 5000;
  it(`reads each generated part's tags as the generator wrote them (seed ${baseSeed})`, () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: PARTS }, () => partPair(random)).forEach(({ raw, tags }) => {
      const read = xmlElements(plainXmlMarkup(raw), String.raw`[\w:]+`).map(({ name, attributes }) => ({ name, attributes: [...attributesOf(attributes)] }));
      assert.deepEqual(read, tags, `seed ${baseSeed}: ${raw}`);
    });
  });

  it(`reads each generated part as its plain writing (seed ${baseSeed})`, () => {
    const random = seededRandom(baseSeed);
    const read = Array.from({ length: PARTS }, () => partPair(random)).filter(({ raw, plain }) => {
      assert.equal(reading(raw), reading(plain), `seed ${baseSeed}: ${raw}`);
      return reading(plain) !== reading("");
    });
    assert.ok(read.length > 0, `seed ${baseSeed}: no part read as anything`);
  });

  // The time is asserted, as a test's timeout cannot stop code that never yields.
  it("stays linear over tags, quotes and sections that never close", () => {
    const REPEATS = 100_000;
    const TIME_LIMIT_MS = 5000;
    const units = ["<f ", "<f", '<f t="', "<f t='>", '<f a="1" ', "<!--", "<![CDATA[", "<?", " ", '<sheet name="a>b" '];
    const started = performance.now();
    units.forEach((unit) => {
      const text = unit.repeat(REPEATS);
      assert.deepEqual(dataTablesInSheetXml(text), [], unit);
      assert.deepEqual([...worksheetParts(text, text)], [], unit);
    });
    assert.deepEqual(dataTablesInSheetXml(`<f${" ".repeat(REPEATS)}t="dataTable"${" ".repeat(REPEATS)}ref="B3:B4" r1="A1"${" ".repeat(REPEATS)}`), []);
    assert.ok(performance.now() - started < TIME_LIMIT_MS, `took ${performance.now() - started} ms`);
  });
});
