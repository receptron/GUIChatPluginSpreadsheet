# fix: TEXT format codes with literals and sections (#200)

`TEXT(123,"0 ""USD""")` and `TEXT(-5,"0;(0)")` fell back to the bare number: `parseNumberPattern`
declined any code holding `"`, `\` or `;`.

`formatSections.ts` reads the two parts around the numeric core before it is parsed:

- `splitFormatSections` splits on `;` outside quotes and escapes; `chooseSection` picks
  positive;negative;zero as Excel does (a negative section gets the absolute value and writes its
  own sign; more than four sections is declined).
- `maskLiterals` replaces each `"..."` and `\x` literal with one private-use mark, so a `0`, `#`,
  `,` or `%` inside quotes is never a placeholder and a quoted `%` does not scale; `restoreLiterals`
  puts the text back. A section of literal text only (`0;"none"`) answers that text.

The two tests in test_textFormat.ts that pinned "declines a multi-section pattern / a quoted
literal" now assert the rendered text instead; the still-declined cases (`[Red]`, more than four
sections) replace them.

Out of scope: a format literal written in the formula itself (`"0 ""USD"""`) reaches the handler
with its `""` undecoded — that is the literal grammar of #201; the end-to-end test reads the code
from a cell. An empty section (`0;` for a negative) is still declined.

Verification: tests/engine/test_formatSections.ts (the formatting cases fail on main).
