# CONVERT (part of #468)

`CONVERT(number, from_unit, to_unit)` answers `#NAME?` today.

## Rules

- **Units (`src/engine/unitTable.ts`, data):** every unit on Microsoft's CONVERT page, in its group, with its size in the group's base unit. Each size is the one Excel gives for `CONVERT(1, unit, base)`, as recorded in IronCalc's `CONVERT.xlsx` test workbook (saved by Excel, with Excel's cached answers).
- **Names (`src/engine/unitConversion.ts`, pure):** a name is matched exactly, with case.
  - Failing that, it is read as a prefix and a unit that takes prefixes: the decimal prefixes (`da` or `e` for ten), and the binary prefixes (`ki` … `Yi`) on bits and bytes only.
  - A prefix on a squared or cubed unit (`km2`, `cm^3`) is squared or cubed with it.
  - Which units take a prefix follows the recorded workbook where it answers (`Mmph` and `Muk_pt` work there; `Mmi` and `Mpsi` do not). Units it does not test follow LibreOffice's list.
- **Temperature:** C, F, K, Rank and Reau convert through kelvin with their offsets; only K takes a prefix.
- **Errors:**
  - A number that is not one is `#VALUE!`, read as the engineering functions read numbers.
  - A unit not found, a binary prefix on anything but bits and bytes, and two units from different groups are `#N/A`, as Microsoft's page lists.
- CONVERT goes element by element over an array, as the other engineering functions do.

## Tests (`tests/engine/test_convert.ts`)

- Microsoft's examples.
- Answers Excel recorded in the IronCalc workbooks.
- The documented errors.
- Generated properties: a conversion and its reverse return the number; converting through a third unit of the group answers as converting directly.

## README

CONVERT joins the Engineering list.
