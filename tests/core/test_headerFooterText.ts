import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { printsHeaderText } from "../../src/core/headerFooterText.js";
import { pick, seededRandom } from "../engine/seededRandom.ts";

const LAYOUT = ["&L", "&C", "&R", "&B", "&I", "&U", "&E", "&S", "&X", "&Y", "&KFF0000", "&K01+050", '&"Arial,Bold"', "&12", " "];
const PRINTED = ["&P", "&N", "&D", "&T", "&F", "&A", "&Z", "&G", "&&", "x", "&l", "&K12", "&"];
const TRIALS = 300;
const MAX_PARTS = 6;
const PRINTED_SHARE = 0.5;

describe("printsHeaderText", () => {
  it("prints text and fields", () => {
    ["Report", "&CPage &P of &N", "&R&D", "&&", "&L&BTitle", "&K12", "&"].forEach((written) => assert.equal(printsHeaderText(written), true, written));
  });

  it("prints nothing for codes that only place or style text, or for nothing", () => {
    ["", "   ", "&C", "&L&C&R", '&"Arial,Bold"&12&KFF0000&B', "&K01-020&U "].forEach((written) => assert.equal(printsHeaderText(written), false, written));
  });

  it("over generated headers, prints exactly when one part prints", () => {
    const seed = Number(process.env["HEADER_TEXT_SEED"] ?? Date.now() % 100_000);
    console.log(`header text seed ${seed}`);
    const random = seededRandom(seed);
    Array.from({ length: TRIALS }, () => {
      const layout = Array.from({ length: Math.floor(random() * MAX_PARTS) }, () => pick(random, LAYOUT));
      const printed = random() < PRINTED_SHARE ? [pick(random, PRINTED)] : [];
      const at = Math.floor(random() * (layout.length + 1));
      const written = [...layout.slice(0, at), ...printed, ...layout.slice(at)].join("");
      assert.equal(printsHeaderText(written), printed.length > 0, `seed ${seed}: ${JSON.stringify(written)}`);
    });
  });
});
