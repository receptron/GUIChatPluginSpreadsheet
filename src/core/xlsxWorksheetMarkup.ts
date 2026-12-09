// A worksheet part's markup as the elements directly inside `<worksheet>`, by local name, so an element a custom view
// or an extension holds is never taken for the sheet's own; the `<sheetData>` content apart, the one child too large
// to scan element by element. Pure.

import { attributesOf } from "./xlsxDataTableImport";
import { xmlElements } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";

/** A child element: its local name, its attributes by name, and its content. */
export interface ChildElement {
  name: string;
  attributes: ReadonlyMap<string, string>;
  content: string;
}

/** A worksheet's children other than `<sheetData>`, and the content of its `<sheetData>` ("" for none). */
export interface WorksheetMarkup {
  children: ChildElement[];
  sheetData: string;
}

// A namespace prefix of any name characters, then ":".
export const XML_PREFIX = String.raw`(?:[^\s<>/:"'=!?]+:)?`;
const ANY_ELEMENT = String.raw`${XML_PREFIX}[^\s<>/:"'=!?]+`;

const localName = (name: string): string => name.slice(name.indexOf(":") + 1);

/** The elements directly inside `markup` (already plain, from `plainXmlMarkup`), in order. */
export const childElements = (markup: string): ChildElement[] =>
  xmlElements(markup, ANY_ELEMENT).map(({ name, attributes, contentStart, contentEnd }) => ({
    name: localName(name),
    attributes: attributesOf(attributes),
    content: markup.slice(contentStart, contentEnd),
  }));

/** The first child of `children` named `name`, if any. */
export const childNamed = (children: readonly ChildElement[], name: string): ChildElement | undefined => children.find((child) => child.name === name);

/** Whether an element starting at `start` in `content` is directly inside it: every tag before it is in an element
 *  closed before it, so none is still open around it. */
function isDirectChild(content: string, start: number): boolean {
  const before = content.slice(0, start);
  const closed = xmlElements(before, ANY_ELEMENT);
  const between = closed.map(({ start: from }, index) => before.slice(closed[index - 1]?.end ?? 0, from));
  return ![...between, before.slice(closed.at(-1)?.end ?? 0)].some((text) => text.includes("<"));
}

/** The direct children of the `<worksheet>` in `sheetXml`, its `<sheetData>` apart; none for a part without one. */
export function worksheetMarkup(sheetXml: string): WorksheetMarkup {
  const markup = plainXmlMarkup(sheetXml);
  const worksheet = xmlElements(markup, `${XML_PREFIX}worksheet`)[0];
  const content = worksheet === undefined ? "" : markup.slice(worksheet.contentStart, worksheet.contentEnd);
  const cells = xmlElements(content, `${XML_PREFIX}sheetData`).find(({ start }) => isDirectChild(content, start));
  if (cells === undefined) return { children: childElements(content), sheetData: "" };
  const rest = content.slice(0, cells.start) + content.slice(cells.end);
  return { children: childElements(rest), sheetData: content.slice(cells.contentStart, cells.contentEnd) };
}
