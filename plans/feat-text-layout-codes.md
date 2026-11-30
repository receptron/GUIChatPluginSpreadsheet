# feat: TEXT layout codes (#275)

## Problem

TEXT ignored or garbled `_x`, colours, `[$sym-locale]`, the `@` text section and `General`.
`=TEXT(43832,"yyyy-mm-dd;@")` (the code Excel writes for its own date formats) showed
`2020-01-02;@`, and the accounting format `#,##0.00_);(#,##0.00)` fell back to the bare number.

## Change

- `formatSections.ts`
  - The code reader treats `_x` as a literal space, a colour (`[Red]`, `[Color1]`–`[Color56]`) as an
    empty literal, and `[$sym-locale]` as the literal `sym`. Other brackets (conditions, `[h]`)
    stay code, so the readers still decline them.
  - `splitTextSection`: the fourth section, or a last section holding an unquoted `@`, is the text
    section. A code that is only a text section leaves a number to General.
  - `renderTextSection` writes text through it.
  - `plainCode` rewrites every literal as a quoted one, so the date reader (which knows only `"…"`
    and `\x`) reads the new literals too.
- `textDateFormat.ts`: `parseDateFormat(format, serial)` reads the date code of the section the
  serial falls in. The cell display can use it for #276.
- `textFormat.ts`: `formatWithPattern` skips the text section and writes `General` in its section.
- `functions/text.ts`: TEXT writes a text value through the text section.

## Out of scope

- The cell display formatter (#276).
- Placeholders around literals, `?`, the scaling comma, scientific, fractions, `[h]`, conditions,
  and `*x` fill (later PRs).

## Verification

- `tests/engine/test_textLayout.ts`: each rule in both directions, the engine formulas from the issue,
  and a generated property (`plainCode` changes nothing a code writes, however often it is applied).
