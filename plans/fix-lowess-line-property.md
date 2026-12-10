# fix: LOWESS straight-line property under robustness passes (#1513)

The seeded property "reproduces a straight line" in `tests/engine/test_lowess.ts` draws robustness
iterations too. On an exact line every residual is rounding-sized, so the robustness weights come
from rounding and the fit may leave the line slightly (statsmodels rounds differently; the README
and the reference fixture already set this case apart).

Fix: run the straight-line property with iterations 0, where the local weighted line reproduces a
line exactly; keep generated iterations in the other properties. Verify with the failing seed
(`LOWESS_SEED=195687`) and a sweep of seeds.
