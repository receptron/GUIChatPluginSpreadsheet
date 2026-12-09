// Scenarios in the Excel download and back: the `<scenarios>` element Excel saves in a worksheet.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "../../src/engine/functions/index.js";
import { scenariosXml, withScenariosXml } from "../../src/vue/xlsxScenarios.js";
import { readScenarios } from "../../src/core/scenarios.js";
import { scenariosInSheetXml } from "../../src/core/xlsxScenarioImport.js";
import { downloadedAndOpened } from "./xlsxReopened.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const SCENARIOS = [
  { name: "Low & slow", values: { B2: 0.04, B3: 360 }, comment: 'say "hi"' },
  { name: "Text", values: { B4: "<x>", B5: true, B6: false } },
];
const read = readScenarios(SCENARIOS).scenarios;
const FIRST_PRINTABLE = 0x20;

describe("scenariosXml", () => {
  it("writes each scenario as Excel saves it, its text escaped", () => {
    assert.equal(
      scenariosXml(read),
      '<scenarios current="0" show="0">' +
        '<scenario name="Low &amp; slow" count="2" comment="say &quot;hi&quot;"><inputCells r="B2" val="0.04"/><inputCells r="B3" val="360"/></scenario>' +
        '<scenario name="Text" count="3"><inputCells r="B4" val="&lt;x&gt;"/><inputCells r="B5" val="TRUE"/><inputCells r="B6" val="FALSE"/></scenario>' +
        "</scenarios>",
    );
    assert.equal(scenariosXml([]), "");
  });

  it("goes after the cells and any protection, and nowhere without cells", () => {
    const element = scenariosXml(read);
    assert.equal(withScenariosXml("<sheetData></sheetData><mergeCells/>", read), `<sheetData></sheetData>${element}<mergeCells/>`);
    assert.equal(
      withScenariosXml('<sheetData/><sheetProtection sheet="1"/><pageMargins/>', read),
      `<sheetData/><sheetProtection sheet="1"/>${element}<pageMargins/>`,
    );
    assert.equal(withScenariosXml("<worksheet/>", read), "<worksheet/>");
    assert.equal(withScenariosXml("<sheetData/>", []), "<sheetData/>");
  });
});

describe("scenariosInSheetXml", () => {
  it("reads back what is written: numbers, logicals and text", () => {
    assert.deepEqual(scenariosInSheetXml(`<sheetData/>${scenariosXml(read)}`), [
      { name: "Low & slow", values: { B2: 0.04, B3: 360 }, comment: 'say "hi"' },
      { name: "Text", values: { B4: "<x>", B5: true, B6: false } },
    ]);
  });

  it("reads Excel's own form, prefixes and attributes it does not use included, and nothing from a sheet without", () => {
    const excel =
      '<x:scenarios current="0" show="0" sqref="B2"><x:scenario name="A" locked="1" count="1" user="me" comment="">' +
      '<x:inputCells r="B2" val="1E3" numFmtId="2"/></x:scenario><x:scenario name="Empty" count="0"/></x:scenarios>';
    assert.deepEqual(scenariosInSheetXml(excel), [
      { name: "A", values: { B2: 1000 } },
      { name: "Empty", values: {} },
    ]);
    assert.deepEqual(scenariosInSheetXml("<sheetData/>"), []);
  });
});

describe("scenarios downloaded and opened again", () => {
  it("are the same scenarios", async () => {
    const sheets: SpreadsheetSheet[] = [
      {
        name: "Model",
        data: [
          ["Loan", 1],
          ["Rate", 0.05],
        ],
        scenarios: SCENARIOS,
      },
      { name: "Plain", data: [[1]] },
    ];
    const reopened = await downloadedAndOpened(sheets);
    assert.deepEqual(
      reopened.map((sheet) => sheet.scenarios),
      [SCENARIOS, undefined],
    );
  });

  it("keeps characters XML cannot hold, and line breaks, writing none of them raw", async () => {
    const odd = [{ name: "bad\u0001 'q'", values: { A1: "x\u0002\ty", A2: "two\nlines\r" }, comment: "c\u0003\uFFFE" }];
    const xml = scenariosXml(readScenarios(odd).scenarios);
    assert.deepEqual(
      [...xml].filter((char) => (char.codePointAt(0) ?? 0) < FIRST_PRINTABLE || char === "\uFFFE"),
      [],
    );
    const reopened = await downloadedAndOpened([{ name: "S", data: [[1], [2]], scenarios: odd }]);
    assert.deepEqual(reopened[0]?.scenarios, odd);
  });
});
