// The print settings an .xlsx holds, which a workbook here has no place for: its print areas and print titles (the
// built-in names `_xlnm.Print_Area` and `_xlnm.Print_Titles`), and the sheets whose page setup asks for more than
// Excel's plain page (landscape, a scale or fit to page, page breaks, a header or footer, gridlines or headings
// printed; a header or footer only of codes that place or style text prints nothing). Page margins alone are not counted: every producer writes its own defaults. Pure: the package's parts in.

import { attributesOf, decodedXml, isOn, worksheetParts } from "./xlsxDataTableImport";
import { elementsOf } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";
import { cutText } from "./cutText";
import { listedFew } from "./listedFew";
import { printsHeaderText } from "./headerFooterText";

/** The most print areas, titles and sheets the reply names before saying how many more there are. */
const LISTED = 10;
const PLAIN_SCALE = "100";
const HEADER_PARTS = ["oddHeader", "oddFooter", "evenHeader", "evenFooter", "firstHeader", "firstFooter"];
const PRINT_NAMES: Readonly<Record<string, string>> = { "_xlnm.print_area": "print area", "_xlnm.print_titles": "print titles" };

/** Each print area and print titles of the workbook, as "print area S!$A$1:$B$2". */
function printNames(workbookXml: string): string[] {
  return elementsOf(workbookXml, "definedName").flatMap(({ attributes, content }) => {
    const kind = PRINT_NAMES[(attributesOf(attributes).get("name") ?? "").trim().toLowerCase()];
    return kind === undefined ? [] : [`${kind} ${cutText(decodedXml(content).trim())}`];
  });
}

const firstOf = (markup: string, tag: string): ReadonlyMap<string, string> | undefined => {
  const [found] = elementsOf(markup, tag);
  return found === undefined ? undefined : attributesOf(found.attributes);
};

/** Whether a worksheet's page setup asks for more than Excel's plain page. */
function asksForPageSetup(markup: string): boolean {
  const setup = firstOf(markup, "pageSetup");
  const scaled = (setup?.get("scale") ?? PLAIN_SCALE) !== PLAIN_SCALE || isOn(firstOf(markup, "pageSetUpPr")?.get("fitToPage"));
  const breaks = ["rowBreaks", "colBreaks"].some((tag) => elementsOf(markup, tag).some(({ content }) => elementsOf(content, "brk").length > 0));
  const headed = elementsOf(markup, "headerFooter").some(({ content }) =>
    HEADER_PARTS.some((part) => elementsOf(content, part).some((found) => printsHeaderText(decodedXml(found.content)))),
  );
  const options = firstOf(markup, "printOptions");
  const printed = isOn(options?.get("gridLines")) || isOn(options?.get("headings"));
  return setup?.get("orientation") === "landscape" || scaled || breaks || headed || printed;
}

/** "print settings (…)" for the `Not kept from the file` list, or null when the package holds none. */
export function printSettingsDropped(partText: (part: string) => string): string | null {
  const workbookXml = plainXmlMarkup(partText("xl/workbook.xml"));
  const parts = worksheetParts(workbookXml, plainXmlMarkup(partText("xl/_rels/workbook.xml.rels")));
  const sheets = [...parts].filter(([, part]) => asksForPageSetup(plainXmlMarkup(partText(part)))).map(([name]) => JSON.stringify(cutText(name)));
  const found = [...printNames(workbookXml), ...(sheets.length > 0 ? [`page setup of ${listedFew(sheets, ", ", LISTED)}`] : [])];
  return found.length === 0 ? null : `print settings (${listedFew(found, "; ", LISTED)})`;
}
