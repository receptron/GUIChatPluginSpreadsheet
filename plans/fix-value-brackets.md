# fix: VALUE reads an accounting negative in brackets (#311)

`parseValueText` (functions/text.ts): a text that is one bracketed number, with currency signs
anywhere, reads as the negative of the number inside. A sign inside the brackets, nested brackets
or nothing inside is #VALUE!. Text without brackets reads as before.

Out of scope: text coerced in arithmetic (`="(12)"+1`), which goes through the shared number reader.

Verification: a differential of `parseValueText` against main over generated text, half of it
bracketed. Every change is a bracketed text reading as the negative of what main read inside.
`tests/engine/test_valueBrackets.ts`.
