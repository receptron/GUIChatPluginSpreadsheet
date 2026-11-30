# feat: elapsed time [h], [mm], [ss] (#282)

## Problem

TEXT and the cell display declined any `[` in a date code, so `[h]:mm` (durations, timesheets) gave
the bare number in TEXT and `[12]:00` in a cell.

## Change

- `textDateFormat.ts`: a `[h]`, `[mm]` or `[ss]` run is an `elapsed` token, written as the whole time
  in that unit, from the serial's seconds rounded as `serialToDate` rounds them and padded to the
  run's width. `mm` after an elapsed hour, or before an elapsed second, is minutes. Any other bracket
  still declines the code (conditions), now where it is read rather than up front.
- TEXT and the cell display both read dates through this, so both gain it.

## Verification

- A differential run of the old date reader against the new one over generated codes without `[`:
  identical.
- `tests/engine/test_elapsedTime.ts`: units, widths, minutes after `[h]`, declines, TEXT and the
  display, and a generated read-back (`[h]:mm:ss` is the serial's seconds).
