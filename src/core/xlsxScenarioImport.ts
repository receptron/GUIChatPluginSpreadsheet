// An opened file's scenarios: the `<scenarios>` element Excel saves in a worksheet, which SheetJS does not
// read, found in the markup and read back as the sheet's `scenarios`. A value that reads as a number is one,
// TRUE and FALSE are logicals, and anything else is text. Pure: the parts are read through `partText`.

import { attributesOf, worksheetParts } from "./xlsxDataTableImport";
import { plainXmlMarkup } from "./xmlLexical";
import { decodedCharacters } from "./xmlCodedCharacters";
import type { SpreadsheetCellValue, SpreadsheetSheet } from "./types";

/** A scenario as a sheet's `scenarios` writes it. */
export interface ImportedScenario {
  name: string;
  values: Record<string, SpreadsheetCellValue>;
  comment?: string;
}

const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;

/** A saved value as the cell held it. */
function valueOf(text: string): SpreadsheetCellValue {
  if (text === "TRUE" || text === "FALSE") return text === "TRUE";
  return NUMBER.test(text.trim()) ? Number(text) : text;
}

/** An element's attributes, each `_xHHHH_` read as the character it codes, as Excel reads them. */
const textsOf = (tag: string): Map<string, string> => new Map([...attributesOf(tag)].map(([name, value]) => [name, decodedCharacters(value)]));

/** One `<scenario>` element's scenario. */
function scenarioOf(element: string): ImportedScenario {
  const attributes = textsOf(/<(?:\w+:)?scenario\b[^>]*>/.exec(element)?.[0] ?? "");
  const cells = [...element.matchAll(/<(?:\w+:)?inputCells\b[^>]*>/g)].map(([tag]) => textsOf(tag));
  const values = Object.fromEntries(cells.map((cell) => [cell.get("r") ?? "", valueOf(cell.get("val") ?? "")]));
  const comment = attributes.get("comment");
  return { name: attributes.get("name") ?? "", values, ...(comment === undefined || comment === "" ? {} : { comment }) };
}

/** Every scenario a worksheet's markup holds, in the order it keeps them. */
export const scenariosInSheetXml = (sheetXml: string): ImportedScenario[] =>
  [...sheetXml.matchAll(/<(?:\w+:)?scenario\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:\w+:)?scenario>)/g)].map(([element]) => scenarioOf(element));

/** `sheets` with the scenarios of each found in its worksheet's markup; `partText` gives a part's text ("" for none). */
export function withImportedScenarios(sheets: readonly SpreadsheetSheet[], partText: (part: string) => string): SpreadsheetSheet[] {
  const parts = worksheetParts(plainXmlMarkup(partText("xl/workbook.xml")), plainXmlMarkup(partText("xl/_rels/workbook.xml.rels")));
  return sheets.map((sheet) => {
    const part = parts.get(sheet.name);
    const scenarios = part === undefined ? [] : scenariosInSheetXml(plainXmlMarkup(partText(part)));
    return scenarios.length === 0 ? sheet : { ...sheet, scenarios };
  });
}
