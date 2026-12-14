// Sheet fields both a new sheet and a setSheet edit take: merges, names, tables and a cell's style, and the
// form a setSheet field takes to remove one.

import type { JsonSchemaProperty } from "gui-chat-protocol";

export const MERGES_SCHEMA = {
  type: "array",
  description:
    "Optional. Blocks of cells merged into one, as Excel's Merge & Center does, each an A1 range on this sheet: [\"A1:D1\"] for a title across four columns. Write the value in the block's top-left cell; its other cells are blank (a value written there is dropped, and the reply says so). Merges may not overlap. Sorting and filtering are off on a sheet with a block merged across rows.",
  items: { type: "string" },
};

export const NAMES_SCHEMA = {
  type: "array",
  description:
    'Optional. Defined names (Excel\'s Name Manager), so formulas read as what they mean: =SUM(Sales), =Price*(1+TaxRate), =TAX(B2). A name refers to a range or cell ("=Data!$B$2:$B$100"), a constant ("=0.08"), a formula ("=SUM(Data!$B$2:$B$100)") or a LAMBDA ("=LAMBDA(x, x*(1+TaxRate))"), which formulas call like a function and which may call itself. Write the sheet in a reference; one without a sheet is on this sheet. A name is a letter or _ followed by letters, digits, . and _, not a cell reference such as A1 or R1C1, not R or C, TRUE or FALSE; names ignore case. Workbook names are seen from every sheet; a "sheet" name only from this sheet, where it wins over a workbook name of the same spelling, and from another sheet as Sheet!Name. To remove a name, leave it out. The reply lists the names (a long list is cut short with a count) and any that cannot be used; a formula using an undefined name shows #NAME?.',
  items: {
    type: "object",
    properties: {
      name: { type: "string", description: "The name, e.g. TaxRate." },
      refersTo: { type: "string", description: 'What it refers to, starting with "=", e.g. "=Inputs!$B$1".' },
      scope: { type: "string", enum: ["workbook", "sheet"], description: 'Optional. "workbook" (the default) or "sheet".' },
      comment: { type: "string", description: "Optional. What it stands for." },
    },
    required: ["name", "refersTo"],
  },
};

export const TABLES_SCHEMA = {
  type: "array",
  description:
    "Optional. Excel tables on this sheet (Insert > Table), so formulas name data by column: =SUM(Sales[Amount]), =[@Price]*[@Qty] in the table's own rows, =Sales[[#Totals],[Amount]]. A table's range starts with its header row, whose cells are the column names; with totalsRow its last row is the totals row. Sales or Sales[#Data] is the data rows, Sales[#All] the whole table, Sales[#Headers] and Sales[#Totals] those rows, Sales[[Jan]:[Dec]] a span of columns, Sales[@Amount] the Amount on the formula's own row; a column name with spaces or symbols goes in double brackets: Sales[[Unit Price]]. Formulas on any sheet can use a table. To add rows, widen range; every formula on the table follows. A name is a letter or _ followed by letters, digits, . and _, not a cell reference; names ignore case. The reply lists each table with its columns, and any that cannot be used.",
  items: {
    type: "object",
    properties: {
      name: { type: "string", description: "The table name, e.g. Sales." },
      range: { type: "string", description: "Its cells on this sheet, header row first, e.g. A1:D20." },
      totalsRow: { type: "boolean", description: "Optional. Whether the range's last row is a totals row." },
    },
    required: ["name", "range"],
  },
};

/** A sheet field as a setSheet edit takes it: the value a sheet gives, or null to remove it. */
export const removable = (schema: JsonSchemaProperty): JsonSchemaProperty => ({ oneOf: [schema, { type: "null", description: "Removes it from the sheet." }] });

const BORDER_LINE = { type: "string", enum: ["thin", "medium", "thick", "double"] };

export const CELL_STYLE_SCHEMA = {
  type: "object",
  description:
    'Optional cell style, e.g. {"bold": true, "fill": "#FFF2CC", "border": {"bottom": "thin"}}. A colour is #RRGGBB, #RGB or black, white, red, green, blue, yellow, cyan, magenta.',
  properties: {
    bold: { type: "boolean" },
    italic: { type: "boolean" },
    wrap: { type: "boolean", description: "Wrap long text onto several lines." },
    color: { type: "string", description: "Text colour." },
    fill: { type: "string", description: "Background colour." },
    align: { type: "string", enum: ["left", "center", "right", "justify"] },
    valign: { type: "string", enum: ["top", "middle", "bottom"] },
    border: {
      description: "One line style for all four sides, or a line style per side.",
      oneOf: [BORDER_LINE, { type: "object", properties: { top: BORDER_LINE, right: BORDER_LINE, bottom: BORDER_LINE, left: BORDER_LINE } }],
    },
    font: { type: "string", description: "Font face, e.g. Arial; letters, digits, spaces, - _ . only, and no _xHHHH_ sequence." },
    size: { type: "number", description: "Font size in points, 1 to 409." },
    underline: { type: "string", enum: ["single", "double", "none"] },
    strike: { type: "boolean", description: "Strike-through." },
    indent: { type: "integer", description: "Indent levels, 0 to 250, from the side the text starts on." },
    rotate: {
      type: "integer",
      description: "Text rotation as Excel stores it: 1-90 degrees counter-clockwise, 91-180 clockwise by (value - 90), 255 stacked.",
    },
  },
};

const RUN_STYLE_SCHEMA = {
  type: "object",
  description: "Font parts this run sets over the cell's style s; a part left out is the cell's.",
  properties: {
    bold: { type: "boolean" },
    italic: { type: "boolean" },
    underline: { type: "string", enum: ["single", "double", "none"] },
    strike: { type: "boolean" },
    color: { type: "string", description: "Text colour." },
    font: { type: "string", description: "Font face." },
    size: { type: "number", description: "Font size in points, 1 to 409." },
  },
};

export const CELL_RUNS_SCHEMA = {
  type: "array",
  description:
    'Optional rich text: runs of the text in v, each with its own font parts, e.g. v "Note: check Q3" with [{"t": "Note: ", "s": {"bold": true}}, {"t": "check Q3", "s": {"color": "red"}}]. The run texts must join to the text of the cell: v itself, or for a text that would read as a number, date or formula, the text inside the ="…" formula v keeps it as (for the text 007, v is the formula ="007" and the runs join to 007); formulas read v as plain text.',
  items: { type: "object", properties: { t: { type: "string" }, s: RUN_STYLE_SCHEMA }, required: ["t"] },
};
