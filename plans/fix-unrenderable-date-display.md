# fix: ##### for a number no date can show (#284)

## Problem

A cell's display rendered a negative number, or one past 9999-12-31, under a date or time code as a
meaningless date (`-43832` under `m/d/yyyy` was `12/27/1779`). Excel shows `#####`; TEXT already
answers `#VALUE!`.

## Change

`formatter.ts`: both date paths (TEXT's reader for Excel codes, the display's own reading for plain
codes) show `#####` when `isRenderableSerial` rejects the serial the section shows. A negative number
in a date section (`0;yyyy-mm-dd`) is shown without its sign, so it still renders.

## Verification

`tests/engine/test_unrenderableDates.ts`: both ends of the calendar, negative sections, number codes
untouched, TEXT unchanged, and a generated check that no date Excel has shows `#####`.
