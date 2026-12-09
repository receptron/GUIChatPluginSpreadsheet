/**
 * The tool schema of a sheet's `filterViews`, `activeFilterView` and `slicers` (read by filterViews.ts).
 */

const COLUMN = { type: "string", description: "Column letters, e.g. B." };

const CONDITION_TEST = {
  type: "object",
  properties: { operator: { type: "string", enum: ["=", "<>", "<", "<=", ">", ">="] }, value: { type: "string" } },
  required: ["operator", "value"],
};

const CONDITION = {
  type: "object",
  properties: { ...CONDITION_TEST.properties, and: CONDITION_TEST, or: CONDITION_TEST },
  required: CONDITION_TEST.required,
};

export const FILTER_VIEWS_SCHEMA = {
  type: "array",
  description:
    'Optional. Named filter views of this sheet, as Google Sheets\' filter views: the person picks one above the sheet to see its rows and order, and the data and formulas do not change. Row 1 is the header. Each has "name", "filters" (per column, the texts whose rows show, as the cells show them, e.g. {"column": "B", "values": ["West"]}; "" is a blank cell; a date in the workbook\'s date order (settings), else month-first, "03/04/2025"; or a "condition" as Excel\'s custom filter, e.g. {"column": "D", "condition": {"operator": ">", "value": "20", "and": {"operator": "<=", "value": "50"}}}: a number value compares with numbers (a date by its serial number), any other with texts ignoring case, * and ? as wildcards with = and <>; a row also shows when its text is in "values") and an optional "sort" ({"column": "D", "direction": "descending"}). Use it to hand over the view behind a finding ("Region = West, by margin") instead of describing the clicks. To change or delete a view, send the sheet again with the list you want; the reply lists each view and how many rows it shows.',
  items: {
    type: "object",
    properties: {
      name: { type: "string" },
      filters: {
        type: "array",
        items: {
          type: "object",
          properties: { column: COLUMN, values: { type: "array", items: { type: "string" } }, condition: CONDITION },
          required: ["column"],
        },
      },
      sort: {
        type: "object",
        properties: { column: COLUMN, direction: { type: "string", enum: ["ascending", "descending"] } },
        required: ["column"],
      },
    },
    required: ["name"],
  },
};

export const ACTIVE_FILTER_VIEW_SCHEMA = {
  type: "string",
  description:
    "Optional. The name of the filter view the sheet opens with: its active filter, which the Excel download writes as the sheet's AutoFilter. SUBTOTAL leaves the rows it hides out with every function number, and AGGREGATE with options 1, 3, 5 and 7.",
};

export const SLICERS_SCHEMA = {
  type: "array",
  description:
    'Optional. Slicers: a row of buttons above the sheet, one per value of a column, that filter the sheet by that column, e.g. [{"column": "B", "title": "Region"}]. A click shows only that value; Ctrl/Cmd-click adds or removes one.',
  items: { type: "object", properties: { column: COLUMN, title: { type: "string" } }, required: ["column"] },
};
