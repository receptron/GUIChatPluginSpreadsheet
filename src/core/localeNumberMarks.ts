// A locale's number format and whether a tag names a locale, as the runtime's `Intl` knows them: the
// locale is always named explicitly, so the machine's own locale never decides.

import type { CsvNumberFormat } from "./csvNumbers";
import { numberFormatOfParts } from "./localeNumberParts";

// Grouped and with a fraction, so both marks appear (Polish groups only from five digits).
const SAMPLE_NUMBER = 12345.5;

/** Whether `tag` is a well-formed locale tag the runtime has data for. */
export function isKnownLocale(tag: string): boolean {
  try {
    return Intl.NumberFormat.supportedLocalesOf([tag]).length > 0;
  } catch {
    return false;
  }
}

/** The decimal mark and group separator `locale` writes numbers with, in Latin digits. */
export function localeNumberFormat(locale: string): CsvNumberFormat {
  return numberFormatOfParts(new Intl.NumberFormat(locale, { numberingSystem: "latn" }).formatToParts(SAMPLE_NUMBER));
}
