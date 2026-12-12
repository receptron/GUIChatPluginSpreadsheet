import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { elementsOf, elementsUpTo, firstElementOf, PREFIX, xmlElements } from "../../src/core/xmlElements.js";
import { unmetered } from "../../src/engine/workMeter.js";
import { plainXmlMarkup } from "../../src/core/xmlLexical.js";
import { generatedTexts, workBudget } from "./workBudget.ts";

const SEED = 1383;
// The closing tags are read once, the searches for opening tags once more, and each opening tag found looks for its
// closing tag once: a text of tags of two or more characters is read under three times in all.
const READS_PER_CHARACTER = 3;

const contents = (text: string, names: string): [string, string][] =>
  xmlElements(text, names).map(({ name, contentStart, contentEnd }) => [name, text.slice(contentStart, contentEnd)]);

describe("xmlElements: elements by name, found in one pass", () => {
  it("finds elements in order with their content, self-closed ones empty, attributes kept as written", () => {
    const text = "<text:p a=\"1\">x</text:p><text:h/><text:span>s</text:span><text:p b='>' >y<text:s/></text:p>";
    assert.deepEqual(contents(text, "text:(?:p|h)"), [
      ["text:p", "x"],
      ["text:h", ""],
      ["text:p", "y<text:s/>"],
    ]);
    const [first] = xmlElements(text, "text:p");
    assert.deepEqual(first, { name: "text:p", attributes: ' a="1"', start: 0, end: 24, contentStart: 14, contentEnd: 15 });
  });

  it("matches the whole name, and skips an element's content once found", () => {
    assert.deepEqual(contents("<text:page-number>1</text:page-number><text:pp>2</text:pp>", "text:p"), []);
    assert.deepEqual(contents("<a>1<a>2</a>3</a>", "a"), [["a", "1<a>2"]]);
  });

  it("leaves out an element never closed, and later ones of its name, but finds others", () => {
    assert.deepEqual(contents("<text:h>x<text:p>y</text:p><text:h>z", "text:(?:p|h)"), [["text:p", "y"]]);
    assert.deepEqual(contents('<b a="1"', "b"), []);
    assert.deepEqual(contents("", "b"), []);
  });

  it("ends an element after its closing tag, whitespace before the tag's > included", () => {
    assert.deepEqual(
      xmlElements("<b>x</b  ><b/>", "b").map(({ end }) => end),
      [10, 14],
    );
  });

  it("does not take an attribute value holding `<` for one, as XML forbids it", () => {
    assert.deepEqual(contents('<b a="<">x</b><b>y</b>', "b"), [["b", "y"]]);
  });

  it("stays linear over openers that never close", () => {
    const REPEATS = 200_000;
    ["<b ", "<b>", '<b a="', "<b a='1'"].forEach((unit) => assert.deepEqual(xmlElements(unit.repeat(REPEATS), "b"), []));
  });

  // A search for each name's closing tag from each opener reads the rest of the text once per opener; one pass
  // over the closing tags, then searches that each start where the last ended, read it a few times in all.
  it("stays linear over openers of many different names that never close", () => {
    const NAMES = 100_000;
    const text = `${Array.from({ length: NAMES }, (_, index) => `<p${index}:style style:family="table">`).join("")}<s:style></s:style>`;
    const { meter } = workBudget(READS_PER_CHARACTER * text.length);
    assert.equal(xmlElements(text, String.raw`(?:[\w.-]+:)?style`, meter).length, 1);
  });

  it("passes each closing tag of a name once in all, however many elements of that name there are", () => {
    const ELEMENTS = 50_000;
    const text = "<b>x</b>".repeat(ELEMENTS);
    const { meter } = workBudget(READS_PER_CHARACTER * text.length);
    assert.equal(xmlElements(text, "b", meter).length, ELEMENTS);
  });

  it("reads each generated text a few times at most, elements closed, nested or not", () => {
    const PIECES = ["<b>", "</b>", "<b/>", "<c>", "</c>", "<b a='1'>", "<b ", "</b ", "x", "<", ">"];
    const TEXTS = 2000;
    const MAX_PIECES = 30;
    generatedTexts(SEED, PIECES, TEXTS, MAX_PIECES).forEach((text) => {
      const { meter } = workBudget(READS_PER_CHARACTER * text.length + 1);
      xmlElements(text, "b|c", meter);
    });
  });
});

