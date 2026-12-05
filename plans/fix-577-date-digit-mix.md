# TEXT with a section mixing date codes and digit placeholders is #VALUE! (#577)

## Problem

`TEXT(41181,"mm###")` answered `mm41181`: the date reader declines a code holding `#`, so the number reader wrote `mm` as text. Excel answers `#VALUE!`.

## Ground truth

- IronCalc's `xlsx/tests/calc_tests/TEXT/TEXT.xlsx` (saved by Excel), sheet DATES, column G: `mm###` is `#VALUE!` on every row, including serials TEXT can render as dates.
- formulon (`src/eval/text_format/number_format_section.cpp`) and IronCalc (`base/src/formatter/parser.rs`) both reject a section holding a date token and a digit token, not only `mm###`.
- Microsoft's number-format documentation: letters other than the listed display characters must be quoted or escaped, so an unquoted `d`, `m`, `y`, `h` or `s` is a date or time code.

## Rule

`src/engine/mixedFormatCode.ts`, pure:
- `mixesDateAndDigits(section)`: true when one section, its quoted or escaped text, colours, conditions and other brackets aside, holds a date or time letter (`y m d h s`, elapsed `[h]`, `[mm]`, `[ss]`, the meridiem `AM/PM` or `A/P`) and a digit placeholder (`0 # ?`). The `0`s of a fraction of a second (`ss.000`) belong to the date code.
- `chosenSectionMixes(value, format)`: the same for the section TEXT formats `value` with. A mix in another section does not matter.

`src/engine/functions/text.ts`: TEXT answers `#VALUE!` when the chosen section mixes.

## Changed behaviour

Unquoted date letters beside digits were written as text before: `TEXT(2,"0.00 d")` was `2.00 d` and `TEXT(1234.5,"$#,##0.00 USD")` was `$1,234.50 USD`. Both are `#VALUE!` now, as both reference implementations answer. Neither has a recorded Excel answer of its own. Quoting the text (`"0.00 ""d"""`) or escaping it (`0.00 \d`) writes it as before. Letters that are no date part (`kg`, `x`, `t`) are unchanged.

## Left alone

- A cell's display format reads through `formatter.ts`, unchanged: a stored workbook's cell keeps its display.
- Era letters (`g`, `e`, `b`), which formulon also counts as date tokens, are not flagged: in en-US `E` is also the scientific exponent, and no recorded answer separates the two.
- Unquoted letters that are no date part (`0 kg`) keep being written as text. IronCalc rejects some of them; no recorded Excel answer settles which.
