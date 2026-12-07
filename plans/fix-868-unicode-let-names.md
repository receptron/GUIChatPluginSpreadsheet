# fix-868: LET and LAMBDA names with non-ASCII letters

Issue: #868. Part of #680.

## Problem

`=LET(é,2,é*3)` and `=LET(税率,0.1,100*税率)` answer `#NAME?`. Every reader of a LET or LAMBDA name spells a
name as `[A-Za-z_][A-Za-z0-9_.]*`, so a name holding a letter of another script is refused where it is bound
(`isValidName`) and missed where it is used (`substituteName`).

Excel's recordings (`let.golden.json`, Mac ja-JP / en-US and Win ja-JP) bind `りんご` and a long run of kanji.

## Excel's rule

Microsoft documents a name as: a letter, `_` or `\` first; then letters, digits, `.` and `_`; not a cell
reference (A1 or R1C1); and `C`, `R` alone are refused for defined names (LET and LAMBDA bind them, as recorded).
"Letter" is any script's letter. The recordings hold no full-width letters, full-width digits or names mixing
scripts, so those follow the documented rule as Unicode reads it: a full-width letter is a letter (`\p{L}`), a
full-width digit is a digit (`\p{N}`, so not first).

This is the same spelling #864 gave a bare sheet name (`UNQUOTED_SHEET_NAME`). So the rule becomes one shared
definition, `src/engine/nameCharacters.ts`:

- `WORD_CHARACTERS` (letters, digits, `_`: what `\w` is for ASCII), `NAME_CHARACTERS` (with `.`) and
  `NAME_SOURCE` (a name, as a regex source, `u` flag);
- `isNameSpelling(text)`; `characterBefore(text, at)` and `followsNameCharacter(text, at)`, which keep a
  surrogate pair (`𠮷`) whole; `matchesStartingNames` / `matchStartingName`, which drop a call's match that
  continues a longer name. All pure.

`sheetReference.ts` takes its `UNQUOTED_SHEET_NAME*` constants from it rather than spelling them again.

## Readers routed through it

- binding: `boundNames.isValidName` (LET names, LAMBDA parameters, union LET);
- substitution: `nameBinding` (identifier, the character before one, bare names, `LAMBDA(` written, grouping brackets);
- the name scanner `calledText` (names, the cell guard, "part of something longer", the sheet prefix);
- `functionValues` (a bare name);
- `functionName.nameStartBefore` (a call inside a longer name: `税SUM(` is no SUM call);
- the tokenizer `formulaTokens` (a word's characters);
- the guards that keep a function's name inside a longer name from being read as a call: `referenceCalls`,
  `choiceRanges`, `gridSizedReading`, `unionArguments`, `answersAlike`, `letCalculation`, `evaluator`'s
  "follows a name", `leftOperands`, `spillReference`, `referenceCase`, `criteriaShift`;
- existing Unicode copies of the same spelling (`evaluator`, `implicitIntersection`, `sheetRangeEnds`) import it.

For ASCII text `\p{L}` and `\p{N}` are `A-Za-z` and `0-9`, so an ASCII-only formula reads exactly as before.

The case-insensitive call patterns (`OFFSET(`, `CHOOSE(`, `ROWS(`, `LAMBDA(` …) keep their ASCII regex as it
was and pass their matches through `matchesStartingNames` instead of taking the `u` flag: under `i` and `u`
together a regex folds `ſ` to `s` and the Kelvin sign to `k`, so `=ROWſ(A:A)` would be read as ROWS.

Left out, deliberately:

- `\` in names: no recording, and the engine reads `\` inside quoted text as its escape; changing it would change
  ASCII formulas with no recording to check against;
- combining marks (`\p{M}`, Thai and Devanagari vowel signs): no recording; the sheet-name rule of #864 leaves
  them out too, and the two stay one rule;
- `translateFormula` (JS identifiers after names are written out), custom-function parameters, QUERY tokens and
  regex group names: not Excel names.

## Proof

- census2 old vs new over the LET / LAMBDA / name goldens (all locales): newly matching, none regressing;
- an old/new differential over generated names (ASCII, Japanese, accented, mixed, cell-shaped, R1C1-shaped,
  names shadowing a function, names ending in a function's name or a cell) in LET, LAMBDA, MAP / REDUCE / BYROW,
  named LAMBDAs and called values: every ASCII-only formula answers as before; each non-ASCII name answers what
  an ASCII stand-in answers; invalid names answer as before;
- permanent test `tests/engine/test_unicodeNames.ts`: the generator and the property, plus the rule's own cases;
- full engine suite and fixtures; the demo shows 10 for `=LET(税率,0.1,100*税率)`.
