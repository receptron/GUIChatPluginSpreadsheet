# Refuse REGEX patterns that can backtrack without end (#396)

## Problem

`=REGEXTEST(REPT("a",24)&"b","^(a+)+$")` takes seconds, and each further `a` doubles it. JavaScript's
RegExp has no time limit and the engine calculates synchronously, so the page and `presentSpreadsheet`
freeze.

## Approach

A static check before compiling, `backtracksWithoutEnd` in `src/engine/functions/regexRunaway.ts` (pure):

- Parse the JavaScript-syntax pattern into atoms, positions and groups, each with its repeat.
- An atom's characters are the probe characters (printable ASCII, white space, a few beyond) a RegExp
  of that atom alone matches, with the pattern's case flag.
- Walk every node with what can follow it. Inside a group matched more than once, a node of varying
  length that can take what follows it — the next repeat's start included — splits matches in more than
  one way; so do alternatives starting with the same character. Outside a repeat, each such piece
  multiplies the work by the text's length, so more than a few are refused too.
- `compiledPattern` returns null for such a pattern, which the functions answer as `#VALUE!`.

Rejected: running the match in QuickJS with its interrupt (the engine is synchronous and QuickJS loads
asynchronously, only for workbook functions); limiting text length (exponential cases hang at a few
dozen characters).

## Tests

`tests/engine/test_regexRunaway.ts`: named patterns both ways, the functions' answers, and a generated
check that every generated pattern the guard lets through finishes quickly over texts built to make it
backtrack (seed printed).
