# Fix #464: fractions of a second in date and time format codes

## Problem

`parseDatePattern` declines any code with an unquoted `0`, so `h:mm:ss.000`, `ss.00`, `[ss].00`
and `[h]:mm:ss.00` fall to the number formats. TEXT then writes the letters as text
(`h:mm:ss45000.500`) or the raw serial. A cell display with such a code shows `.00` as written,
whatever the fraction.

Microsoft's *Number format codes* page documents `h:mm:ss.00` (hours, minutes and seconds with
fractions of a second).

## Change

- `src/engine/textDateFormat.ts`
  - A new token, the fraction of a second: a `.` right after a second part (`s`, `ss`, `[ss]`),
    followed by one to three `0`s. Four or more `0`s are still declined.
  - Rendering rounds the time once to the shown precision. The date, the clock parts, the AM/PM
    and the elapsed units all come from that one rounding, so 59.999 seconds shown with `.00`
    carries into the minute, the hour and the day.
  - With no fraction, the rounding is to the whole second exactly as before.
  - `isRenderableSerial` takes the shown precision, so a time that rounds past 9999-12-31 only at
    the second is still shown with its fraction.
- TEXT and the cell display share this reader, so both change.

## Verification

- Tests: the issue's table, carrying, AM/PM, `.0` / `.00` / `.000`, elapsed units, and a generated
  property: a time shown as `h:mm:ss.000` and read back gives the serial's time rounded to the
  millisecond.
- A differential against main over generated date and time codes without a fraction of a second:
  no difference.
