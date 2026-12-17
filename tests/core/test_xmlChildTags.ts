// The elements directly inside an element's content (xmlChildTags.ts): nested ones skipped, malformed markup read
// in one pass, and the cap.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { childTagsUpTo } from "../../src/core/xmlChildTags.js";

const ALL = Number.POSITIVE_INFINITY;
/** Each child read from `content`, as its local name and its attributes written `name="value"`. */
const namesOf = (content: string, limit = ALL): string[] =>
  childTagsUpTo(content, limit).map(({ name, attributes }) => [name, ...[...attributes].map(([key, value]) => `${key}="${value}"`)].join(" "));

describe("childTagsUpTo", () => {
  it("reads each child, self-closed or with content, with its attributes", () => {
    assert.deepEqual(childTagsUpTo('<s v="A"/><n v="2" u=\'x\'></n><m/>', ALL), [
      { name: "s", attributes: new Map([["v", "A"]]) },
      {
        name: "n",
        attributes: new Map([
          ["v", "2"],
          ["u", "x"],
        ]),
      },
      { name: "m", attributes: new Map() },
    ]);
  });

  it("skips the elements nested in a child, however deep and whatever their names", () => {
    assert.deepEqual(namesOf('<s v="A"><tpls c="1"><tpl fld="0" item="0"/></tpls><x v="1"/></s><s v="B"/>'), ['s v="A"', 's v="B"']);
    assert.deepEqual(namesOf("<s><s/><s><s/></s></s><n/>"), ["s", "n"]);
    assert.deepEqual(namesOf("<a><b><c><d/></c></b></a><e/>"), ["a", "e"]);
  });

  it("drops a namespace prefix from a child's and an attribute's name, and reads a value holding > or a quote", () => {
    assert.deepEqual(namesOf('<x:s v="A"><x:x v="0"/></x:s><x:n x:v="2"/>'), ['s v="A"', 'n v="2"']);
    assert.deepEqual(namesOf(`<s v="a>b"/><s v='it"s'/><s v="it's"/>`), ['s v="a>b"', 's v="it"s"', `s v="it's"`]);
  });

  it("keeps each value as written, and the last of two attributes of one local name", () => {
    assert.deepEqual(namesOf('<s v="&amp;lt;" w = "1"/><s v="A" p:v="B"/>'), ['s v="&amp;lt;" w="1"', 's v="B"']);
  });

  it("takes only XML's whitespace as whitespace, so a name may hold U+1680, which JavaScript's \\s matches", () => {
    assert.deepEqual(namesOf('<s v="A" xmlns:p\u1680q="urn:t"/><s\u1680x v="B"></s\u1680x><s\tv="C"\r\n/>'), [
      's v="A" p\u1680q="urn:t"',
      's\u1680x v="B"',
      's v="C"',
    ]);
  });

  it("reads nothing from empty content, text alone or broken tags", () => {
    assert.deepEqual(namesOf(""), []);
    assert.deepEqual(namesOf("text &lt; only"), []);
    assert.deepEqual(namesOf('<s v="A/><<>< s/></>'), []);
  });

  it("closes, at a closing tag, the innermost open element of its name and all left open inside it", () => {
    assert.deepEqual(namesOf('<s v="A"><x v="0"><tpls></s><s v="B"/>'), ['s v="A"', 's v="B"']);
    assert.deepEqual(namesOf("<a><b><a></a><c/></b></a><d/>"), ["a", "d"]);
  });

  it("ignores a closing tag with no open element of its name", () => {
    assert.deepEqual(namesOf('</s><s v="A"></y><x v="0"/></s></n><s v="B"/>'), ['s v="A"', 's v="B"']);
    assert.deepEqual(namesOf('<s v="A"><x></x></x><y/></s><s v="B"/>'), ['s v="A"', 's v="B"']);
  });

  it("reads a child never closed, and nothing after it as a child", () => {
    assert.deepEqual(namesOf('<s v="A"><s v="B"/>'), ['s v="A"']);
    assert.deepEqual(namesOf('<s v="A"/><n v="1">'), ['s v="A"', 'n v="1"']);
  });

  it("reads at most `limit` children, the nested ones not counted", () => {
    assert.deepEqual(namesOf("<a/><b/><c/>", 2), ["a", "b"]);
    assert.deepEqual(namesOf("<a><x/><x/><x/></a><b/><c/>", 2), ["a", "b"]);
    assert.deepEqual(namesOf("<a/>", 0), []);
    assert.deepEqual(namesOf("<a/>", -1), []);
  });

  it("stays linear on many elements left open, or closed without being open", () => {
    const count = 200_000;
    assert.deepEqual(namesOf(`<a>${"<b>".repeat(count)}</a><c/>`), ["a", "c"]);
    assert.deepEqual(namesOf(`<a>${"</b>".repeat(count)}</a><c/>`), ["a", "c"]);
    assert.deepEqual(namesOf(`<a>${"<b>".repeat(count)}${"</z>".repeat(count)}</a><c/>`), ["a", "c"]);
  });

  it("stays linear on a long attribute name holding U+1680", () => {
    const name = "a".repeat(200_000);
    assert.deepEqual(namesOf(`<s v="A" c=">" xmlns:${name}\u1680q="u"/><s v="B"/>`), [`s v="A" c=">" ${name}\u1680q="u"`, 's v="B"']);
  });
});
