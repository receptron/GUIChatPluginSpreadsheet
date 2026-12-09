# The axis-edit property checks its refused share on a fixed seed (#1339)

`tests/core/test_workbookEditsAxisProperty.ts` asserts, on the clock's seed, that more than `CASES / 20`
of its generated calls are refused and more than `CASES / 4` applied. `AXIS_EDITS_SEED=961683` refuses
exactly `CASES / 20` and fails, though every call agreed with the model.

## Which side is wrong

The property. Each call is drawn independently, so a seed's refused count is binomial around the
generator's refusal rate; a seed sweep shows the spread a binomial of that rate has. Any bound under the
mean is then crossed by some clock seeds by chance alone, at a rate set by the bound. Whether the
generator exercises both outcomes is a property of the generator, not of the seed.

## Change

- The calls of one seed are checked by one function, `checkedCalls(seed)`, which returns how many were
  applied and refused. Every correctness assertion is unchanged.
- The clock-seeded run checks every call as before, and keeps a coverage bound: applied above `CASES / 4`
  as before, refused above `CASES / 60`. That refused bound lies so far into the binomial's lower tail at
  the generator's rate that no seed reaches it by chance, yet it still catches a generator whose refusals
  dwindle.
- A second case runs the generator from a fixed seed and keeps the bounds `CASES / 4` applied and
  `CASES / 20` refused, now deterministic: it fails only if the generator changes.

## Verification

The reported seed fails on main and passes here; a seed sweep (1–3000 plus the reported one) before and
after, with the refused counts' spread.
