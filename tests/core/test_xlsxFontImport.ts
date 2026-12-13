import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fontOf } from "../../src/core/xlsxFontImport.js";

describe("fontOf", () => {
  it("reads a font's parts the same with or without a namespace prefix", () => {
    const plain = fontOf('<font><name val="Arial"/><u/><strike/><sz val="12"/></font>');
    const prefixed = fontOf('<x:font><x:name val="Arial"/><x:u/><x:strike/><x:sz val="12"/></x:font>');
    assert.deepEqual(prefixed, plain);
    assert.equal(plain.more, false);
    assert.deepEqual(plain.style, { underline: "single", strike: true });
  });

  it("still tells a prefixed part a style does not draw", () => {
    assert.equal(fontOf('<x:font><x:vertAlign val="superscript"/></x:font>').more, true);
    assert.equal(fontOf('<x:font><x:vertAlign val="baseline"/></x:font>').more, false);
  });

  it("reads a face name's coded characters (ST_Xstring) before keeping it", () => {
    assert.deepEqual(fontOf('<font><name val="Ari_x0061_l"/></font>').kept, { font: "Arial" });
    assert.deepEqual(fontOf('<font><name val="Ari_x0061_l"/></font>').face, { name: "arial" });
  });

  it("keeps no face whose name holds a coded character once read, which a written name could not say as is", () => {
    assert.deepEqual(fontOf('<font><name val="Test_x005F_x0041_"/></font>').kept, {});
    assert.deepEqual(fontOf('<font><name val="Test_x005F_x0041_"/></font>').face, { name: "test_x0041_" });
  });
});
