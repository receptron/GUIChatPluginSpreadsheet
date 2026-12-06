# Number text: a leading percent, euro, yen and US$ amounts

Part of #680 (row 1 of the census refresh). Part of #685. Issue #756.

## Rule (from Excel's recorded answers)

- A percent may stand before the number (`%5`, `%-5`), inside brackets (`(%5)`) or after them (`(5)%`); one percent at most.
- An amount may be written in euros (`€23`, `23€`), yen (`¥1,234`) or `US$1`, a sign before the currency (`-¥1234`) or after it, not both; in brackets it is negative.
- No percent beside a currency (`¥1%`, `$(5)%`); `NT$`, `R$`, a trailing `$` stay no number.
- Yen and `US$` are read in ja-JP only; the engine follows ja-JP (decided on #685).

## Design

- `src/engine/amountText.ts` (pure): `amountTextValue(text, readNumber)`, the number reader injected.
- `src/engine/numericCoercion.ts`: `formulaNumberText` = `parseNumericString` (a cell's typing, unchanged) then `amountTextValue`. `valueOfText` (arithmetic, criteria, `toScalarNumber`) uses it.
- `src/engine/functions/text.ts`: VALUE's bracket form reads a trailing percent and uses `formulaNumberText`.
- Typed cell input keeps `parseNumericString` and is unchanged.

## Left for later

NUMBERVALUE's own separator, percent and currency rules; mixed fractions (`¥1 1/2`).

## Verification

Census old against new over every recorded case; generated old-against-new differential over VALUE, `"…"+0`, EXP/SIGN, COUNTIF criteria and typed cells; `tests/engine/test_amountText.ts`.
