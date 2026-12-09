// The number format a locale writes, read off the parts `Intl.NumberFormat` gives for a grouped number with
// a fraction: its decimal mark and its group separator, as the CSV reader names them. Pure.

import { CSV_GROUP_SEPARATORS, DEFAULT_CSV_NUMBER_FORMAT, type CsvDecimalMark, type CsvGroupSeparator, type CsvNumberFormat } from "./csvNumbers";

/** One part of a formatted number, as `Intl.NumberFormat.prototype.formatToParts` names it. */
export interface NumberPart {
  type: string;
  value: string;
}

// A typographic apostrophe (de-CH, fr-CH) is the apostrophe the CSV reader takes between thousands.
const RIGHT_SINGLE_QUOTE = "’";

const isGroupSeparator = (value: string): value is CsvGroupSeparator => CSV_GROUP_SEPARATORS.some((mark) => mark === value);

function groupSeparatorOf(value: string | undefined): CsvGroupSeparator | null {
  const mark = value === RIGHT_SINGLE_QUOTE ? "'" : value;
  return mark !== undefined && isGroupSeparator(mark) ? mark : null;
}

const partValue = (parts: readonly NumberPart[], type: string): string | undefined => parts.find((part) => part.type === type)?.value;

/** The format `parts` write: a decimal comma or point (point for any other mark), and the group separator,
 *  or none when it is not one the CSV reader takes or is the decimal mark itself. */
export function numberFormatOfParts(parts: readonly NumberPart[]): CsvNumberFormat {
  const decimal: CsvDecimalMark = partValue(parts, "decimal") === "," ? "," : DEFAULT_CSV_NUMBER_FORMAT.decimal;
  const thousands = groupSeparatorOf(partValue(parts, "group"));
  return { decimal, thousands: thousands === decimal ? null : thousands };
}
