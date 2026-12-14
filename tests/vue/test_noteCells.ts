import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { NOTE_ATTRIBUTE, noteText, noteTexts, withNoteMarks } from "../../src/vue/noteCells.js";
import { withErrorMarks } from "../../src/vue/errorCells.js";
import { withCellStyles } from "../../src/vue/styledCells.js";
import { cellIdOf, TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";
import type { CellNote } from "../../src/core/cellNotes.js";

const table = (): string =>
  withHeadings(XLSX.utils.sheet_to_html({ A1: { t: "n", v: 1 }, B1: { t: "s", v: "x" }, "!ref": "A1:B2" }, { id: TABLE_ID, editable: false }));

/** The opening tag of the cell `ref` in `html`. */
const tagOf = (html: string, ref: string): string => new RegExp(`<td\\b[^>]*\\bid="${TABLE_ID}-${ref}"[^>]*>`).exec(html)?.[0] ?? "";

const note = (row: number, col: number, text: string, author?: string): CellNote => (author === undefined ? { row, col, text } : { row, col, text, author });

describe("noteText", () => {
  it("puts the author on the first line, as Excel shows a note", () => {
    assert.equal(noteText(note(0, 0, "From the report", "Ana")), "Ana:\nFrom the report");
    assert.equal(noteText(note(0, 0, "From the report")), "From the report");
    assert.equal(noteText(note(0, 0, "From the report", "")), "From the report");
  });
});

describe("withNoteMarks", () => {
  it("marks a noted cell with the attribute and a tooltip, and no other cell", () => {
    const html = withNoteMarks(table(), noteTexts([note(0, 1, "Source: survey")]));
    assert.match(tagOf(html, "B1"), new RegExp(`^<td ${NOTE_ATTRIBUTE}="" .*title="Source: survey">$`));
    assert.doesNotMatch(tagOf(html, "A1"), /data-note|title=/);
    assert.equal(html.match(/data-note/g)?.length, 1);
  });

  it("marks a cell whose value breaks lines, its value kept", () => {
    const broken = withHeadings(XLSX.utils.sheet_to_html(XLSX.utils.aoa_to_sheet([["one\ntwo"]]), { id: TABLE_ID, editable: false }));
    const html = withNoteMarks(broken, noteTexts([note(0, 0, "Source")]));
    assert.ok(html.includes(`<td ${NOTE_ATTRIBUTE}="" data-t="s" data-v="one<br/>two" id="${TABLE_ID}-A1" title="Source">one<br/>two</td>`), html);
  });

  it("does not take a value that ends in title= for the cell's tooltip", () => {
    const titled = withHeadings(XLSX.utils.sheet_to_html(XLSX.utils.aoa_to_sheet([["one\ntitle="]]), { id: TABLE_ID, editable: false }));
    const html = withNoteMarks(titled, noteTexts([note(0, 0, "hello")]));
    assert.ok(html.includes(`<td ${NOTE_ATTRIBUTE}="" data-t="s" data-v="one<br/>title=" id="${TABLE_ID}-A1" title="hello">`), html);
  });

  it("marks a blank cell the table has, and changes nothing for a cell it does not", () => {
    const blank = withNoteMarks(table(), noteTexts([note(1, 0, "Fill in")]));
    assert.match(tagOf(blank, "A2"), /title="Fill in"/);
    assert.equal(withNoteMarks(table(), noteTexts([note(9, 9, "Far away")])), table());
    assert.equal(withNoteMarks(table(), new Map()), table());
  });

  it("escapes the note and keeps a $ in it as written", () => {
    const html = withNoteMarks(table(), noteTexts([note(0, 0, `<b>"$&" & '$1'</b>`)]));
    assert.match(tagOf(html, "A1"), /title="&lt;b&gt;&quot;\$&amp;&quot; &amp; &#39;\$1&#39;&lt;\/b&gt;"/);
  });

  it("puts the note after an error cell's tooltip, keeping its class", () => {
    const withError = withErrorMarks(table(), [{ coord: { row: 0, col: 0 }, title: "#DIV/0!: divide by zero\n=1/0" }]);
    const tag = tagOf(withNoteMarks(withError, noteTexts([note(0, 0, "Check B9", "Ana")])), "A1");
    assert.match(tag, /class="ss-error"/);
    assert.match(tag, /title="#DIV\/0!: divide by zero\n=1\/0\n\nAna:\nCheck B9"/);
    assert.equal(tag.match(/title=/g)?.length, 1);
  });

  it("leaves the cell's id for the style pass that follows", () => {
    const noted = withNoteMarks(table(), noteTexts([note(0, 0, "n")]));
    const styled = withCellStyles(noted, new Map([[cellIdOf({ row: 0, col: 0 }), "font-weight:bold"]]));
    assert.match(tagOf(styled, "A1"), /data-note="".*style="font-weight:bold".*title="n"/);
  });
});
