# fix: FORMULATEXT answers the formula as Excel stores it (#706)

Part of the #680 census (row 19).

## Goal

`=FORMULATEXT(B1)` with B1 `=sum(1,2)` answers `=SUM(1,2)`, as Excel does. The cell itself keeps the text typed; only FORMULATEXT's answer changes.

## Approach

A pure function, `src/engine/storedFormula.ts`, rewrites a formula's text token by token over `formulaTokens` (the tokenizer `readAsExcel` reads with), so string literals and quoted sheet names are never touched. Each rule is one a recorded Excel case pins:

- A known function name before `(` is upper-cased (`sum(` → `SUM(`, `false()` → `FALSE()`).
- A cell or column reference is upper-cased (`a2`, `$c$2:d3`, `c:c`, `a$2`).
- An unquoted sheet name that names a sheet of the workbook takes the workbook's spelling (`sheet1!` → `Sheet1!`).
- `TRUE` / `FALSE` and error literals are upper-cased.
- Any other name — an unknown function, a LET or LAMBDA parameter — keeps the spelling it first appears with (`FOO(1)+fOo(2)` → `FOO(1)+FOO(2)`, `let(x,1,X+1)` → `LET(x,1,x+1)`).
- A number literal is written as General writes it (`.5` → `0.5`, `1e3` → `1000`, `1.50` → `1.5`).
- A unary `+` that opens the formula directly before a number is dropped (`=+1` → `=1`).
- Spaces directly before a `,` are dropped; every other space and line break stays.

The FORMULATEXT handler routes its answer through it; the length limit is checked on the answer.

## Left out

- `=r2c1`: Excel turns it into `$A$2`; the engine reads it as a name, so the text would disagree with the value.
- The `_xlfn.` prefix: the engine answers `#NAME?` for it.
- `INDEX(FORMULATEXT(A1:A2),2)`: lifting over a range is a different rule.
- ja_JP localized names (`DOLLAR` → `YEN`).
- Dropping needless quotes around a sheet name.

## Verification

- Census over the FORMULATEXT goldens, old against new: the cases newly matching, none lost.
- Differential over generated formulas: old FORMULATEXT (text as typed) against new; every difference explained by one rule above; the generator and the property kept as a test (text inside quotes unchanged; the rewrite is idempotent; the formula evaluates to the same value).
