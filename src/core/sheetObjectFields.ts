/** The sheet fields setSheet changes, in the order the tool definition gives a sheet's. */
export const SHEET_OBJECT_FIELDS = [
  "conditionalFormats",
  "filterViews",
  "activeFilterView",
  "slicers",
  "notes",
  "validations",
  "columns",
  "rows",
  "freeze",
  "hidden",
  "protection",
  "merges",
  "names",
  "tables",
  "pivots",
] as const;

/** A sheet field a `setSheet` edit may give: `conditionalFormats`, `filterViews`, `activeFilterView`, `slicers`, `notes`, `validations`, `columns`, `rows`, `freeze`, `hidden`, `protection`, `merges`, `names`, `tables` or `pivots`. */
export type SheetObjectField = (typeof SHEET_OBJECT_FIELDS)[number];
