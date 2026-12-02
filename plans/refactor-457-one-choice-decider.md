# refactor: one place decides what a choosing function picks (#457)

## Goal

`unionCalls.ts` (#424) and `blankChoice.ts` (#455) each decide, on their own, which argument IF, IFS, CHOOSE, SWITCH, IFERROR and IFNA pick. `choiceOutcome.ts` (#456) is the decision the functions themselves answer from. Route the other two through it, with no change in any answer.

## Approach

- `unionCalls.ts`: IF, IFS, CHOOSE and SWITCH choose through `ifOutcome`, `ifsOutcome`, `chooseOutcome` and `switchOutcome`, with a reader that evaluates each deciding argument once.
  - A deciding value the old reading took as deciding nothing still decides nothing here: a table, an empty value, and for CHOOSE an index that is no number.
  - These cases are kept so that no answer changes. Where they disagree with the function itself, that is a separate fix.
- `blankChoice.ts`: IFERROR and IFNA decide through `iferrorOutcome` and `ifnaOutcome`, after the same pre-filter. The call is parsed by `callParts` (one parser), not a copy of it.
- `ifsOutcome` no longer reads a trailing condition that has no value. The IFS handler refuses an odd count before it decides, and `chosenReading` refuses one too, so only the union reading can reach it. That reading never evaluated it.
- Staying where it is: #455's read-ahead rule (`evaluatesAlike`: RAND, NOW, workbook functions are never evaluated ahead). It decides *whether* to evaluate ahead at all, a question `choiceOutcome` does not answer.

## Verification

- Function-level differential: the old `unionCalls.ts` and `blankChoice.ts`, copied verbatim, against the new ones. Generated calls and an injected evaluation, comparing the answer and the sequence of evaluations.
- Engine-level differential against main over generated formulas.
- Mutate each edited line to confirm the harness sees it.
- The generator and the property become a permanent test.
