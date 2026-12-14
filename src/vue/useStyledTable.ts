// The rendered table with each cell's style and conditional formats drawn (styledCells.ts), rich text (runCells.ts), turned text (turnedCells.ts) and a strike-through under a double underline (struckCells.ts). The values are read only when a
// cell's format can draw a colour, so a sheet without one costs no extra calculation.

import { computed, type Ref } from "vue";
import { normalizeData } from "agentcalc/internal/index";
import type { SpillArea } from "agentcalc/internal/spillAreas";
import type { RuleLook } from "../core/conditionalLooks";
import { cellStyles, drawsFormatColours, runOverlayAt, withCellStyles } from "./styledCells";
import { cellStrikes, withStruckText } from "./struckCells";
import { cellCutsAlong, cellTurns, withCutsAlong, withTurnedText } from "./turnedCells";
import { cellRuns, fittingRuns, withRunText } from "./runCells";

export interface StyledTableSources {
  renderedHtml: Ref<string>;
  storedData: Ref<readonly (readonly unknown[])[]>;
  values: Ref<unknown[][]>;
  spills: Ref<readonly SpillArea[]>;
  looks: Ref<ReadonlyMap<string, RuleLook>>;
}

export function useStyledTable({ renderedHtml, storedData, values, spills, looks }: StyledTableSources) {
  return computed(() => {
    const stored = normalizeData(storedData.value);
    const calculated = drawsFormatColours(stored);
    const sheet = { stored, values: calculated ? values.value : [], spills: calculated ? spills.value : [] };
    const runs = fittingRuns(
      renderedHtml.value,
      cellRuns(stored, (row, col) => runOverlayAt({ ...sheet, looks: looks.value }, row, col)),
    );
    const styles = cellStyles({ ...sheet, looks: looks.value, drawnAsRuns: runs });
    const drawn = withStruckText(withRunText(withCellStyles(renderedHtml.value, styles), runs), cellStrikes(stored, runs));
    return withCutsAlong(withTurnedText(drawn, cellTurns(stored)), cellCutsAlong(stored));
  });
}