describe("elementsOf: elements of a package part by name, under any namespace prefix", () => {
  it("drops comments, CDATA sections and processing instructions, so nothing inside them is an element", () => {
    const xml = `<?xml version="1.0"?><w><!-- <c r="A1"/> --><t><![CDATA[<c r="B1"/>]]></t><?pi <c r="C1"/>?><c r="D1"/></w>`;
    assert.deepEqual(elementsOf(plainXmlMarkup(xml), "c"), [{ attributes: ' r="D1"', content: "" }]);
  });

  it("reads a quoted attribute value holding > or / whole, in either quote", () => {
    const xml = `<w><c a="x>y" b='p/>q'>v</c></w>`;
    assert.deepEqual(elementsOf(plainXmlMarkup(xml), "c"), [{ attributes: ` a="x>y" b='p/>q'`, content: "v" }]);
  });

  it("matches the name exactly, with any namespace prefix, and skips an element left unclosed", () => {
    const xml = `<w><x:c r="A1"/><c:metadata/><cx/><cols/><c r="B1">`;
    assert.deepEqual(
      elementsOf(plainXmlMarkup(xml), "c").map(({ attributes }) => attributes),
      [' r="A1"'],
    );
  });

  it('takes a namespace prefix holding "-", "." or letters beyond ASCII', () => {
    const xml = `<w><x-foo:c r="A1"/><a.b:c r="B1"/><é:c r="C1"/></w>`;
    assert.deepEqual(
      elementsOf(plainXmlMarkup(xml), "c").map(({ attributes }) => attributes),
      [' r="A1"', ' r="B1"', ' r="C1"'],
    );
  });

  it("gives an element's content up to its own end tag, an end tag spaced before > included", () => {
    assert.deepEqual(elementsOf(`<row r="1"><c r="A1"><v>1</v></c ></row>`, "row"), [{ attributes: ' r="1"', content: '<c r="A1"><v>1</v></c >' }]);
  });
});

describe("xmlElements and elementsOf with a most-matches limit", () => {
  // Elements closed, nested, self-closed, prefixed, never closed, stray closings and lookalike names, mixed.
  const PIECES = ["<b>", "</b>", "<b/>", "<c>", "</c>", "<x:b>", "</x:b>", "<b a='1'>", "<b a='>'>", "<b ", "</b  >", "x", "<", ">", "<c/>", "<bb>", "</bb>"];
  const NAMES = ["b", "c", "b|c", `${PREFIX}b`, "[A-Za-z][\\w.:-]*"];
  const MOSTS = [0, 1, 2, 3, 5];
  const TEXTS = 3000;
  const MAX_PIECES = 40;

  it("finds the first elements the unlimited scan finds, and no others", () => {
    generatedTexts(SEED, PIECES, TEXTS, MAX_PIECES).forEach((text, index) => {
      const names = NAMES[index % NAMES.length] ?? "b";
      const whole = xmlElements(text, names);
      MOSTS.forEach((most) => assert.deepEqual(xmlElements(text, names, unmetered, most), whole.slice(0, most), `${text} ${names} ${most}`));
      const local = names === `${PREFIX}b` ? "b" : "c";
      const all = elementsOf(text, local);
      MOSTS.forEach((most) => assert.deepEqual(elementsUpTo(text, local, most), all.slice(0, most)));
      assert.deepEqual(firstElementOf(text, local), all[0]);
    });
  });

  it("reads no further than the elements it keeps", () => {
    const ELEMENTS = 50_000;
    const KEPT = 10;
    ["<b>x</b>", "<b/>", "<b><b/></b>"].forEach((unit) => {
      const text = unit.repeat(ELEMENTS);
      const { meter } = workBudget(READS_PER_CHARACTER * (KEPT + 1) * unit.length);
      assert.equal(xmlElements(text, "b", meter, KEPT).length, KEPT);
      assert.throws(() => xmlElements(text, "b", workBudget(READS_PER_CHARACTER * (KEPT + 1) * unit.length).meter));
    });
  });
});
