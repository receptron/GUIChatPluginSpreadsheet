/**
 * Pivot tables added to a written .xlsx package from their plans (xlsxPivotPlan.ts), in the parts Excel writes for
 * one: a pivot cache definition per pivot (its worksheet source and fields, marked to refresh on load and holding no
 * records, so Excel rebuilds it from the source), a pivot table definition per pivot (location, fields, row, column,
 * page and data fields), the sheet's and workbook's relationships, the workbook's `pivotCaches` and the content
 * types. The values the pivot drew stay in the cells for a reader that does not refresh. Pure: parts are read and
 * answered as text.
 */

import { xmlText } from "./xmlAttributeText";
import { CONTENT_TYPES_PATH, EMPTY_RELATIONSHIPS, XML_DECLARATION, withContentTypes, withReferenceNamespace, withRelationships } from "./xlsxRelationships";
import type { PivotItemValue, PivotPlan } from "./xlsxPivotPlan";

/** A sheet's pivots to write, the sheet by its 0-based place in the workbook. */
export interface SheetPivots {
  sheetIndex: number;
  pivots: readonly PivotPlan[];
}

const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REFERENCES = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const TABLE_RELATIONSHIP = `${RELATIONSHIPS}/pivotTable`;
const CACHE_RELATIONSHIP = `${RELATIONSHIPS}/pivotCacheDefinition`;
const TABLE_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.pivotTable+xml";
const CACHE_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheDefinition+xml";
const WORKBOOK_PATH = "xl/workbook.xml";
const WORKBOOK_RELATIONSHIPS_PATH = "xl/_rels/workbook.xml.rels";
// Where `<pivotCaches>` goes in CT_Workbook's order.
const AFTER_PIVOT_CACHES = /<(?:smartTagPr|smartTagTypes|webPublishing|fileRecoveryPr|webPublishObjects|extLst)\b|<\/workbook>/;
// The Excel version the parts are written for (Excel 2016's), and the oldest that refreshes them.
const VERSIONS = 'createdVersion="6" refreshedVersion="6" minRefreshableVersion="3"';
const VALUES_FIELD = -2;
// What Excel names a data field: the function's caption before the field's name.
const CAPTIONS: Readonly<Record<string, string>> = {
  sum: "Sum",
  count: "Count",
  countNums: "Count",
  average: "Average",
  max: "Max",
  min: "Min",
  product: "Product",
  stdDev: "StdDev",
  stdDevp: "StdDevp",
  var: "Var",
  varp: "Varp",
};

const sheetPath = (index: number): string => `xl/worksheets/sheet${index + 1}.xml`;
const sheetRelationshipsPath = (index: number): string => `xl/worksheets/_rels/sheet${index + 1}.xml.rels`;
const tablePath = (number: number): string => `xl/pivotTables/pivotTable${number}.xml`;
const cachePath = (number: number): string => `xl/pivotCache/pivotCacheDefinition${number}.xml`;

/** One shared item as the cache writes it. */
function itemXml(item: PivotItemValue): string {
  if (typeof item === "number") return `<n v="${item}"/>`;
  if (typeof item === "boolean") return `<b v="${item ? 1 : 0}"/>`;
  return `<s v="${xmlText(item)}"/>`;
}

/** A field's shared items: listed for a placed field, else only what kinds of value it holds is left to the refresh. */
const sharedItemsXml = (items: readonly PivotItemValue[]): string =>
  items.length === 0 ? "<sharedItems/>" : `<sharedItems count="${items.length}">${items.map(itemXml).join("")}</sharedItems>`;

/** The cache definition of `plan`: its source and fields, refreshed on load. */
export function cacheDefinitionXml(plan: PivotPlan): string {
  const fields = plan.fields.map((field) => `<cacheField name="${xmlText(field.name)}" numFmtId="0">${sharedItemsXml(field.items)}</cacheField>`);
  const source = `<cacheSource type="worksheet"><worksheetSource ref="${plan.sourceRef}" sheet="${xmlText(plan.sourceSheet)}"/></cacheSource>`;
  return `${XML_DECLARATION}<pivotCacheDefinition xmlns="${MAIN}" xmlns:r="${REFERENCES}" saveData="0" refreshOnLoad="1" ${VERSIONS} recordCount="0">${source}<cacheFields count="${fields.length}">${fields.join("")}</cacheFields></pivotCacheDefinition>`;
}

