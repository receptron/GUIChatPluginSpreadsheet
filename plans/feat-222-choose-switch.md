# feat: CHOOSE and SWITCH (#222)

Both were missing (#NAME?).

- `choose-math.ts` (pure): CHOOSE's position (truncated, #VALUE! outside 1–count); SWITCH's
  equality (texts without case, nothing across kinds: "10" is not 10) and how its arguments pair
  up, an odd one left at the end being the default.
- `choose.ts`: only the chosen argument is evaluated, and SWITCH evaluates case values only until
  one matches, so an error elsewhere never reaches the answer. No match and no default is #N/A.

Out of scope: CHOOSE over ranges as a table (`SUM(CHOOSE(2,A1:A3,B1:B3))`) — the choice is read as
one value, since answering a table would make CHOOSE spill. XOR waits for #208's argument reading.

Verification: tests/engine/test_chooseSwitch.ts; test_documentedFunctions.ts checks the README.
