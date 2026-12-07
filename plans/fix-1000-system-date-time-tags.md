# System date and time tags (#1000, part of #680)

A first section whose locale tag is a system date tag (`[$-F800]`, `[$-x-sysdate]`, any LCID whose low 16
bits are `F800`) writes the host's long date in place of its own code; a system time tag (`[$-F400]`,
`[$-x-systime]`, low bits `F400`) writes the host's time. The host is Mac ja-JP, the reference for locale
splits: `yyyy"年"m"月"d"日" aaaa` and `h:mm:ss`.

## Rule

`systemDateTimeTag.ts`, pure: a format code in, a code out.

- Only the first section counts, as for every other tag: a later section's tag is ignored, and the other
  sections stay as written (recorded `TEXT(-5,"[$-x-sysdate]0;0")` is `5`).
- The first section is rewritten to its colour and condition brackets followed by the system code. The tag
  and the code after it go: recorded `[$-10F800]dddd` writes the whole long date.
- A first section that is the text section (holds an `@`) is left alone.
- A code with no system tag in its first section comes back unchanged, character for character.

## Callers

- TEXT, after its refusal check (a system tag after a language, `[$-ja-JP-x-sysdate]`, stays refused).
- The cell display (`formatNumber`) and `isDateFormat`, so a cell formatted `[$-F800]` shows the date and is
  read as a date.

## Proof

- Census old vs new over every golden of the four targets: the Mac ja-JP and Win ja-JP time cases and the
  Mac ja-JP date case newly match; none lost.
- Differential over generated format codes (tags, sections, colours, conditions, quoted text) and values:
  every changed answer has a system tag in its first section.
- Permanent generated test with a printed seed: a code without a system tag is returned unchanged; with one,
  the first section's answer equals the system code's.

## Left as is

The Mac en-US and Win ja-JP spellings of the system date (locale split, recorded on #680).
