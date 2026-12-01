# feat: REGEXTEST, REGEXEXTRACT and REGEXREPLACE

## Goal
Add Excel's three regular-expression functions.

## Design
- `functions/regex-math.ts` (pure rules):
  - `compiledPattern`: JavaScript RegExp in Unicode mode, with PCRE2's leading `(?i)`, `(?P<name>`, `\A` `\z` `\Z`, `\x{..}`, escaped symbols and a `]` first in a class written in. A pattern that does not compile is null, which becomes `#VALUE!`.
  - `regexTest`; `regexExtract` (mode 0 first match, 1 every match as a column, 2 first match's groups as a row; no match `#N/A`); `regexReplace` (occurrence 0 all, n nth, -n nth from end, past the matches unchanged; `$n`, `${n}`, `${name}`, `$$` expanded by hand so only the picked matches change).
  - `modeOf`: case_sensitivity 0/1 and return_mode 0/1/2, anything else `#VALUE!`.
- `functions/regex.ts`: handlers, reusing `textArg` (now exported from text-characters.ts) and `optionalNumberArg`. REGEXREPLACE reads an empty replacement as `""` and is flagged `readsTrailingEmpty`.
- `registry.ts`: the three functions are elementwise, like the other text functions.
- `arrayEvaluation.ts`: an element whose answer is a table (REGEXEXTRACT modes 1 and 2 over a range) is its first cell, where it was `#VALUE!`. REGEXEXTRACT is the only elementwise function that spills, and a differential run over every other elementwise function, range arguments included, answers the same.
- README: the Text list and a paragraph on the pattern subset.

## Known limits
- PCRE2-only syntax is `#VALUE!`.
- Catastrophic backtracking is not cut short. JavaScript has no match timeout, and a worker per call is not cheap.

## Tests
`tests/engine/test_regexFunctions.ts`: each mode and argument rule, invalid patterns, elementwise over a range, and generated properties:
- REGEXREPLACE with a literal pattern equals SUBSTITUTE;
- REGEXTEST agrees with REGEXEXTRACT finding a match;
- replacing the nth occurrence changes only that one.
