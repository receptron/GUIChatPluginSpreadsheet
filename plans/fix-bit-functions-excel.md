# fix: BIT functions read a logical as 1/0 and shift as Excel does (#724)

Part of #680 ("Not grouped yet" row, BITAND / BITOR / BITXOR / BITLSHIFT / BITRSHIFT).

## Rules (Excel's recorded answers: formulon `engineering`, `edge_args_batch1/3/5`, `error_order`; IronCalc `BITs`)

- The BIT functions are built-in in Excel 365, not ToolPak, and read each argument as an ordinary number: a
  logical is 1 or 0, written or from a cell; empty text (`=""`) is `#VALUE!`; a blank cell or a left-out
  argument is 0; numeric text is its number. The radix conversions, DELTA, GESTEP and ERF keep refusing a
  logical. The ToolPak logical refusal (`toolpakLogicalRefusal.ts`) is not touched.
- BITLSHIFT / BITRSHIFT (a right shift is a left shift by the negated amount, truncated):
  - a value of 0 shifts to 0, whatever the shift;
  - otherwise a shift past 53 places either way is `#NUM!`;
  - a left shift of 49 to 53 places moves every bit out of the 48-bit field and answers 0;
  - a left shift of up to 48 places that leaves the field is `#NUM!`, as now.

## Left out

`=BITAND("x",1/0)` (Excel `#VALUE!`, engine `#DIV/0!`): the cross-function order of a literal text before a
written error, also seen in ATAN2, QUOTIENT, MROUND, COMBIN; another cause.

## Design

- `engineeringArguments.ts`: `ordinaryNumber`, the reading above, beside `strictNumber`.
- `engineering.ts`: the BIT handlers read through `ordinaryNumber`.
- `engineering-math.ts`: `shiftedLeft` takes the zero value and the 49-53 place left shift.

## Verification

- Census of every golden holding a BIT function, `^`, POWER or SERIESSUM, old engine against new.
- Differential over generated (value, shift) pairs and argument kinds, old against new: every changed answer
  explained by the rules. Generator and property kept as a test.
