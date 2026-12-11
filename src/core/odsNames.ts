// The named ranges and named expressions of an .ods file's content.xml, as SheetJS lists an Excel workbook's defined
// names: SheetJS reads an .ods file's names with their markup undecoded and a range's `$` dropped, so they are read
// here instead. A name inside a table is that sheet's own. Pure.

import { attributesOf } from "./xlsxDataTableImport";
import { excelFormulaOfOds, excelReference } from "./odsFormula";
import { plainXmlMarkup } from "./xmlLexical";
import { xmlElements } from "./xmlElements";
import type { StoredName } from "./xlsxNameImport";

// Under any namespace prefix: ODF fixes the namespaces, not the prefixes a file binds them to.
const ANY_PREFIX = String.raw`(?:[\w.-]+:)?`;
const TABLE = `${ANY_PREFIX}table`;
const NAMES = `${ANY_PREFIX}named-(?:range|expression)`;
const isTable = (name: string): boolean => name === "table" || name.endsWith(":table");

/** One name element's attributes as a stored name: a range's address or an expression in Excel's syntax, none when it cannot be read. */
function storedName(attributes: string, sheet: number | undefined): StoredName {
  const read = attributesOf(attributes);
  const address = read.get("cell-range-address");
  const expression = read.get("expression");
  const ref = address === undefined ? (expression === undefined ? null : excelFormulaOfOds(expression)) : excelReference(address);
  return { Name: read.get("name") ?? "", ...(ref === null ? {} : { Ref: ref }), ...(sheet === undefined ? {} : { Sheet: sheet }) };
}

/** The names `content` holds outside its tables, then each table's own, with the index among `sheetNames` of its sheet. */
export function odsNames(content: string, sheetNames: readonly string[]): StoredName[] {
  const markup = plainXmlMarkup(content);
  const outside = xmlElements(markup, `${NAMES}|${TABLE}`).filter((element) => !isTable(element.name));
  const tables = xmlElements(markup, TABLE).flatMap((table) => {
    const index = sheetNames.indexOf(attributesOf(table.attributes).get("name") ?? "");
    const inside = xmlElements(markup.slice(table.contentStart, table.contentEnd), NAMES);
    return index < 0 ? [] : inside.map((element) => storedName(element.attributes, index));
  });
  return [...outside.map((element) => storedName(element.attributes, undefined)), ...tables];
}
