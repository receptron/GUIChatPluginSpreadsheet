# Fix: an early calculation that read past a deferred table waits for that table (#514)

## Rule

Outside loops, the calculated sheet is a fixed point: every formula's answer equals the formula
evaluated again over the final values of the cells it reads.

## Cause

A table calculated early (`probeTable`, spillProbe.ts) is undone when it read a cell still being
calculated. A probe that read where a *deferred* table may spill read nothing there either, but it
read no cell being calculated itself, so it was kept with an answer built on the table's absence.

## Change

- `CalculationInProgress` gains the cells that reads past a deferred table wait for, noted while a
  probe runs.
- `probeTable` counts those as blocking too, filtered as its own reads are: a probe that read past
  a deferred table waiting for a cell being calculated before the probe began is undone and
  deferred, and is calculated again in its turn.
- A read past a table being calculated (a loop, #505) is unchanged.

## Verification

- The issue's sheet, one sheet and split across two.
- A generated property: over workbooks with chains, tables and early calculations, on one sheet and
  split, every formula cell outside a reported loop equals its formula re-evaluated over the final
  values.
- Main against the branch over generated workbooks: every changed workbook is a fixed point on the
  branch and was not on main.
- The plugin entry point driven once.
