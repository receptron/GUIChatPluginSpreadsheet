// How far the table's own scroll area moves so a cell shows. Only that area scrolls: the browser's
// scrollIntoView also scrolls the page, which carried the find box being typed in out of view.

/** A stretch along one axis, in pixels. */
export interface Span {
  start: number;
  end: number;
}

/** The part of `view` that shows cells: past the sticky headings, which end at `coveredTo`, and
 *  inside every area that clips it. */
export const visibleSpan = (view: Span, coveredTo: number, clips: readonly Span[]): Span => ({
  start: Math.max(view.start, coveredTo, ...clips.map((clip) => clip.start)),
  end: Math.min(view.end, ...clips.map((clip) => clip.end)),
});

/** The scroll along one axis that brings `item` into `visible`; 0 when it already shows. A cell larger
 *  than the visible part shows from its start. */
export function revealDelta(visible: Span, item: Span): number {
  if (item.start < visible.start) return item.start - visible.start;
  if (item.end > visible.end) return Math.min(item.end - visible.end, item.start - visible.start);
  return 0;
}