/** The axis a field takes in `plan`, as a pivotField's attribute. */
function axisOf(plan: PivotPlan, field: number): string {
  if (plan.rows.includes(field)) return ' axis="axisRow"';
  if (plan.columns.includes(field)) return ' axis="axisCol"';
  return plan.pages.some((page) => page.field === field) ? ' axis="axisPage"' : "";
}

/** A placed field's items, those a filter keeping several leaves out hidden, and its totals entry. */
function fieldItemsXml(plan: PivotPlan, field: number): string {
  const items = plan.fields[field]?.items ?? [];
  const page = plan.pages.find((each) => each.field === field);
  const hides = page !== undefined && page.kept !== null && page.kept.length > 1;
  const listed = items.map((_, at) => `<item${hides && !(page.kept ?? []).includes(at) ? ' h="1"' : ""} x="${at}"/>`);
  return `<items count="${listed.length + 1}">${listed.join("")}<item t="default"/></items>`;
}

/** Each field as the pivot table lists it: its axis, whether it is a data field, and a placed field's items. */
function pivotFieldsXml(plan: PivotPlan): string {
  const fields = plan.fields.map((_, field) => {
    const axis = axisOf(plan, field);
    const data = plan.data.some((each) => each.field === field) ? ' dataField="1"' : "";
    const several = plan.pages.some((page) => page.field === field && (page.kept?.length ?? 0) > 1) ? ' multipleItemSelectionAllowed="1"' : "";
    return axis === "" ? `<pivotField${data} showAll="0"/>` : `<pivotField${axis}${data}${several} showAll="0">${fieldItemsXml(plan, field)}</pivotField>`;
  });
  return `<pivotFields count="${fields.length}">${fields.join("")}</pivotFields>`;
}

/** A list of `<field x>`, none when it is empty. */
const fieldListXml = (tag: string, fields: readonly number[]): string =>
  fields.length === 0 ? "" : `<${tag} count="${fields.length}">${fields.map((field) => `<field x="${field}"/>`).join("")}</${tag}>`;

/** The page fields: a filter keeping one item names it; one keeping several hides the rest among its items. */
function pageFieldsXml(plan: PivotPlan): string {
  if (plan.pages.length === 0) return "";
  const pages = plan.pages.map(({ field, kept }) => `<pageField fld="${field}"${kept !== null && kept.length === 1 ? ` item="${kept[0]}"` : ""} hier="-1"/>`);
  return `<pageFields count="${pages.length}">${pages.join("")}</pageFields>`;
}

/** The data fields, each named as Excel names it ("Sum of Sales"), a repeated name numbered. */
function dataFieldsXml(plan: PivotPlan): string {
  const taken = new Set(plan.fields.map((field) => field.name.toUpperCase()));
  const fields = plan.data.map(({ field, subtotal, showDataAs, baseField, baseItem }) => {
    const base = `${CAPTIONS[subtotal] ?? "Sum"} of ${plan.fields[field]?.name ?? ""}`;
    const name = [base, ...plan.data.map((_, at) => `${base}${at + 2}`)].find((each) => !taken.has(each.toUpperCase())) ?? base;
    taken.add(name.toUpperCase());
    const shown = showDataAs === null ? "" : ` showDataAs="${showDataAs}"`;
    return `<dataField name="${xmlText(name)}" fld="${field}" subtotal="${subtotal}"${shown} baseField="${baseField}" baseItem="${baseItem}"/>`;
  });
  return `<dataFields count="${fields.length}">${fields.join("")}</dataFields>`;
}

/** The pivot table definition of `plan`, named `PivotTable<number>`, reading cache `cacheId`. */
export function pivotTableXml(plan: PivotPlan, number: number, cacheId: number): string {
  const columns = plan.data.length > 1 ? [...plan.columns, VALUES_FIELD] : plan.columns;
  const pages = plan.pages.length === 0 ? "" : ` rowPageCount="${plan.pages.length}" colPageCount="1"`;
  const location = `<location ref="${plan.location}" firstHeaderRow="1" firstDataRow="${columns.length + 1}" firstDataCol="${Math.min(plan.rows.length, 1)}"${pages}/>`;
  const root = `<pivotTableDefinition xmlns="${MAIN}" name="PivotTable${number}" cacheId="${cacheId}" dataCaption="Values" ${VERSIONS.replace("refreshedVersion", "updatedVersion")} useAutoFormatting="1" itemPrintTitles="1" indent="0" outline="1" outlineData="1">`;
  const style =
    '<pivotTableStyleInfo name="PivotStyleLight16" showRowHeaders="1" showColHeaders="1" showRowStripes="0" showColStripes="0" showLastColumn="1"/>';
  const body = [
    location,
    pivotFieldsXml(plan),
    fieldListXml("rowFields", plan.rows),
    fieldListXml("colFields", columns),
    pageFieldsXml(plan),
    dataFieldsXml(plan),
    style,
  ];
  return `${XML_DECLARATION}${root}${body.join("")}</pivotTableDefinition>`;
}

