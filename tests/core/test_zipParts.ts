import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { zipParts } from "../../src/core/zipParts.js";

const encoded = (text: string): Uint8Array => new TextEncoder().encode(text);

describe("zipParts: a zip reader's container as part names and texts", () => {
  it("names each part without the root entry, leaving folders out, and reads its text", () => {
    const container = {
      FullPaths: ["Root Entry/", "Root Entry/content.xml", "Root Entry/Pictures/", "Root Entry/Pictures/a.png", "Root Entry/META-INF/manifest.xml"],
      FileIndex: [{}, { content: encoded("<c/>") }, { content: [] }, { content: [1, 2] }, { content: encoded("<m/>") }],
    };
    const { parts, partText } = zipParts(container);
    assert.deepEqual(parts, ["content.xml", "Pictures/a.png", "META-INF/manifest.xml"]);
    assert.equal(partText("content.xml"), "<c/>");
    assert.equal(partText("missing.xml"), "");
  });

  it("gives no parts for anything that is not a container, and skips malformed entries", () => {
    [null, undefined, 3, "zip", {}, { FullPaths: "x", FileIndex: [] }].forEach((value) => assert.deepEqual(zipParts(value).parts, []));
    const malformed = { FullPaths: [7, "Root Entry/a.xml", "Root Entry/b.xml"], FileIndex: [{ content: encoded("x") }, null, { content: "text" }] };
    assert.deepEqual(zipParts(malformed).parts, []);
  });
});
