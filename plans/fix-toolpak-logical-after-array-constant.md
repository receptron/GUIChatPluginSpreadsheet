# A ToolPak logical after an array constant answers #VALUE!

Part of #776 (census rows 3 and 7 of #680; the edge tracked in #681).

## Problem

Excel answers `#VALUE!` for `=XIRR({-100,110},{1,400},TRUE)`: the guess is a logical, and a former Analysis ToolPak function refuses one. The engine answers the rate. The refusal in `toolpakLogicalRefusal.ts` scans arguments left to right and stops at one not read ahead, because it may be an error Excel answers first. An argument in an array place is read ahead only when it is a reference or a written logical, so XIRR's array constants stop the scan before the guess.

## Approach

- A pure rule in its own file: the rows of an array constant whose elements hold no error, or undefined (not an array constant, or one holding an error).
- `evaluator.ts` `argumentReading`: an argument in an array place that is not read ahead is read as those rows when the rule gives them. A table is neither a logical nor an error, so the scan goes on to the next argument; an array constant holding an error still stops it.
- Which functions are on the ToolPak list is unchanged. The recordings show the other former ToolPak functions (ERFC, ISEVEN, ISODD, the one-argument IM* functions) already answer `#VALUE!` for a logical.

## Left as is (no recording)

A range before a logical (`=GCD(A1:A3,TRUE)`, `=XIRR(A1:A2,B1:B2,TRUE)`), a logical computed in an array place.

## Verification

- Census over the goldens with a logical argument, old engine against new: the XIRR guess cases newly match, none that matched fails.
- Differential over generated calls of every registered function with logicals and array constants in each place: the only changed answers are ToolPak calls with an error-free array constant in an array place before a logical, each now `#VALUE!`. Generator and property kept as a test.
