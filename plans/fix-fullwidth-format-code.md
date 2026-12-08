# fix: a quote inside a text literal no longer ends it for the sheet passes (#1186)

## Problem

`tests/engine/test_formatCodeWidth.ts` fails with `FULLWIDTH_CODE_SEED=153200`: TEXT with a full-width
spelling of a code answers `#NAME?` where the half-width spelling answers `#VALUE!`.

The width of the code is not the cause. `halfWidthFormatCode` reads the full-width spelling as the
half-width one exactly. What differs is the number of `"` written in the code: the full-width spelling
closes a quoted literal with `＂` and so has one `"` where the half-width spelling has two. Minimised, the
failure needs no format code at all:

- `=LEN("a"":s!")` answers `#NAME?` (Excel: 5)
- `="x"" S!A1:S!A2"` answers `x" S!A1:A2` (Excel: the text as written)
- `="""A1:S!B2"` answers `"S!A1:B2`

## Root cause

The calculator writes a formula's literals in the evaluator's form (`internalLiterals`: a `"` inside text
becomes `\"`) before it evaluates it. The evaluator then runs passes written for Excel's form on that text again:
`withSheetedChainsWritten`, `withSheetNamedOnceAtEnds` and `withRangeChainsBounded` in
`evaluateKeepingBlanks`, and `withSheetNamedOnceAtEnds` after a choosing call or INDEX/OFFSET/INDIRECT is
resolved (`choiceRanges.ts`, `referenceCalls.ts`), and the chain read again when such a call's reference is
joined into a range naming a sheet (`joinedOnSheets`). They read a quote inside a literal as doubled, so
`"a\"` reads as a closed literal and the rest of the text as formula code: a `:` and a `!` after it read
as a range chain naming a sheet, and get rewritten.

## Fix

Pure modules (`evaluatorFormTokens.ts`, and `evaluatorFormReading.ts` for the pass wrappers) that read text in the evaluator's form for these passes: the
text with each literal's contents blanked (length kept, sheet names in apostrophes kept), so Excel's
reading of it sees the same literals the evaluator does, and tokens cut from that reading carrying the
text's own pieces. Every call site above goes through it; the text the passes rewrite stays the original.
The passes' Excel-form callers (the calculator before the literals are converted) are unchanged.

Excel's behaviour is not in doubt here: a literal's text is never read as a reference.

## Tests

- Pure function, both directions: literals with `\"`, `\\`, escapes, unclosed literals, sheet names in
  apostrophes, empty text, text without literals.
- Formulas: text holding a quote followed by sheet-reference text answers as written, and sheet passes
  outside literals still rewrite.
- Generated property: a literal of generated text, quotes and reference-like text included, answers
  itself (`="…"`) and its length (`LEN`).
- The seed from the issue kept as a fixed case in `test_formatCodeWidth.ts`.

## Verification

- Census old vs new over the goldens whose formulas hold a doubled quote or a backslash: none newly failing.
- Differential old vs new over generated formulas; every changed answer is a literal that was being
  rewritten.
