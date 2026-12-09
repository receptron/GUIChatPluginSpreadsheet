import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { odsCellText } from "../../src/core/odsCellText.js";

describe("odsCellText: a text cell's text as LibreOffice reads it back", () => {
  it("keeps a space written at either end, and space elements as that many spaces", () => {
    assert.equal(odsCellText("<text:p>Hello </text:p>"), "Hello ");
    assert.equal(odsCellText("<text:p><text:s/>World</text:p>"), " World");
    assert.equal(odsCellText('<text:p>a <text:s text:c="3"/>b</text:p>'), "a    b");
    assert.equal(odsCellText("<text:p><text:s/></text:p>"), " ");
  });

  it("reads tabs, line breaks, paragraphs, spans, links and entities", () => {
    assert.equal(odsCellText("<text:p>a<text:tab/>b<text:line-break/>c</text:p><text:p>d</text:p>"), "a\tb\nc\nd");
    assert.equal(odsCellText('<text:p><text:span text:style-name="T1">bold</text:span> &amp; <text:a xlink:href="x">link</text:a></text:p>'), "bold & link");
    assert.equal(odsCellText("<text:p/><text:p>x</text:p>"), "\nx");
    assert.equal(odsCellText("<text:h>title</text:h>"), "title");
  });

  it("collapses written whitespace runs to one space, as markup layout is not text", () => {
    assert.equal(odsCellText("<text:p>a  \n\t b</text:p>"), "a b");
  });

  it("leaves out a note on the cell", () => {
    assert.equal(odsCellText("<office:annotation><dc:creator>me</dc:creator><text:p>note</text:p></office:annotation><text:p>value</text:p>"), "value");
  });

  it("leaves out a comment, a closing tag inside it included, and reads CDATA as text", () => {
    assert.equal(odsCellText("<text:p>a<!-- </text:p> -->b</text:p>"), "ab");
    assert.equal(odsCellText("<text:p><![CDATA[<text:s/> & ]]>x</text:p>"), "<text:s/> & x");
  });

  it("reads a `>` inside a quoted attribute value as part of its tag, and a stray quote in text as text", () => {
    assert.equal(odsCellText(`<text:p><text:span text:title="a>b">x</text:span><text:a xlink:href='?q=>'>y</text:a></text:p>`), "xy");
    assert.equal(odsCellText(`<text:p>say "hi" it's</text:p>`), `say "hi" it's`);
  });

  it("reads markup that never closes at once: a stray `<` as text, an unclosed note or paragraph not taken for one", () => {
    const REPEATS = 100_000;
    assert.equal(odsCellText("<text:p>" + "<office:annotation ".repeat(REPEATS) + "</text:p>").length, 32767);
    assert.equal(odsCellText("<office:annotation>".repeat(REPEATS) + "<text:p>a</text:p>"), "a");
    assert.equal(odsCellText("<text:p>".repeat(REPEATS)), "");
    assert.equal(odsCellText(`<text:p>${'<text:s text:c="32767"/>'.repeat(REPEATS)}</text:p>`), " ".repeat(32767));
  });

  it("answers empty text for no paragraphs, and caps a malformed space count", () => {
    assert.equal(odsCellText(""), "");
    assert.equal(odsCellText("plain text outside a paragraph"), "");
    assert.equal(odsCellText('<text:p><text:s text:c="999999999"/></text:p>').length, 32767);
    assert.equal(odsCellText('<text:p>a<text:s text:c="0"/>b</text:p>'), "a b");
    assert.equal(odsCellText('<text:p>a<text:s text:c="x"/>b</text:p>'), "a b");
    assert.equal(odsCellText("<text:p>a < b<text:tab/>c > d &lt;e&gt;</text:p>"), "a < b\tc > d <e>");
  });
});
