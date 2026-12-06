# fix: an argument written empty in a scalar place of a built-in function (#645, third part)

## Defect
An empty argument in a scalar place of an ordinary built-in function, `=DAYS(,5)`, `=WEEKDAY(10,)`,
`=QUARTILE({3,4,6,7},)`, answers `#ERROR!` (a last one is dropped, and the call then has too few
arguments), `#VALUE!` (a middle one reaches the handler as text), or the default (`=WEEKDAY(10,)` is 3).
Excel reads it as a value written there: 0 in a number place, `""` in a text place, or, for
TEXTJOIN's `ignore_empty`, TRUE.

## Census
Every formulon-recorded formula (all Mac/Windows targets, deduplicated) that writes an empty argument
was run through the engine and its mismatches grouped by function and reading. Only functions with a
recorded case enter the table; the rest stay unchanged and are listed in the PR.

## Rule (data)
`src/engine/emptyArgumentRefusal.ts` already says, per ToolPak function, which places refuse an empty
argument and which read it as left out. It gains a third per-place fact: the literal an empty argument
in that place reads as (`EMPTY_PLACE_READINGS`). The evaluator writes those literals in before the
arguments are handed over, so a last one is no longer dropped and a middle one reaches the handler as
the value.

## Verification
- Tests both ways: each listed place with the argument empty, and with its literal written out.
- A fixture of the recorded cases, with a test running them.
- Old/new differential over generated calls with empty arguments to every registered function: every
  changed answer is a listed place, and equals the old engine's answer with the literal written there.
