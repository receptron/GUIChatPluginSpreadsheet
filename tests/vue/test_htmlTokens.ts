// The generated check prints its seed; rerun one with HTML_TOKENS_SEED=<seed>.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { htmlTokens } from "../../src/vue/htmlTokens.ts";
import { pick, seededRandom } from "../engine/seededRandom.ts";

// The pattern the tokenizer replaced, kept as its specification: it rescans from each `<` that fails, so it is run
// here only over short texts.
const REFERENCE = /<!--[\s\S]*?(?:-->|$)|<![^>]*>|<\?[^>]*>|<(\/?)([A-Za-z][^\s/>]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|[^<]+|</g;
const PIECES = ["<", "<", ">", '"', "'", "!", "-", "?", "/", " ", "a", "S", "\t", " ", "=", "<a", "</", "<!--", "-->", "x"];
const MAX_LENGTH = 25;
const TEXTS = 20_000;

interface Read {
  token: string;
  closing: boolean;
  name: string | undefined;
  attributes: string;
  isText: boolean;
}

const referenceTokens = (text: string): Read[] =>
  [...text.matchAll(REFERENCE)].map(([token, closing, name, attributes = ""]) => ({
    token,
    closing: Boolean(closing),
    name,
    attributes,
    isText: name === undefined && (!token.startsWith("<") || token === "<"),
  }));

const tokens = (text: string): Read[] =>
  [...htmlTokens(text)].map(({ start, end, closing, tagName, attributeSource, isText }) => ({
    token: text.slice(start, end),
    closing,
    name: tagName,
    attributes: attributeSource,
    isText,
  }));

describe("htmlTokens", () => {
  it("reads comments, declarations, instructions, tags, text and stray `<`", () => {
    assert.deepEqual(tokens('a<!-- x --><!DOCTYPE html><?pi?><td class="a>b" x=1>t</TD><<b'), [
      { token: "a", closing: false, name: undefined, attributes: "", isText: true },
      { token: "<!-- x -->", closing: false, name: undefined, attributes: "", isText: false },
      { token: "<!DOCTYPE html>", closing: false, name: undefined, attributes: "", isText: false },
      { token: "<?pi?>", closing: false, name: undefined, attributes: "", isText: false },
      { token: '<td class="a>b" x=1>', closing: false, name: "td", attributes: ' class="a>b" x=1', isText: false },
      { token: "t", closing: false, name: undefined, attributes: "", isText: true },
      { token: "</TD>", closing: true, name: "TD", attributes: "", isText: false },
      { token: "<", closing: false, name: undefined, attributes: "", isText: true },
      { token: "<", closing: false, name: undefined, attributes: "", isText: true },
      { token: "b", closing: false, name: undefined, attributes: "", isText: true },
    ]);
    assert.deepEqual(tokens(""), []);
    // A quote in a name that no later quote closes is given back to the name's end, as the pattern backtracks.
    assert.deepEqual(
      ['<style"foo bar">', '<a"b"c d">'].map((tag) => tokens(tag)[0]?.name),
      ["style", 'a"b'],
    );
    assert.deepEqual(tokens("<!-- open"), [{ token: "<!-- open", closing: false, name: undefined, attributes: "", isText: false }]);
  });

  const seed = Number(process.env["HTML_TOKENS_SEED"] ?? Date.now() % 1_000_000);
  it(`gives the reference pattern's tokens on generated texts (seed ${seed})`, () => {
    const random = seededRandom(seed);
    Array.from({ length: TEXTS }, () => Array.from({ length: Math.floor(random() * MAX_LENGTH) }, () => pick(random, PIECES)).join("")).forEach((text) =>
      assert.deepEqual(tokens(text), referenceTokens(text), `seed ${seed}: ${JSON.stringify(text)}`),
    );
  });

  // The time is asserted, as a test's timeout cannot stop code that never yields.
  it("stays linear over tags, declarations, instructions and quotes that never close", () => {
    const REPEATS = 100_000;
    const TIME_LIMIT_MS = 5000;
    const started = performance.now();
    ["<a ", "<!a", "<?a", '<a x="', "<a'", "<a", '<a"', "</a ", "<a "].forEach((unit) => {
      const text = unit.repeat(REPEATS);
      assert.equal([...htmlTokens(text)].at(-1)?.end, text.length, unit);
    });
    assert.ok(performance.now() - started < TIME_LIMIT_MS, `took ${performance.now() - started} ms`);
  });
});