/** `workbookXml` with a `<pivotCache>` per cache, `ids` its relationships. */
function withPivotCaches(workbookXml: string, ids: readonly string[]): string {
  const caches = ids.map((id, at) => `<pivotCache cacheId="${at + 1}" r:id="${id}"/>`).join("");
  const at = AFTER_PIVOT_CACHES.exec(workbookXml)?.index ?? workbookXml.length;
  return withReferenceNamespace(`${workbookXml.slice(0, at)}<pivotCaches>${caches}</pivotCaches>${workbookXml.slice(at)}`, "workbook");
}

/** The parts one sheet's pivots add or change, its pivots numbered from `first`. */
function sheetEntries(read: (path: string) => string | null, sheet: SheetPivots, first: number): [string, string][] {
  const numbers = sheet.pivots.map((_, at) => first + at);
  const relationships = withRelationships(
    read(sheetRelationshipsPath(sheet.sheetIndex)) ?? EMPTY_RELATIONSHIPS,
    numbers.map((number) => ({ type: TABLE_RELATIONSHIP, target: `../pivotTables/pivotTable${number}.xml` })),
  );
  const tables = sheet.pivots.flatMap((plan, at): [string, string][] => {
    const number = numbers[at] ?? first;
    const toCache = withRelationships(EMPTY_RELATIONSHIPS, [{ type: CACHE_RELATIONSHIP, target: `../pivotCache/pivotCacheDefinition${number}.xml` }]).xml;
    return [
      [tablePath(number), pivotTableXml(plan, number, number)],
      [`xl/pivotTables/_rels/pivotTable${number}.xml.rels`, toCache],
      [cachePath(number), cacheDefinitionXml(plan)],
    ];
  });
  return [[sheetRelationshipsPath(sheet.sheetIndex), relationships.xml], ...tables];
}

/** The workbook part and its relationships with a pivot cache per pivot, `count` of them. */
function workbookEntries(read: (path: string) => string | null, count: number): [string, string][] {
  const workbookXml = read(WORKBOOK_PATH);
  if (workbookXml === null) throw new Error(`The written workbook has no ${WORKBOOK_PATH}`);
  const numbers = Array.from({ length: count }, (_, at) => at + 1);
  const relationships = withRelationships(
    read(WORKBOOK_RELATIONSHIPS_PATH) ?? EMPTY_RELATIONSHIPS,
    numbers.map((number) => ({ type: CACHE_RELATIONSHIP, target: `pivotCache/pivotCacheDefinition${number}.xml` })),
  );
  return [
    [WORKBOOK_PATH, withPivotCaches(workbookXml, relationships.ids)],
    [WORKBOOK_RELATIONSHIPS_PATH, relationships.xml],
  ];
}

/** The parts to write or add for `sheets`' pivots, read through `read`; none when no sheet has one to write. */
export function pivotPartsPatch(read: (path: string) => string | null, sheets: readonly SheetPivots[]): ReadonlyMap<string, string> {
  const withPivots = sheets.filter((sheet) => sheet.pivots.length > 0);
  if (withPivots.length === 0) return new Map();
  const types = read(CONTENT_TYPES_PATH);
  if (types === null || read(sheetPath(withPivots[0]?.sheetIndex ?? 0)) === null) throw new Error(`The written workbook has no ${CONTENT_TYPES_PATH} or sheet`);
  const firsts = withPivots.map((_, at) => withPivots.slice(0, at).reduce((count, sheet) => count + sheet.pivots.length, 1));
  const count = withPivots.reduce((total, sheet) => total + sheet.pivots.length, 0);
  const numbers = Array.from({ length: count }, (_, at) => at + 1);
  const typed = withContentTypes(types, [
    ...numbers.map((number) => ({ path: tablePath(number), type: TABLE_TYPE })),
    ...numbers.map((number) => ({ path: cachePath(number), type: CACHE_TYPE })),
  ]);
  const sheetParts = withPivots.flatMap((sheet, at) => sheetEntries(read, sheet, firsts[at] ?? 1));
  return new Map([...sheetParts, ...workbookEntries(read, count), [CONTENT_TYPES_PATH, typed]]);
}
