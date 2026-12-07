# GROUPBY field_relationship 1, a flat table (#1040)

Part of #680 and #619.

## Problem

GROUPBY's eighth argument, field_relationship, is read only as 0 (a hierarchy). Mac ja-JP Excel records 1
(a flat table), and the engine answers `#VALUE!` for it.

## Rule (from the recordings)

- 1 orders whole rows. sort_order is compared column by column in the order written, then every key column
  ascending breaks ties. A value column orders rows by their aggregate alone, with no outer levels.
- 0 keeps the hierarchy: each key sorted within the one before it, and a value column orders each level in turn.
- Grouping, the grand total (total_depth ±1), headers, filter and the refusal of a value column beside another
  are shared.
- A total_depth of 2 or more either way is `#VALUE!` with 1.
- Other values stay `#VALUE!`. A fraction stays `#VALUE!` as on main: unrecorded, and 0 is read strictly today.

## Approach

- `groupOrder.ts` (pure): the sort plan also keeps the columns in the order sort_order names them. A new
  table comparator orders groups by that list, then the keys ascending. Error keys still go last.
- `group-by.ts`: read field_relationship as hierarchy/table (else `#VALUE!`), refuse |total_depth| ≥ 2 for a
  table, and pass the relationship down to `orderedGroups`.

## Verification

- Recorded cases: the ja-JP `field_relationship_*` cases as a fixture, checked with `assertRecordedCase`.
- Census old vs new over all four targets: the field_relationship cases newly match, none lost.
- Old/new differential over generated GROUPBY calls with field_relationship 0: identical. With 1: old is
  always `#VALUE!`, and new matches a brute-force reference ordering of whole rows.
- Permanent generated test of the table order against that reference ordering (seed printed).
- Mutation checks on the comparator and on the depth refusal.
