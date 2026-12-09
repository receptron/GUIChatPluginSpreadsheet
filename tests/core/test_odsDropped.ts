import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { odsDroppedFeatures } from "../../src/core/odsDropped.js";

const texts =
  (content: string, manifest = ""): ((part: string) => string) =>
  (part) =>
    part === "content.xml" ? content : part === "META-INF/manifest.xml" ? manifest : "";

describe("odsDroppedFeatures: what an .ods holds that is not kept", () => {
  it("finds charts in the manifest, images and macros by their parts", () => {
    const manifest = '<manifest:file-entry manifest:full-path="Object 1/" manifest:media-type="application/vnd.oasis.opendocument.chart"/>';
    const parts = ["content.xml", "Pictures/1000.png", "Basic/Standard/Module1.xml", "Basic/Standard/script-lb.xml"];
    assert.deepEqual(odsDroppedFeatures(parts, texts("", manifest)), ["charts", "images", "macros"]);
  });

  it("does not take a Basic library's index, thumbnails or an empty Pictures folder for content", () => {
    assert.deepEqual(odsDroppedFeatures(["Basic/Standard/script-lb.xml", "Basic/script-lc.xml", "Thumbnails/thumbnail.png", "Pictures/"], texts("")), []);
  });

  it("finds notes, merges, conditional formats, validation, protection, pivots and links in content.xml", () => {
    const content = [
      '<table:table table:name="S" table:protected="true">',
      '<table:table-cell table:number-columns-spanned="2" table:number-rows-spanned="1"><office:annotation><text:p>n</text:p></office:annotation></table:table-cell>',
      '<calcext:conditional-formats/><table:content-validations><table:content-validation table:name="v1"/></table:content-validations>',
      '<table:data-pilot-tables><table:data-pilot-table table:name="p"/></table:data-pilot-tables><table:table-source xlink:href="other.ods"/>',
    ].join("");
    assert.deepEqual(odsDroppedFeatures(["content.xml"], texts(content)), [
      "pivot tables",
      "comments and notes",
      "links to other workbooks",
      "merged cells",
      "conditional formatting",
      "data validation",
      "sheet protection",
    ]);
  });

  it("does not take markup inside a comment for a feature", () => {
    assert.deepEqual(odsDroppedFeatures(["content.xml"], texts('<!-- <table:data-pilot-table/> <style:map style:condition="cell-content()=1"/> -->')), []);
    const chartInComment = '<!-- <manifest:file-entry manifest:full-path="Object 1/" manifest:media-type="application/vnd.oasis.opendocument.chart"/> -->';
    assert.deepEqual(odsDroppedFeatures(["content.xml"], texts("<![CDATA[<table:data-pilot-table/>]]>", chartInComment)), []);
  });

  it("does not take a number format's sections, a one-cell span or an unprotected sheet for features", () => {
    const content = [
      '<number:number-style style:name="N1"><style:map style:condition="value()&gt;=0" style:apply-style-name="N1P0"/></number:number-style>',
      '<table:table table:protected="false"><table:table-cell table:number-columns-spanned="1" table:number-rows-spanned="1"/></table:table>',
    ].join("");
    assert.deepEqual(odsDroppedFeatures(["content.xml"], texts(content)), []);
    const cellStyle = '<style:style style:family="table-cell"><style:map style:condition="cell-content()=1" style:apply-style-name="Good"/></style:style>';
    assert.deepEqual(odsDroppedFeatures(["content.xml"], texts(cellStyle)), ["conditional formatting"]);
    assert.deepEqual(odsDroppedFeatures(["content.xml"], texts('<table:table-cell table:number-rows-spanned="12"/>')), ["merged cells"]);
    const REPEATS = 100_000;
    assert.deepEqual(odsDroppedFeatures(["content.xml"], texts('<style:map a="'.repeat(REPEATS))), []);
  });
});
