import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { openingTags, xmlElements } from "../../src/core/xmlElements.js";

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

  it("does not take an attribute value holding `<` for one, as XML forbids it", () => {
    assert.deepEqual(contents('<b a="<">x</b><b>y</b>', "b"), [["b", "y"]]);
  });

  it("stays linear over openers that never close", () => {
    const REPEATS = 200_000;
    ["<b ", "<b>", '<b a="', "<b a='1'"].forEach((unit) => assert.deepEqual(xmlElements(unit.repeat(REPEATS), "b"), []));
  });

  // A search for each name's closing tag from each opener takes minutes here; one pass takes well under a second.
  // The time is asserted, as a test's timeout cannot stop code that never yields.
  it("stays linear over openers of many different names that never close", () => {
    const NAMES = 100_000;
    const TIME_LIMIT_MS = 15_000;
    const text = Array.from({ length: NAMES }, (_, index) => `<p${index}:style style:family="table">`).join("");
    const started = performance.now();
    assert.equal(xmlElements(`${text}<s:style></s:style>`, String.raw`(?:[\w.-]+:)?style`).length, 1);
    assert.ok(performance.now() - started < TIME_LIMIT_MS, `took ${performance.now() - started} ms`);
  });
});

describe("openingTags: opening and self-closing tags by name, closed or not", () => {
  it("finds each tag with its attribute text and place, a quoted `>` kept inside the tag", () => {
    const text = '<a x="1>2"><b/><a y=\'>\' /></a><ab z="1"/><x:a>';
    assert.deepEqual(openingTags(text, String.raw`(?:\w+:)?a`), [
      { name: "a", attributes: ' x="1>2"', start: 0 },
      { name: "a", attributes: " y='>'", start: 15 },
      { name: "x:a", attributes: "", start: 41 },
    ]);
  });

  it("leaves out closing tags, and a tag whose attributes are not well formed", () => {
    assert.deepEqual(openingTags('</a><a x=1/><a x="<"/><a x="1"', "a"), []);
    assert.deepEqual(openingTags("", "a"), []);
  });

  it("stays linear over tags that never close", () => {
    const REPEATS = 200_000;
    const TIME_LIMIT_MS = 5000;
    const started = performance.now();
    ["<a ", '<a x="', "<a x='>", '<a x="1" ', " "].forEach((unit) => assert.deepEqual(openingTags(`<a${unit.repeat(REPEATS)}`, "a"), []));
    assert.ok(performance.now() - started < TIME_LIMIT_MS, `took ${performance.now() - started} ms`);
  });
});
