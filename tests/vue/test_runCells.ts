import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { indexToColumn } from "agentcalc/internal/parser";
import { cellRuns, fittingRuns, htmlText, withRunText } from "../../src/vue/runCells.js";
import { runCss } from "../../src/vue/cellStyleCss.js";
import { cellStyles, runOverlayAt } from "../../src/vue/styledCells.js";
import { inlineStringXml, MAX_WORKSHEET_XML_CHARACTERS, sheetRunsXml, withRunsXml } from "../../src/vue/xlsxRuns.js";
import { TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";
import { withStyleOf } from "../../src/vue/editorFields.js";
import { cellStrikes, withStruckText } from "../../src/vue/struckCells.js";
import type { RuleLook } from "../../src/core/conditionalLooks.js";

const NOTE = {
  v: 'Note: <check> & "Q3"',
  runs: [
    { t: "Note: ", s: { bold: true } },
    { t: '<check> & "Q3"', s: { color: "red", font: "Georgia" } },
  ],
};

/** A table rendered as the card renders it, from cell values. */
const tableOf = (rows: unknown[][]): string => withHeadings(XLSX.utils.sheet_to_html(XLSX.utils.aoa_to_sheet(rows), { id: TABLE_ID, editable: false }));

describe("htmlText", () => {
  it("escapes as SheetJS's sheet_to_html does", () => {
    const text = "a & <b>\nc'\" d  e";
    assert.equal(htmlText(text), "a &amp; &lt;b&gt;<br/>c&apos;&quot; d  e");
    assert.ok(tableOf([[text]]).includes(`>${htmlText(text)}</td>`));
    assert.equal(htmlText(""), "");
  });

  it("writes a control character as SheetJS's hex reference", () => {
    ["a\tb", "a\r\nb", "\u0001x\u001f"].forEach((text) => assert.ok(tableOf([[text]]).includes(`>${htmlText(text)}</td>`), JSON.stringify(text)));
    assert.equal(htmlText("a\tb"), "a&#x0009;b");
  });
});

describe("runCss", () => {
  it("sets each font part a run gives, on or off, over the cell's", () => {
    assert.equal(runCss({ bold: true }, null), "font-weight:700");
    assert.equal(runCss({ bold: false, italic: false }, { bold: true, italic: true }), "font-weight:400;font-style:normal");
    assert.equal(
      runCss({ color: "red", font: "Georgia", size: 9 }, null),
      "color:var(--ss-colour-red);font-family:'Georgia',ui-sans-serif,system-ui,sans-serif;font-size:9pt;line-height:min(1.2em,var(--ss-row-room,1.2em))",
    );
    assert.equal(runCss({ color: "red" }, { fill: "#000000" }), "color:#ff0000");
  });

  it("draws the lines the run and its cell give together, which the cell itself leaves to its runs", () => {
    assert.equal(runCss({}, { underline: "single" }), "text-decoration-line:underline");
    assert.equal(runCss({ underline: "none", strike: true }, { underline: "double" }), "text-decoration-line:line-through");
    assert.equal(runCss({ underline: "double" }, null), "text-decoration-line:underline;text-decoration-style:double");
    assert.equal(runCss({}, null), "");
    const stored = [
      [
        { ...NOTE, s: { underline: "single", bold: true } },
        { v: "x", s: { underline: "single" } },
      ],
    ];
    const styles = cellStyles({ stored, values: [], spills: [], drawnAsRuns: cellRuns(stored) });
    assert.equal(styles.get(`${TABLE_ID}-A1`), "font-weight:700");
    assert.equal(styles.get(`${TABLE_ID}-B1`), "text-decoration-line:underline");
  });
});

const MANY_EMPTY_RUNS = 10_000;
const MANY_ROOM_CELLS = 40;
const ROOM_STEP = 30;

describe("cellRuns and withRunText", () => {
  it("draws runs while the budget has room for their spans, then the cells' plain text", () => {
    const long = { v: "abc", runs: [{ t: "a", s: { bold: true } }, { t: "bc" }] };
    const short = { v: "x", runs: [{ t: "x", s: { italic: true } }] };
    const sizeOf = (cell: unknown): number => [...cellRuns([[cell]]).values()].reduce((sum, drawn) => sum + drawn.html.length, 0);
    const budget = { left: sizeOf(long) * 2 + sizeOf(short) - 1 };
    const drawn = cellRuns([[long, long, long, short]], undefined, budget);
    assert.equal(drawn.size, 2, "the third does not fit, and closes the budget for the fourth");
    assert.equal(budget.left, 0);
    assert.equal(cellRuns([[long, short]], undefined, { left: sizeOf(long) + sizeOf(short) }).size, 2, "spans that fill it exactly are drawn");
    assert.equal(cellRuns([[long]], undefined, { left: 0 }).size, 0);
    const read = { count: 0 };
    const watched = Object.defineProperty({ v: "x" }, "runs", { enumerable: true, get: () => ((read.count += 1), [{ t: "x" }]) });
    cellRuns([[long, long, long, watched]], undefined, { left: sizeOf(long) * 2 });
    assert.equal(read.count, 0, "a closed budget reads no further cell's runs");
    const emptyRuns = { v: "x", s: { underline: "double", strike: true }, runs: [{ t: "x" }, ...Array.from({ length: MANY_EMPTY_RUNS }, () => ({ t: "" }))] };
    const many = { left: sizeOf(long) };
    assert.equal(cellRuns([[emptyRuns]], undefined, many).size, 0, "spans past the room are not drawn");
    assert.equal(many.left, 0);
    const underlined = [[{ ...long, s: { underline: "single" } }]];
    const tdStyle = (left: number) =>
      [...cellStyles({ stored: underlined, values: [], spills: [], drawnAsRuns: cellRuns(underlined, undefined, { left }) }).values()].join("");
    assert.match(tdStyle(0), /underline/, "a cell not drawn as runs keeps its own underline");
    assert.doesNotMatch(tdStyle(Number.POSITIVE_INFINITY), /underline/);
  });

  it("draws a rich text cell as one span per run", () => {
    const html = withRunText(tableOf([[NOTE.v, "plain"]]), cellRuns([[NOTE, { v: "plain" }]]));
    assert.ok(
      html.includes(
        `<span style="font-weight:700">Note: </span><span style="color:var(--ss-colour-red);font-family:'Georgia',ui-sans-serif,system-ui,sans-serif">&lt;check&gt; &amp; &quot;Q3&quot;</span></td>`,
      ),
    );
    assert.ok(html.includes(">plain</td>"));
    assert.equal(cellRuns([[NOTE]]).size, 1);
  });

  it("loses its runs when the card's editor writes a new value, which keeps only the style", () => {
    assert.deepEqual(withStyleOf({ ...NOTE, s: { bold: true } }, { v: "typed" }), { v: "typed", s: { bold: true } });
  });

  it("draws a run in the cell's own font as a bare span", () => {
    const cell = { v: "ab", runs: [{ t: "a" }, { t: "b", s: { italic: true } }] };
    assert.ok(withRunText(tableOf([["ab"]]), cellRuns([[cell]])).includes('<span>a</span><span style="font-style:italic">b</span></td>'));
  });

  it("strikes a run under a double underline on a span inside it, and leaves the cell's own strike to its runs", () => {
    const cell = { v: "ab", s: { underline: "double", strike: true }, runs: [{ t: "a" }, { t: "b", s: { strike: false } }] };
    const html = withRunText(tableOf([["ab"]]), cellRuns([[cell]]));
    assert.ok(
      html.includes(
        '<span style="text-decoration-line:underline;text-decoration-style:double"><span class="ss-struck" style="text-decoration-line:line-through;text-decoration-style:solid">a</span></span><span style="text-decoration-line:underline;text-decoration-style:double">b</span></td>',
      ),
    );
    const single = { v: "ab", runs: [{ t: "a", s: { underline: "single", strike: true } }, { t: "b" }] };
    assert.ok(!withRunText(tableOf([["ab"]]), cellRuns([[single]])).includes("ss-struck"));
    assert.equal(cellStrikes([[cell]], cellRuns([[cell]])).size, 0);
    assert.equal(cellStrikes([[cell]]).size, 1);
  });

  it("leaves a cell plain whose shown text is not its runs' text, and a sheet without runs as rendered", () => {
    const html = tableOf([["Shown otherwise"]]);
    assert.equal(withRunText(html, cellRuns([[{ v: "abc", runs: [{ t: "ab" }, { t: "c" }] }]])), html);
    const typedOver = { v: "typed", runs: NOTE.runs };
    assert.equal(withRunText(tableOf([["typed"]]), cellRuns([[typedOver]])), tableOf([["typed"]]));
    assert.equal(cellRuns([[typedOver]]).size, 0);
    assert.equal(withRunText(html, new Map()), html);
    assert.equal(withRunText(tableOf([["x"]]), new Map([[`${TABLE_ID}-A1`, { text: "y", html: "<span>y</span>" }]])), tableOf([["x"]]));
    assert.equal(cellRuns([[null, "x", 5, { v: "x" }]]).size, 0);
  });
});

describe("cellRuns under a conditional format or a format colour", () => {
  const cell = {
    v: "ab",
    runs: [
      { t: "a", s: { color: "blue", bold: false } },
      { t: "b", s: { italic: true } },
    ],
  };
  const overlaid = (sheet: { stored: unknown[][]; values?: unknown[][]; looks?: Map<string, RuleLook> }): string =>
    withRunText(
      tableOf([["ab"]]),
      cellRuns(sheet.stored, (row, col) => runOverlayAt({ spills: [], values: [], ...sheet }, row, col)),
    );

  it("draws the rule's colour, weight and slant over every run, as over the cell's own style", () => {
    const looks = new Map<string, RuleLook>([["0,0", { style: { color: "red", bold: true } }]]);
    assert.ok(
      overlaid({ stored: [[cell]], looks }).includes(
        '<span style="color:var(--ss-colour-red);font-weight:700">a</span><span style="color:var(--ss-colour-red);font-weight:700;font-style:italic">b</span></td>',
      ),
    );
    assert.ok(
      overlaid({ stored: [[cell]], looks: new Map([["1,0", { style: { color: "red" } }]]) }).includes(
        '<span style="color:var(--ss-colour-blue);font-weight:400">a</span>',
      ),
    );
  });

  it("draws a rule's fill under the runs' colours, as the cell's own fill", () => {
    const looks = new Map<string, RuleLook>([["0,0", { style: { fill: "white", color: "black" } }]]);
    assert.ok(overlaid({ stored: [[cell]], looks }).includes('<span style="color:#000000;font-weight:400">a</span>'));
  });

  it("draws the number format's colour over the runs', and a rule's colour over both", () => {
    const formatted = { ...cell, f: "0;0;0;[Blue]@" };
    assert.ok(
      overlaid({ stored: [[formatted]], values: [["ab"]] }).includes(
        '<span style="color:var(--ss-colour-blue);font-weight:400">a</span><span style="color:var(--ss-colour-blue);font-style:italic">b</span>',
      ),
    );
    const looks = new Map<string, RuleLook>([["0,0", { style: { color: "red" } }]]);
    assert.ok(overlaid({ stored: [[formatted]], values: [["ab"]], looks }).includes('<span style="color:var(--ss-colour-red);font-style:italic">b</span>'));
  });
});

describe("fittingRuns", () => {
  it("keeps the cells whose rendered text is their runs' text, so a cell shown otherwise keeps its own lines", () => {
    const struck = { v: "ab", s: { underline: "double", strike: true }, runs: [{ t: "a" }, { t: "b", s: { bold: true } }] };
    const stored = [[struck, NOTE]];
    const shown = fittingRuns(tableOf([["a-b", NOTE.v]]), cellRuns(stored));
    assert.deepEqual([...shown.keys()], [`${TABLE_ID}-B1`]);
    const styles = cellStyles({ stored, values: [], spills: [], drawnAsRuns: shown });
    assert.equal(styles.get(`${TABLE_ID}-A1`), "text-decoration-line:underline;text-decoration-style:double");
    assert.equal(cellStrikes(stored, shown).size, 1);
    assert.equal(fittingRuns(tableOf([["ab", NOTE.v]]), cellRuns(stored)).size, 2);
  });

  it("finds a cell whose text runs over lines, which SheetJS writes into its data-v as <br/>", () => {
    const lines = { v: "a\nb", runs: [{ t: "a\n", s: { bold: true } }, { t: "b" }] };
    assert.equal(fittingRuns(tableOf([[lines.v]]), cellRuns([[lines]])).size, 1);
    assert.ok(withRunText(tableOf([[lines.v]]), cellRuns([[lines]])).includes('<span style="font-weight:700">a<br/></span><span>b</span></td>'));
    const struck = { v: "a\nb", s: { underline: "double", strike: true } };
    assert.ok(withStruckText(tableOf([[struck.v]]), cellStrikes([[struck]])).includes('<span class="ss-struck"'));
  });

  it("draws a cell plain whose runs split a character, which no two spans draw whole", () => {
    const split = { v: "\ud83d\ude00", runs: [{ t: "\ud83d", s: { bold: true } }, { t: "\ude00" }] };
    assert.equal(cellRuns([[split]]).size, 0);
    assert.equal(withRunText(tableOf([[split.v]]), cellRuns([[split]])), tableOf([[split.v]]));
  });

  it("gives none for a sheet without runs or a table without their cells", () => {
    const none = new Map();
    assert.equal(fittingRuns(tableOf([["x"]]), none), none);
    assert.equal(fittingRuns("", cellRuns([[NOTE]])).size, 0);
    assert.equal(fittingRuns(`<td id="${TABLE_ID}-A1" data-sparkline="1">${htmlText(NOTE.v)}</td>`, cellRuns([[NOTE]])).size, 0);
  });
});

describe("the Download's inline strings", () => {
  it("writes each run, with a whole font for one that sets parts, its text escaped and spaces kept", () => {
    assert.equal(
      inlineStringXml([{ t: "a & <b> " }, { t: "c", s: { italic: true } }], { bold: true, font: "Arial", fill: "red" }),
      '<is><r><t xml:space="preserve">a &amp; &lt;b&gt; </t></r><r><rPr><b/><i/><sz val="12"/><color theme="1"/><rFont val="Arial"/></rPr><t xml:space="preserve">c</t></r></is>',
    );
    assert.equal(
      inlineStringXml([{ t: "d", s: { underline: "none", color: "#1f4e79" } }], { underline: "single" }),
      '<is><r><rPr><sz val="12"/><color rgb="FF1F4E79"/><rFont val="Calibri"/><family val="2"/><scheme val="minor"/></rPr><t xml:space="preserve">d</t></r></is>',
    );
    assert.equal(
      inlineStringXml([{ t: "test_x0041_" }, { t: "a\u0001\r\n" }], null),
      '<is><r><t xml:space="preserve">test_x005F_x0041_</t></r><r><t xml:space="preserve">a_x0001__x000D_\n</t></r></is>',
    );
  });

  it("rewrites only the rich text cells, keeping their format", () => {
    const runs = sheetRunsXml([
      [{ v: "ab", runs: [{ t: "a" }, { t: "b" }] }, { v: "plain" }],
      [null, { v: "x", runs: [{ t: "y" }] }],
    ]);
    assert.deepEqual([...runs.keys()], ["A1"]);
    const sheetXml = '<sheetData><row r="1"><c r="A1" t="str" s="3"><v>ab</v></c><c r="B1" t="str"><v>plain</v></c></row></sheetData>';
    assert.equal(
      withRunsXml(sheetXml, runs),
      '<sheetData><row r="1"><c r="A1" s="3" t="inlineStr"><is><r><t xml:space="preserve">a</t></r><r><t xml:space="preserve">b</t></r></is></c><c r="B1" t="str"><v>plain</v></c></row></sheetData>',
    );
    assert.equal(withRunsXml(sheetXml, new Map()), sheetXml);
    assert.equal(sheetRunsXml([]).size, 0);
  });

  it("writes rich text cells in sheet order only while they fit in the worksheet's room, then keeps the rest plain", () => {
    const cells = sheetRunsXml([
      [
        { v: "ab", runs: [{ t: "a" }, { t: "b" }] },
        { v: "c", runs: [{ t: "c" }] },
        { v: "d", runs: [{ t: "d" }] },
      ],
    ]);
    const plain = (ref: string, text: string): string => `<c r="${ref}" t="str"><v>${text}</v></c>`;
    const sheetXml = `<sheetData><row r="1">${plain("A1", "ab")}${plain("B1", "c")}${plain("C1", "d")}</row></sheetData>`;
    const whole = withRunsXml(sheetXml, cells, Number.POSITIVE_INFINITY);
    const added = whole.length - sheetXml.length;
    assert.equal(withRunsXml(sheetXml, cells), whole);
    assert.equal(withRunsXml(sheetXml, cells, added), whole);
    const allButLast = withRunsXml(sheetXml, cells, added - 1);
    assert.ok(allButLast.includes('<c r="B1" t="inlineStr">') && allButLast.includes(plain("C1", "d")));
    const firstAdded = withRunsXml(sheetXml, new Map([...cells].filter(([ref]) => ref === "A1")), Number.POSITIVE_INFINITY).length - sheetXml.length;
    const firstOnly = withRunsXml(sheetXml, cells, firstAdded);
    assert.ok(firstOnly.includes('<c r="A1" t="inlineStr">') && firstOnly.includes(plain("B1", "c")) && firstOnly.includes(plain("C1", "d")));
    assert.equal(withRunsXml(sheetXml, cells, 0), sheetXml);
    assert.equal(withRunsXml(sheetXml, cells, MAX_WORKSHEET_XML_CHARACTERS - sheetXml.length), whole);
  });

  it("writes a cell's inline string only when it fits its room, the same as unbounded when it does", () => {
    const runs = [{ t: "a & <b>" }, { t: "", s: { bold: true } }, { t: "test_x0041_", s: { italic: true } }];
    const full = inlineStringXml(runs, { underline: "single" });
    assert.ok(full !== null);
    Array.from({ length: full.length + ROOM_STEP }, (_, room) => room).forEach((room) => {
      assert.equal(inlineStringXml(runs, { underline: "single" }, room), room < full.length ? null : full, `room ${room}`);
    });
  });

  it("stops reading a cell's runs once they pass its room", () => {
    const fontsRead = { count: 0 };
    const counted = (): { t: string; s: { bold: boolean } } => ({
      t: "",
      get s() {
        fontsRead.count += 1;
        return { bold: true };
      },
    });
    const runs = [...Array.from({ length: MANY_EMPTY_RUNS }, counted), { t: "x" }];
    assert.equal(inlineStringXml(runs, null, ROOM_STEP * ROOM_STEP), null);
    assert.ok(fontsRead.count < MANY_ROOM_CELLS * ROOM_STEP, `${fontsRead.count} fonts read`);
  });

  it("never grows a worksheet past its room, whatever the room", () => {
    const row = Array.from({ length: MANY_ROOM_CELLS }, (_, col) => ({ v: "&".repeat(col), runs: [{ t: "&".repeat(col), s: { bold: true } }] }));
    const cells = sheetRunsXml([row]);
    const sheetXml = `<sheetData><row r="1">${row.map((cell, col) => `<c r="${indexToColumn(col)}1" t="str"><v>${cell.v}</v></c>`).join("")}</row></sheetData>`;
    Array.from({ length: MANY_ROOM_CELLS * ROOM_STEP }, (_, room) => room).forEach((room) => {
      assert.ok(withRunsXml(sheetXml, cells, room).length - sheetXml.length <= room, `room ${room}`);
    });
  });
});
