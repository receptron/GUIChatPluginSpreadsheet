# BAHTTEXT (part of #468)

`BAHTTEXT(number)` answers `#NAME?` today. Excel writes a number as Thai text, in baht and satang.

## Rules (`src/engine/bahtText.ts`, pure)

- The number is rounded to two decimals as ROUND rounds. The whole baht are written, then `บาท`; then `ถ้วน` when there are no satang, or the satang written and `สตางค์`. With no baht, only the satang are written. Zero is `ศูนย์บาทถ้วน`, and a negative number starts with `ลบ`.
- Digits are read in groups of six from the right, joined by `ล้าน`, so 1E12 is `หนึ่งล้านล้าน`. Within a group:
  - each digit is followed by its place (`แสน`, `หมื่น`, `พัน`, `ร้อย`, `สิบ`);
  - a 1 in the tens is `สิบ` alone, and a 2 is `ยี่สิบ`;
  - a 1 in the ones is `เอ็ด` after any other digit of its group, or in a group after the first (1,000,001 is `หนึ่งล้านเอ็ด`).
- Evidence: Microsoft's BAHTTEXT page, and the answers three Excel builds gave in formulon's oracle tests (Apache-2.0): Windows 2019, Windows 365 and Mac 365.

## Arguments

The number is read as DOLLAR reads it: an error is the answer, and text that is no number is `#VALUE!`. BAHTTEXT goes element by element over an array, as DOLLAR does.

## Tests (`tests/engine/test_bahtText.ts`)

- Microsoft's example.
- The answers the three Excel builds recorded.
- The place rules: 10, 12, 20, 101, 111, 1,000,000, 1,000,001 and the satang.
- Generated property: a reader of Thai numerals in the test reads the answer back to the rounded number, for numbers across every group size, with and without satang, of both signs.

## README

BAHTTEXT joins the Text list.
