# fix #803: two-argument engineering functions read their second argument first

Part of #680 (row "Which argument's error wins, per function").

## Rule

DEC2BIN/OCT/HEX, BIN2HEX/OCT, HEX2BIN/OCT, OCT2BIN/HEX, GESTEP and RANDBETWEEN read their second argument
before their first, as DELTA already does. For the radix conversions the second argument is `places`, and it
is checked on its own (truncated, from 1 to 10, else #NUM!) before the number is read: `DEC2BIN("FF",0)` is
#NUM!. Whether the number fits in its places stays the last check (`DEC2BIN(243,3)` is #NUM!).

## Design

- `engineering-math.ts`: `placesWidth(places)` (pure) — the truncated width, null when left out, #NUM! outside
  1..10; `writeInRadix` takes the width it answers.
- `engineeringArguments.ts`: `readSecondFirst(readFirst, readSecond)` (pure over the two reads) — the second
  read, then the first; the first failure is the answer.
- `engineering.ts`: DEC2X and X2Y read places (and its width) first; GESTEP goes through `readSecondFirst`
  as DELTA does.
- `random.ts`: RANDBETWEEN reads top, then bottom.

## Verification

- Census old vs new over every golden holding these functions: the recorded cases newly match, none stops matching.
- Differential over generated calls (each argument clean / error cell / error calculation / text / logical /
  out of range, written or referenced): every changed answer is a call where both arguments fail and the
  second's failure now wins.
- Harvest the generator and property as a permanent test.
