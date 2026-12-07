# A locale tag in a date code names months, weekdays and AM/PM in its language (#841)

Part of #680.

## Problem

`TEXT(DATE(2024,3,1),"[$-407]mmmm")` is `März` in Excel and `March` here. The locale tag `[$-…]` (a hex LCID or a language tag) chooses the language of the names a date code writes; the engine reads the tag only for a currency symbol and a numeral system. Recorded in formulon's `locale_tokens` goldens, alike in Mac en-US, Mac ja-JP and Windows ja-JP.

## Approach

- `src/engine/localeNames.ts` (pure): the first section's tag to the names of its language, or null for English. A hex tag keeps its low 16 bits (the LCID; higher bytes choose a calendar or numerals); a language tag is read up to a `,` and matched on its language and script/region. Name tables for the languages the recordings cover: ja, de, fr, it, nl, es (Spain, Mexico), pt-BR, ru, ko, th, zh-Hans, zh-Hant.
- A variant of a language the recordings show alike (de-CH, fr-BE, it-CH, nl-BE) takes that language's names; Spanish other than Mexico takes Spain's, Chinese takes zh-Hans unless Taiwan, Hong Kong, Macau or `Hant`, Portuguese takes Brazil's. These fallbacks are assumptions where no recording exists.
- `textDateFormat.ts`: `parseDateFormat` reads the names from the first section, as `numeralDigits` reads the numeral system, so a tag applies to every section and a tag in a later section does nothing. `renderDatePattern` writes `mmm`/`mmmm`/`ddd`/`dddd` and the `AM/PM` markers from them; `A/P` keeps its letters.
- TEXT and the cell display both go through `parseDateFormat`/`renderDatePattern`.

## Left out

Calendars from the LCID's high bytes, `e`/`b` per locale, numerals in date fields, `[$-F800]`/`[$-F400]`, refusing malformed tags, `[$-ja-JP-x-gannen]`.

## Verification

- census2 old against new over every golden: the `lcid_names_*`, `lcid_regional_variants`, `lcid_language_names` cases newly match; none stop matching.
- Old against new over generated date codes and serials, with and without tags: answers change only where a tag of a covered language precedes a name or AM/PM.
- `tests/engine/test_localeNames.ts`: the recorded rows, and the generated property (without a tag, or with an English or unknown tag, the answer is the untagged one; with a covered tag, the only differences are name and marker fields).
