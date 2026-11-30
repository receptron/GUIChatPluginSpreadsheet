# feat: VARA, VARPA, STDEVA, STDEVPA (#331)

`functions/descriptive.ts`: the four read their arguments with the reader AVERAGEA, MAXA and MINA use
(`overValuesCountingText`: text in a reference 0, TRUE/FALSE 1/0, a blank left out; a value written
directly as SUM reads it) and apply `sampleVariance` or `populationVariance`, as its square root for
the STDEV ones.

Tests: `tests/engine/test_spreadCountingText.ts`, Microsoft's examples and a generated comparison with
VAR.S, VAR.P, STDEV.S and STDEV.P over the counted values.
