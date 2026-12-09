import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withoutXmlComments } from "../../src/core/xmlComments.js";

describe("withoutXmlComments", () => {
  it("leaves out each closed comment, markup inside it included", () => {
    assert.equal(withoutXmlComments("<a>1<!-- </a> --></a>"), "<a>1</a>");
    assert.equal(withoutXmlComments("x<!---->y<!-- a -- b -->z"), "xyz");
    assert.equal(withoutXmlComments("<!-- one --><!-- two -->"), "");
  });

  it("keeps text with no comment, or one never closed, as it is", () => {
    ["", "plain", "<a>-->x</a>", "<a>x<!-- never closed", "<!->"].forEach((text) => assert.equal(withoutXmlComments(text), text));
    assert.equal(withoutXmlComments("a<!-- b -->c<!-- d"), "ac<!-- d");
  });

  it("stays linear over many comment starts that never close", () => {
    const REPEATS = 200_000;
    const TIME_LIMIT_MS = 5_000;
    const text = "<!--".repeat(REPEATS);
    const started = performance.now();
    assert.equal(withoutXmlComments(text), text);
    assert.ok(performance.now() - started < TIME_LIMIT_MS, `took ${performance.now() - started} ms`);
  });
});
