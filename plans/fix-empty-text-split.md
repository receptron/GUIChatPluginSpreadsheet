# fix: empty text and delimiters in TEXTSPLIT / TEXTBEFORE / TEXTAFTER, TEXT's empty format, ARRAYTOTEXT strict blanks

Issue #772. Part of #680.

## Rules (from recorded Excel answers; Microsoft's pages where they agree)

TEXTBEFORE / TEXTAFTER (`text-delimiters-math.ts`):
1. `instance_num` is snapped, then taken down (`-1.2` → `-2`), as INT does.
2. An empty delimiter matches at once (start for a positive instance, end for a negative one), before any length check.
3. With `instance_num` given: `#VALUE!` when it is 0, larger than the text's length, or every delimiter is longer than the text. With it left out none of these apply; empty text then has no match (`#N/A` / if_not_found).
4. `match_end`: a positive instance counts the end of the text as one more delimiter; a negative one counts the start.
5. Empty text is no longer answered as empty text up front (Microsoft's page says so; the recordings of a blank cell say otherwise).

TEXTSPLIT (`text-split-math.ts`):
6. Empty text is `#VALUE!`.
7. Any empty delimiter, in either list, is `#VALUE!` (argument errors still first).

TEXT (`text.ts`): 8. An empty format writes a negative number as `-`, anything else as empty text. Only this one line of the format path changes.

ARRAYTOTEXT (`value-text-math.ts`): 9. Strict format writes a blank cell of a range as nothing; a formula's empty text stays `""`.

## Verification
- Census over every golden calling these functions, old snapshot vs new: newly matching cases, none lost.
- Old-vs-new differential over generated text / delimiter / instance / flags combinations; each changed answer explained by a rule above. Generator and properties kept as a permanent test.
