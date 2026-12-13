// The tool schema of a sheet's `parquet` (parquetImport.ts reads it).

import { MAX_CSV_MB } from "./csvImport";
import { importLimitsText } from "./importCellBudget";

export const PARQUET_SHEET_SCHEMA = {
  type: "object",
  description: `Optional, in place of data: load the sheet's cells from a Parquet file, e.g. one pandas or pyarrow wrote: {"file": "artifacts/data/sales.parquet"}. Row 1 holds the column names, then a row per record: numbers, TRUE/FALSE and texts as they are, dates and timestamps as dates (a zoned timestamp in UTC), a null as a blank cell, and a list, struct or map as its JSON text. At most ${importLimitsText()} are loaded; the reply says when rows were left out.`,
  properties: {
    file: {
      type: "string",
      description: `A .parquet file under artifacts/ in the workspace (at most ${MAX_CSV_MB} MB), uncompressed or Snappy-compressed.`,
    },
  },
  required: ["file"],
};
