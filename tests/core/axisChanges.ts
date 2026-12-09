// Row and column changes for the tests of what follows them, on the sheet "S" unless named.

import type { SheetAxisChange } from "../../src/engine/referenceShift.ts";

export const axisChange = (axis: SheetAxisChange["axis"], kind: SheetAxisChange["kind"], at: number, count = 1, sheet = "S"): SheetAxisChange => ({
  sheet,
  axis,
  kind,
  at,
  count,
});
