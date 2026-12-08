// The rendered table with each cell's style drawn (styledCells.ts). The values are read only when a
// cell's format can draw a colour, so a sheet without one costs no extra calculation.

import { computed, type Ref } from "vue";
import { normalizeData } from "../engine";
import type { SpillArea } from "../engine/spillAreas";
import { cellStyles, drawsFormatColours, withCellStyles } from "./styledCells";

export interface StyledTableSources {
  renderedHtml: Ref<string>;
  storedData: Ref<readonly (readonly unknown[])[]>;
  values: Ref<unknown[][]>;
  spills: Ref<readonly SpillArea[]>;
}

export function useStyledTable({ renderedHtml, storedData, values, spills }: StyledTableSources) {
  return computed(() => {
    const stored = normalizeData(storedData.value);
    const calculated = drawsFormatColours(stored);
    const styles = cellStyles({ stored, values: calculated ? values.value : [], spills: calculated ? spills.value : [] });
    return withCellStyles(renderedHtml.value, styles);
  });
}
