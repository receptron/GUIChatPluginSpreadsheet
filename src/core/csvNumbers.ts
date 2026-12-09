// Numbers a CSV writes with a decimal comma or a group separator (`1.234,56`, `1 234`), read as
// pandas `read_csv(decimal=, thousands=)` reads them, except that groups must be of three digits so a
// version such as `1.2.3` stays text. Pure.

export const CSV_DECIMAL_MARKS = [".", ","] as const;
export type CsvDecimalMark = (typeof CSV_DECIMAL_MARKS)[number];
export const CSV_GROUP_SEPARATORS = [",", ".", " ", "'", " ", " "] as const;
export type CsvGroupSeparator = (typeof CSV_GROUP_SEPARATORS)[number];

/** How a CSV writes its numbers. A workbook's locale can supply the default. */
export interface CsvNumberFormat {
  decimal: CsvDecimalMark;
  thousands: CsvGroupSeparator | null;
}

export const DEFAULT_CSV_NUMBER_FORMAT: CsvNumberFormat = { decimal: ".", thousands: null };

export const isDefaultNumberFormat = (format: CsvNumberFormat): boolean =>
  format.decimal === DEFAULT_CSV_NUMBER_FORMAT.decimal && format.thousands === DEFAULT_CSV_NUMBER_FORMAT.thousands;

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The pattern of a number in `format`: a sign, whole digits (grouped by threes, or not at all), a fraction, an exponent. */
function numberPattern({ decimal, thousands }: CsvNumberFormat): RegExp {
  const grouped = thousands === null ? "" : `|\\d{1,3}(?:${escaped(thousands)}\\d{3})+`;
  const mark = escaped(decimal);
  return new RegExp(`^[-+]?(?:(?:\\d+${grouped})(?:${mark}\\d*)?|${mark}\\d+)(?:[eE][-+]?\\d+)?$`);
}

/** The text of a number in `format` as JavaScript writes it (`1.234,5` → `1234.5`), or null when `text` is not one. */
export function plainNumberText(text: string, format: CsvNumberFormat): string | null {
  if (!numberPattern(format).test(text)) return null;
  const ungrouped = format.thousands === null ? text : text.replaceAll(format.thousands, "");
  return ungrouped.replace(format.decimal, ".");
}

// `1,5`, `-0,25`, `1.234,56`: a comma followed by other than three digits, or after dot-grouped digits.
const DECIMAL_COMMA_LOOK = /^[-+]?(?:\d+,(?:\d{1,2}|\d{4,})|\d{1,3}(?:\.\d{3})+,\d+)$/;

/** Whether a field looks like a number written with a decimal comma, which the default reading leaves as text. */
export const looksDecimalComma = (field: string): boolean => DECIMAL_COMMA_LOOK.test(field.trim());
