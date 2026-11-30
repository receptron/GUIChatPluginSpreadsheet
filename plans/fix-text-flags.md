# fix: text given as a flag or a count (#309)

A sweep over every registered function, with text in each argument position that reads a number
or a flag, found the flags read through three readers (`distribution-args`, `table-args`,
`regression`) that coerced any text to a logical value, and REPLACE reading its numbers its own way.

- `logicalValues.ts`: `flagOf`, the rule IF already reads with (`logicalOf`), with "nothing" FALSE.
- `registry.ts`: `flagArgument` reads an argument with it (written empty or a blank cell: FALSE).
- The three flag readers use `flagArgument`; REPLACE uses `numberArgument` (#303).

Positions that take any value (IF's branches, pad_with, if_empty, if_not_found, delimiters, format
text) are untouched, as are text-in-ranges rules (#259).

Verification: a differential of old against new over generated flags and counts. Every change is to
`#VALUE!` and has a text argument. Tests: `tests/engine/test_textFlags.ts`.
