# fix: CONVERT units — SI_at, pc as pico-calorie, kelvin prefix against Rankine/Réaumur (#882)

Part of #680 (census row "CONVERT units").

## Rules (from the recorded goldens)

1. `SI_at`: a pressure unit of 98066.51 Pa that takes a decimal prefix like the other metric pressure rows.
2. A name can have several readings: the exact unit first, then each prefix plus a unit that takes one.
   CONVERT keeps the first pair of readings whose groups agree, trying the from-side readings in order and,
   for each, the to-side readings in order. Today only `pc` (parsec, pico-calorie) has two readings.
3. Among temperatures only kelvin takes a prefix. The prefix applies when both scales are C, F or K and is
   ignored when either side is Rankine or Réaumur.

## Change

- `unitTable.ts`: add the `SI_at` row.
- `unitConversion.ts`: `unitReadings(name)` lists every reading; `convertUnits` picks the first agreeing pair
  (a small pure helper). Temperature scales carry whether they honour kelvin's prefix; the conversion uses
  scale 1 for both sides when one does not.

## Proof

- Census old vs new over the formulon `convert` goldens (all locales present) and IronCalc CONVERT workbooks:
  the recorded cases newly match, none that matched before fails.
- Old/new differential over generated unit names and values: a changed answer must be one the rules above
  explain (old `#N/A` with a second reading or `SI_at`; or a prefixed kelvin against Rank/Reau).
- Permanent tests: the recorded cases; the property that every name's first reading is what CONVERT used
  before when the groups agree; round trip holds for every pair, including prefixed kelvin with Rank/Reau.
