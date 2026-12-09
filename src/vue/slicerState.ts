// What a click on a slicer's button does to its column's filter (the same hidden texts the column's
// filter menu sets). As in Excel, a click shows only that value, a Ctrl/Cmd-click adds it to or takes it
// from the values shown, and taking away the last one shown shows every value again.

/** A slicer lists this many values; the rest are reached through the column's filter menu. */
export const MAX_SLICER_BUTTONS = 50;

export interface SlicerButton {
  text: string;
  shown: boolean;
  /** Some row shows the value by meeting the column's condition, so a click cannot hide it. */
  kept: boolean;
}

const NO_KEPT: ReadonlySet<string> = new Set();

/** The slicer's buttons for a column's `values` (in sorted order), its hidden texts, and the texts its condition keeps
 *  (filterConditionEdit.ts textsMeeting), which show whatever the hidden texts say. */
export function slicerButtons(values: readonly string[], hidden: ReadonlySet<string>, kept: ReadonlySet<string> = NO_KEPT): SlicerButton[] {
  return values.slice(0, MAX_SLICER_BUTTONS).map((text) => {
    const isKept = kept.has(text);
    return { text, shown: isKept || !hidden.has(text), kept: isKept };
  });
}

/** The column's hidden texts after a click on `text`; `adding` for a Ctrl/Cmd-click. */
export function slicerClick(values: readonly string[], hidden: ReadonlySet<string>, text: string, adding: boolean): Set<string> {
  if (!adding) return new Set(values.filter((value) => value !== text));
  const next = new Set(hidden);
  if (next.has(text)) next.delete(text);
  else next.add(text);
  return values.every((value) => next.has(value)) ? new Set() : next;
}
