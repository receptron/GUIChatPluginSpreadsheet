// What a Parquet column's schema says about how its values become cells: a date, a time of day (and in what unit),
// or a value that says what it is by itself. Read from the column's converted and logical types, as hyparquet gives
// them. Pure.

/** The part of a Parquet schema element these rules read (hyparquet's `SchemaElement` is one). */
export interface ParquetColumnElement {
  name: string;
  converted_type?: string;
  logical_type?: { type: string; unit?: string; isAdjustedToUTC?: boolean };
}

export type ParquetColumnKind = { kind: "date" } | { kind: "time"; unitsPerDay: number } | { kind: "value" };

export interface ParquetColumn {
  name: string;
  read: ParquetColumnKind;
  /** Whether the column holds timestamps the file marks as UTC instants (pyarrow's zoned timestamps). */
  zoned: boolean;
}

const SECONDS_PER_DAY = 86_400;
const MILLIS_PER_SECOND = 1_000;
const MICROS_PER_SECOND = 1_000_000;
const NANOS_PER_SECOND = 1_000_000_000;
const UNITS_PER_DAY: Readonly<Record<string, number>> = {
  MILLIS: SECONDS_PER_DAY * MILLIS_PER_SECOND,
  MICROS: SECONDS_PER_DAY * MICROS_PER_SECOND,
  NANOS: SECONDS_PER_DAY * NANOS_PER_SECOND,
};
const CONVERTED_TIME_UNITS: Readonly<Record<string, string>> = { TIME_MILLIS: "MILLIS", TIME_MICROS: "MICROS" };

/** The unit a time-of-day column counts in, or null when it holds no times of day. */
function timeUnitOf({ converted_type: converted, logical_type: logical }: ParquetColumnElement): string | null {
  if (logical?.type === "TIME") return logical.unit ?? null;
  return converted === undefined ? null : (CONVERTED_TIME_UNITS[converted] ?? null);
}

/** How a column's values become cells. */
function kindOf(element: ParquetColumnElement): ParquetColumnKind {
  if (element.converted_type === "DATE" || element.logical_type?.type === "DATE") return { kind: "date" };
  const unitsPerDay = UNITS_PER_DAY[timeUnitOf(element) ?? ""];
  return unitsPerDay === undefined ? { kind: "value" } : { kind: "time", unitsPerDay };
}

/** A top-level column as the import reads it. */
export const parquetColumnOf = (element: ParquetColumnElement): ParquetColumn => ({
  name: element.name,
  read: kindOf(element),
  zoned: element.logical_type?.type === "TIMESTAMP" && element.logical_type.isAdjustedToUTC === true,
});
