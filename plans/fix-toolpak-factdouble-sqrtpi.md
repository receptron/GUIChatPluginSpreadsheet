# FACTDOUBLE and SQRTPI refuse a logical, as ToolPak functions

Part of #752 (census row 7 of #680).

## Problem

Excel answers `#VALUE!` for `=FACTDOUBLE(TRUE)` and `=SQRTPI(TRUE)`, written or from a cell. Both came from the Analysis ToolPak, whose functions read each argument as a number and refuse a logical, as `toolpakLogicalRefusal.ts` already models for GCD, LCM and MULTINOMIAL. The engine reads TRUE as 1.

## Approach

`emptyArgumentRefusal.ts`: FACTDOUBLE and SQRTPI join the ToolPak math functions. The logical refusal (`toolpakLogicalRefusal.ts`) then applies to them unchanged; so does the ToolPak reading of an argument written empty as `#N/A`, which only a call with more commas than places could reach for these one-argument functions.

## Verification

- Census over every golden that names FACTDOUBLE or SQRTPI, old engine against new: the four recorded cases newly match, none that matched fails (a blank cell still reads as 0, numeric text as its number).
- Tests: the recorded cases added to the ToolPak logical fixture; `refusesLogicalArgument` for both names.
