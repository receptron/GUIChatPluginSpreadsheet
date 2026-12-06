# NUMBERVALUE: separators, percents, digits and the rest read as VALUE reads it

Part of #680 (row 1 of the census refresh). Part of #685. Issue #774.

## Rule (from Excel's recorded answers)

- The separators are the first character of each argument. One character used as both, or an explicit empty decimal separator, is #VALUE!.
- A left-out group separator is `.` when the decimal separator is `,`, and `,` otherwise.
- ASCII spaces are removed. Separators are matched in the text as written, so a full-width comma is no `,`, and an Arabic-Indic digit given as the separator is one.
- The text splits at the decimal separator (two of them are #VALUE!). Group separators before it are dropped; one after it is #VALUE!. The pieces join with `.`.
- Trailing ASCII percents come off and each divides by 100 (a full-width `％` stays for VALUE). Nothing left is 0. What is left, with Arabic-Indic, Thai and Ethiopic digits as digits, is read as VALUE reads text. VALUE judges full-width forms, other spaces, brackets, a leading percent, currencies, dates and times.
- VALUE and arithmetic read spaces between a sign and a plain or grouped number (`- 5`, and so `NUMBERVALUE("-　5")`).
- In VALUE's brackets, `¥` may stand before them as `$` does (`¥(1)`), read in ja-JP only; the engine follows ja-JP (decided on #685).

## Design

- `src/engine/numberText.ts`: `numberValueOf(text, decimal, group, readText)`, VALUE's reading injected so the rule stays pure. The digit and space rules live in it.
- `src/engine/numericCoercion.ts`: `formulaNumberText` reads a sign, spaces and a number.
- `src/engine/functions/text.ts`: VALUE's reading of text as a named function (`valueTextNumber`) that VALUE and NUMBERVALUE both call; `¥` joins `$` before the brackets.
- `src/engine/functions/number-text.ts`: the left-out group separator follows the decimal one.
- Typed cell input is not touched.

## Left for later

VALUE's comma groups (`1,2345` read, `0,123` refused), and with them `NUMBERVALUE("1，2345")`.

## Verification

Census old against new over every recorded case; a generated old-against-new differential over NUMBERVALUE with generated text and separators; tests in both directions.
