# fix: tests/ findings from the numeral work (#946)

- `tests/engine/test_numeralStyles.ts`: `digitsOf` captures nothing (oxlint consistent-function-scoping); move it to
  module scope before its `describe`. Body unchanged.
- `tests/engine/test_dollarYen.ts` and `tests/engine/test_formattedTextLength.ts` each defined the same
  `answerBeside(value, formula)` (jscpd clone). `formulaAnswers.ts` already exports `answerBeside(column, formula)`,
  which for a one-element column writes the same `[[{ v: value }, { v: formula }]]` sheet and reads B1. Call it with
  `[value]` and drop the local copies and the imports only they used.
- Proof: per-file test and pass counts identical before and after under fixed seeds; breaking DOLLAR (dollar text
  instead of yen) and the `[DBNum]` reading language fails all three files.
