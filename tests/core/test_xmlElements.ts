// Finding elements in a package part's XML: only real elements, whatever their attributes' quotes hold.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { elementsOf, markupOf } from "../../src/core/xmlElements.js";

describe("markupOf and elementsOf", () => {
  it("drops comments, CDATA sections and processing instructions, so nothing inside them is an element", () => {
    const xml = `<?xml version="1.0"?><w><!-- <c r="A1"/> --><t><![CDATA[<c r="B1"/>]]></t><?pi <c r="C1"/>?><c r="D1"/></w>`;
    assert.deepEqual(elementsOf(markupOf(xml), "c"), [{ attributes: ' r="D1"', content: "" }]);
  });

  it("strips until nothing is left to strip, so no comment opener survives in malformed text", () => {
    assert.equal(markupOf("<w><!<!---->-- x --><c/></w>"), "<w><c/></w>");
  });

  it("reads a quoted attribute value holding > or / whole, in either quote", () => {
    const xml = `<w><c a="x>y" b='p/>q'>v</c></w>`;
    assert.deepEqual(elementsOf(markupOf(xml), "c"), [{ attributes: ` a="x>y" b='p/>q'`, content: "v" }]);
  });

  it("matches the name exactly, with any namespace prefix, and skips an element left unclosed", () => {
    const xml = `<w><x:c r="A1"/><c:metadata/><cx/><cols/><c r="B1">`;
    assert.deepEqual(
      elementsOf(markupOf(xml), "c").map(({ attributes }) => attributes),
      [' r="A1"'],
    );
  });

  it('takes a namespace prefix holding "-", "." or letters beyond ASCII', () => {
    const xml = `<w><x-foo:c r="A1"/><a.b:c r="B1"/><é:c r="C1"/></w>`;
    assert.deepEqual(
      elementsOf(markupOf(xml), "c").map(({ attributes }) => attributes),
      [' r="A1"', ' r="B1"', ' r="C1"'],
    );
  });

  it("gives an element's content up to its own end tag, an end tag spaced before > included", () => {
    assert.deepEqual(elementsOf(`<row r="1"><c r="A1"><v>1</v></c ></row>`, "row"), [{ attributes: ' r="1"', content: '<c r="A1"><v>1</v></c >' }]);
  });
});
