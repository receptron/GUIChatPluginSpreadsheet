import type { ViewCondition } from "./filterCondition";

export interface ViewColumnFilter {
  col: number;
  /** The texts whose rows show; a row whose text is not here is hidden, unless it meets `condition`. */
  shown: readonly string[];
  condition?: ViewCondition;
}
