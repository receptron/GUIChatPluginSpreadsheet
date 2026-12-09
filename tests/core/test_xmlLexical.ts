import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { decodedXml, plainXmlMarkup, xmlAttributes } from "../../src/core/xmlLexical.js";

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

  it("stays linear over many section starts that never close", () => {
    const REPEATS = 200_000;
    const TIME_LIMIT_MS = 5_000;
    ["<!--", "<?", "<![CDATA["].forEach((start) => {
      const text = start.repeat(REPEATS);
      const started = performance.now();
      assert.equal(plainXmlMarkup(text), text);
      assert.ok(performance.now() - started < TIME_LIMIT_MS, `took ${performance.now() - started} ms`);
    });
  });
});

describe("decodedXml and xmlAttributes", () => {
  it("decodes entity and character references, leaving one that names no character as written", () => {
    assert.equal(decodedXml("&amp;&lt;&gt;&quot;&apos;&#38;&#x26;&#X3C;"), "&<>\"'&&<");
    ["&#x110000;", "&nbsp;", "&#;", "&amp", "plain"].forEach((text) => assert.equal(decodedXml(text), text));
  });

  it("reads attributes by local name in either quotes, spaces around `=` allowed, values decoded", () => {
    assert.deepEqual(
      [...xmlAttributes(' name="In>Out" r:id = \'rId1\' x:a.b-c="&amp;" empty=""')],
      [
        ["name", "In>Out"],
        ["id", "rId1"],
        ["a.b-c", "&"],
        ["empty", ""],
      ],
    );
    assert.deepEqual([...xmlAttributes("")], []);
    assert.deepEqual([...xmlAttributes(' unquoted=1 half="x')], []);
  });
});
