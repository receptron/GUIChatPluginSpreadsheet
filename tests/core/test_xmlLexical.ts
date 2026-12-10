import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { plainXmlMarkup } from "../../src/core/xmlLexical.js";
import { generatedTexts, workBudget } from "./workBudget.ts";

const SEED = 1383;

describe("plainXmlMarkup", () => {
  it("leaves out each closed comment, markup inside it included", () => {
    assert.equal(plainXmlMarkup("<a>1<!-- </a> --></a>"), "<a>1</a>");
    assert.equal(plainXmlMarkup("x<!---->y<!-- a -- b -->z"), "xyz");
    assert.equal(plainXmlMarkup("<!-- one --><!-- two -->"), "");
  });

  it("leaves out processing instructions, the declaration included", () => {
    assert.equal(plainXmlMarkup('<?xml version="1.0"?><a><?pi <b/> ?>1</a>'), "<a>1</a>");
  });

  it("writes a CDATA section as escaped text, so markup inside it stays text", () => {
    assert.equal(plainXmlMarkup("<p><![CDATA[<text:s/> & >]]></p>"), "<p>&lt;text:s/&gt; &amp; &gt;</p>");
    assert.equal(plainXmlMarkup("<![CDATA[<!-- x -->]]>"), "&lt;!-- x --&gt;");
    assert.equal(plainXmlMarkup("<!-- <![CDATA[ -->x"), "x");
  });

  it("keeps text with no section, or from one never closed onwards, as it is", () => {
    ["", "plain", "<a>-->x</a>", "<a>x<!-- never closed", "<!->", "<? never", "<![CDATA[ never", "]]>?>"].forEach((text) =>
      assert.equal(plainXmlMarkup(text), text),
    );
    assert.equal(plainXmlMarkup("a<!-- b -->c<!-- d<![CDATA[e]]>"), "ac<!-- d<![CDATA[e]]>");
  });

  // Each search starts where the last one ended, so together they read the text once; a search again from each
  // start never closed would read it once per start.
  it("reads the text once, however many section starts never close", () => {
    const REPEATS = 200_000;
    ["<!--", "<?", "<![CDATA["].forEach((start) => {
      const text = start.repeat(REPEATS);
      const { meter, used } = workBudget(text.length);
      assert.equal(plainXmlMarkup(text, meter), text);
      assert.equal(used(), text.length, start);
    });
  });

  it("reads each generated text once, sections closed or not", () => {
    const PIECES = ["<!--", "-->", "<?", "?>", "<![CDATA[", "]]>", "<a>", "x", "<", "-", "?", "]"];
    const TEXTS = 2000;
    const MAX_PIECES = 30;
    generatedTexts(SEED, PIECES, TEXTS, MAX_PIECES).forEach((text) => {
      const { meter, used } = workBudget(text.length);
      plainXmlMarkup(text, meter);
      assert.equal(used(), text.length, text);
    });
  });
});
