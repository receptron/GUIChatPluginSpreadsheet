# Fix: distributions and counting functions element by element (#338)

## Problem

`=NORM.S.DIST(A1:A3,TRUE)`, `=FACT(A1:A3)`, `=COMBIN(A1:A3,1)` and the like answered `#VALUE!`. Excel spills one answer per element. #293 gave element-by-element evaluation to a listed set (`ELEMENTWISE_FUNCTIONS`), and the distribution and counting functions were not on it.

## Change

`STATISTICAL_ELEMENTWISE` in registry.ts joins the list. It holds the distributions, their inverses, CONFIDENCE.NORM/T, STANDARDIZE, PHI, GAUSS, FISHER(INV), GAMMA, GAMMALN, FACT, FACTDOUBLE, COMBIN, PERMUT, PERMUTATIONA and BINOM.DIST.RANGE: every argument takes one number or flag. Each compatibility name is listed beside its current name, because a call is matched by the name it is written with.

Left out are the functions that read a sample: T.TEST, F.TEST, CHISQ.TEST, Z.TEST, TRIMMEAN and FORECAST.LINEAR.

## Verification

- `tests/engine/test_elementwiseCalls.ts`:
  - the issue's cases;
  - a flag argument given as an array;
  - a compatibility name answering as its current name;
  - every "Same as X" name lifting exactly when X does;
  - a generated check, with the seed printed, that each element of F(range) is F(that cell), over every family.
- A differential against main over generated calls of every added name. Calls with only single values are identical. Calls with an array, which were `#VALUE!` before, now answer element by element.
