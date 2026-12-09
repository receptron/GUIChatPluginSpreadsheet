import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { readValidations } from "../../src/core/dataValidation.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { validationXml, withValidationsXml } from "../../src/vue/xlsxValidations.js";
import { rewrittenPackage } from "../../src/vue/xlsxPackage.js";

const SHEET = '<worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData><ignoredErrors><ignoredError sqref="A1"/></ignoredErrors></worksheet>';

function ruleXml(raw: unknown): string | null {
  const { validations, problems } = readValidations([raw], 10);
  assert.deepEqual(problems, []);
  const rule = validations[0];
  if (!rule) throw new Error("no rule read");
  return validationXml(rule);
}

describe("validationXml", () => {
  it("writes each rule type with Excel's type, operator, error style and messages", () => {
    assert.equal(
      ruleXml({ range: "B2:B9", type: "list", values: ["Low", "Base", 3], message: "Pick a <case>", error: "Not a case" }),
      '<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" error="Not a case" prompt="Pick a &lt;case&gt;" sqref="B2:B9"><formula1>&quot;Low,Base,3&quot;</formula1></dataValidation>',
    );
    assert.equal(
      ruleXml({ range: "C2", type: "list", source: "Lists!$A$1:$A$3", allowBlank: false }),
      '<dataValidation type="list" showInputMessage="1" showErrorMessage="1" sqref="C2"><formula1>Lists!$A$1:$A$3</formula1></dataValidation>',
    );
    assert.equal(
      ruleXml({ range: "D2:D4", type: "checkbox", reject: false }),
      '<dataValidation type="list" errorStyle="warning" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="D2:D4"><formula1>&quot;TRUE,FALSE&quot;</formula1></dataValidation>',
    );
    assert.equal(
      ruleXml({ range: "E2", type: "decimal", value: 0, value2: "=$F$1" }),
      '<dataValidation type="decimal" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="E2"><formula1>0</formula1><formula2>$F$1</formula2></dataValidation>',
    );
    assert.equal(
      ruleXml({ range: "E3", type: "wholeNumber", operator: ">=", value: 1 }),
      '<dataValidation type="whole" operator="greaterThanOrEqual" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="E3"><formula1>1</formula1></dataValidation>',
    );
    assert.match(ruleXml({ range: "E4", type: "textLength", operator: "notBetween", value: 1, value2: 3 }) ?? "", /type="textLength" operator="notBetween"/);
    assert.match(
      ruleXml({ range: "E5", type: "date", operator: "<", value: "=DATE(2025,1,1)" }) ?? "",
      /operator="lessThan".*<formula1>DATE\(2025,1,1\)<\/formula1>/,
    );
    assert.match(ruleXml({ range: "F2:F9", type: "custom", formula: "=F2<=G2" }) ?? "", /type="custom".*<formula1>F2&lt;=G2<\/formula1>/);
  });

  it("leaves out a rule Excel could not read", () => {
    assert.equal(ruleXml({ range: "B2", type: "list", values: ["a,b"] }), null);
    assert.equal(ruleXml({ range: "B2", type: "list", values: ['say "hi"'] }), null);
    assert.equal(ruleXml({ range: "B2", type: "list", values: ["x".repeat(256)] }), null);
    assert.notEqual(ruleXml({ range: "B2", type: "list", values: ["x".repeat(255)] }), null);
    assert.equal(ruleXml({ range: "B2", type: "custom", formula: "=LAMBDA(x,x)(1)" }), null);
    assert.equal(ruleXml({ range: "B2", type: "decimal", value: 0, value2: "=SUM(" }), null);
  });
});

const rulesOf = (raw: unknown[]) => readValidations(raw, 10).validations;

describe("withValidationsXml", () => {
  it("writes the rules it can, counted, before the parts CT_Worksheet puts after them", () => {
    const sheet = withValidationsXml(
      SHEET,
      rulesOf([
        { range: "A1", type: "checkbox" },
        { range: "B1", type: "list", values: ["a,b"] },
        { range: "C1", type: "custom", formula: "C1>0" },
      ]),
    );
    assert.match(sheet, /<\/sheetData><dataValidations count="2"><dataValidation type="list"[^>]*sqref="A1">.*sqref="C1">.*<\/dataValidations><ignoredErrors>/);
  });

  it("goes at the end of a sheet with nothing after it, and changes nothing without a rule it can write", () => {
    assert.match(
      withValidationsXml("<worksheet></worksheet>", rulesOf([{ range: "A1", type: "checkbox" }])),
      /^<worksheet><dataValidations count="1">.*<\/dataValidations><\/worksheet>$/,
    );
    assert.equal(withValidationsXml(SHEET, []), SHEET);
    assert.equal(withValidationsXml(SHEET, rulesOf([{ range: "A1", type: "list", values: ["a,b"] }])), SHEET);
  });
});

/** Sheet `index`'s XML in the package `bytes`. */
function sheetXmlOf(bytes: Uint8Array, index: number): string {
  const found: string[] = [];
  rewrittenPackage(bytes, (read) => {
    found.push(read(`xl/worksheets/sheet${index}.xml`) ?? "");
    return new Map();
  });
  return found[0] ?? "";
}

describe("xlsxBytes with data validation", () => {
  const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
  const bytes = xlsxBytes(
    [
      {
        name: "Inputs",
        data: [
          [{ v: "Case" }, { v: "Base" }],
          [{ v: "Rate" }, { v: 0.05 }],
          [{ v: "Include" }, { v: true }],
        ],
        validations: [
          { range: "B1", type: "list", source: "=Lists!$A$1:$A$3" },
          { range: "B2", type: "decimal", value: 0, value2: 1, error: "A rate from 0 to 1" },
          { range: "B3", type: "checkbox" },
          { range: "C1", type: "dropdown" },
        ],
        conditionalFormats: [{ range: "B2", type: "cellValue", operator: ">", value: 0.5, style: { bold: true } }],
      },
      { name: "Lists", data: [[{ v: "Low" }], [{ v: "Base" }], [{ v: "High" }]] },
    ],
    OPTIONS,
  );

  it("writes each readable rule into its sheet, after its conditional formats", () => {
    const sheet = sheetXmlOf(bytes, 1);
    assert.deepEqual(
      sheet.match(/<dataValidation [^>]*>/g)?.map((tag) => /sqref="([^"]*)"/.exec(tag)?.[1]),
      ["B1", "B2", "B3"],
    );
    assert.ok(sheet.indexOf("</conditionalFormatting>") < sheet.indexOf("<dataValidations"));
    assert.match(sheet, /<dataValidations count="3">/);
    assert.equal(sheetXmlOf(bytes, 2).includes("dataValidation"), false);
  });

  it("still reads as a workbook with the cells as written", () => {
    const book = XLSX.read(bytes, { type: "array" });
    assert.equal(book.Sheets["Inputs"]?.["B2"]?.v, 0.05);
    assert.equal(book.Sheets["Inputs"]?.["B3"]?.v, true);
  });
});
