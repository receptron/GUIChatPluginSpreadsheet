// An .ods date cell's `office:date-value` as the serial number a cell here holds. OpenDocument counts days from
// 1899-12-30, as LibreOffice does, so a serial keeps the number the file's own formulas worked with; from
// 1900-03-01 on it is Excel's serial too (before then Excel counts a 29 February 1900 that never was). Pure.

const DATE_VALUE = /^(-?\d{4,})-(\d{2})-(\d{2})(?:T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d(?:\.\d+)?))?)?(?:Z|[+-]\d{2}:\d{2})?$/;
const EPOCH_MS = Date.UTC(1899, 11, 30);
const MS_PER_DAY = 86_400_000;
const SECONDS_PER_DAY = 86_400;
const SECONDS_PER_HOUR = 3_600;
const SECONDS_PER_MINUTE = 60;

/** The serial of `dateValue` (`2024-03-10` or `2024-03-10T12:30:00`), or null when it is not a date. */
export function odsDateSerial(dateValue: string): number | null {
  const match = DATE_VALUE.exec(dateValue.trim());
  if (match === null) return null;
  const [, year = "", month = "", day = "", hours = "0", minutes = "0", seconds = "0"] = match;
  // setUTCFullYear, as Date.UTC reads a year 0-99 as 1900-1999.
  const back = new Date(0);
  const dayMs = back.setUTCFullYear(Number(year), Number(month) - 1, Number(day));
  if (Number.isNaN(dayMs) || back.getUTCFullYear() !== Number(year) || back.getUTCMonth() !== Number(month) - 1 || back.getUTCDate() !== Number(day))
    return null;
  const time = Number(hours) * SECONDS_PER_HOUR + Number(minutes) * SECONDS_PER_MINUTE + Number(seconds);
  return Math.round((dayMs - EPOCH_MS) / MS_PER_DAY) + time / SECONDS_PER_DAY;
}
