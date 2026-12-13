# feat: UNICODE.NORMALIZE, HIRAGANA, KATAKANA (#1672)

`UNICODE.NORMALIZE(text, form)` gives a Unicode normalization form (NFC, NFD, NFKC, NFKD); `HIRAGANA(text)`
and `KATAKANA(text)` convert full-width katakana to hiragana and back. None is an Excel or Google Sheets
function.

## Ground truth

`tests/tools/generate_unicode_kana_reference.py` (Python 3.13's `unicodedata`, jaconv 0.5.0, a fixed seed)
writes `tests/engine/fixtures/unicode-kana-reference.json`:
- `unicodedata.normalize(form, s)` for generated strings drawn from characters that have a decomposition
  or compose (Latin with marks, Hangul syllables and jamo, half-width katakana, circled and parenthesised
  forms, ㈱, ligatures, full-width forms, CJK compatibility ideographs) and random assigned code points;
- `jaconv.kata2hira` / `jaconv.hira2kata` for generated strings of kana and other text;
- `unicodedata.unidata_version`, written beside them.

JavaScript's `String.prototype.normalize` follows the runtime's ICU, whose Unicode version can be newer
than Python's. The generator draws only characters assigned in Python's Unicode version, so every
fixture string normalizes the same in both. A one-off sweep over every code point, each form, records
which characters differ between the two versions; the PR names them.

## Design

- `kana-conversion-math.ts`: jaconv's two tables (its `HIRAGANA` and `FULL_KANA` lists, paired by
  position), applied character by character. ヴ↔ゔ, ヵ↔ゕ, ヶ↔ゖ, ヽ↔ゝ and ヾ↔ゞ convert, as in jaconv;
  ヷ, ヸ, ヹ, ヺ, ヿ, ゟ and half-width katakana have no counterpart there and are kept.
- `unicode-normalize-math.ts`: the form names, read without regard to case; an unknown form is null.
- `unicode-text.ts` registers the three, element by element over arrays (elementwiseFunctions.ts).

## Decisions

- Half-width katakana is not widened by HIRAGANA (jaconv does not); `HIRAGANA(UNICODE.NORMALIZE(A2,
  "NFKC"))` widens it first. The README says so.
- `form` is required, as Python requires it; an unknown form is `#VALUE!`. A number is read as its text,
  as the other text functions read one; an error is the answer.
- SYSTEM_PROMPT is frozen: the sentence goes to #1274.

## Tests

`tests/engine/test_unicodeKana.ts`: the fixture through formulas; errors both ways (unknown form, argument
counts, errors in arguments); arrays; properties over generated strings with a printed seed
(`UNICODE_KANA_SEED`): each form is idempotent, NFC of NFD is NFC, KATAKANA(HIRAGANA(s)) keeps every
character jaconv pairs.
