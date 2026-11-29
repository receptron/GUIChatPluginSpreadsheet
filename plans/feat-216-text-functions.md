# feat: text functions (#216)

CHAR, CODE, UNICHAR, UNICODE, CLEAN, REPT, TEXTJOIN, TEXTBEFORE and TEXTAFTER were missing (#NAME?).

- `text-characters-math.ts` (pure): CHAR / CODE by Windows-1252 (Excel for Windows), UNICHAR /
  UNICODE by Unicode, CLEAN, REPT, and the 32767-character cell limit.
- `text-delimiters-math.ts` (pure): TEXTJOIN's delimiters taken in turn; TEXTBEFORE / TEXTAFTER's
  instance (negative from the end), match_mode, match_end and if_not_found.
- `text-characters.ts`: each argument read with its error as the answer — unlike the existing text
  functions, which read an error cell as its text (filed separately). A range is read with a blank
  cell as "", a table cell by cell.

Out of scope: CODE of a character outside Windows-1252 is 63 whatever the locale (Excel on a
Japanese system answers its Shift-JIS code).

Verification: tests/engine/test_textCharacters.ts; test_documentedFunctions.ts checks the README.
