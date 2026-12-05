// The mini editor's highlights on the rendered table: the cell being edited, the cells its formula
// reads, and the editing cell's column letter and row number. Cells are found by the address in their
// id (sheetHeadings.ts), so the headings around the table do not shift them. Tested with a minimal
// mock DOM in `tests/vue/test_cellHighlights.ts`.

import { cellIdOf, columnHeadingIdOf, rowHeadingIdOf, type CellCoord } from "./sheetHeadings";

export type { CellCoord };

/** Minimal DOM surface the helpers need, so tests can pass plain objects without jsdom. */
export interface HighlightableElement {
  classList: { add: (cls: string) => void; remove: (cls: string) => void };
}

export interface HighlightableContainer {
  querySelector: (selector: string) => HighlightableElement | null;
  querySelectorAll: (selector: string) => Iterable<HighlightableElement>;
}

export const CELL_EDITING = "cell-editing";
export const CELL_REFERENCED = "cell-referenced";
export const HEADING_ACTIVE = "heading-active";

const HIGHLIGHTS = [CELL_EDITING, CELL_REFERENCED, HEADING_ACTIVE];

/** Remove every highlight class from the container. */
export function clearCellHighlights(container: HighlightableContainer | null | undefined): void {
  if (!container) return;
  HIGHLIGHTS.forEach((className) => {
    Array.from(container.querySelectorAll(`.${className}`)).forEach((element) => element.classList.remove(className));
  });
}

const addClassById = (container: HighlightableContainer, id: string, className: string): void => {
  container.querySelector(`#${id}`)?.classList.add(className);
};

/** Add `className` to the cell at `coord`. No-op if the table has no such cell. */
export function highlightCell(container: HighlightableContainer | null | undefined, coord: CellCoord, className: string): void {
  if (!container) return;
  addClassById(container, cellIdOf(coord), className);
}

/** Highlight the editing cell, its column letter and row number, and the cells its formula reads. */
export function applyCellHighlights(
  container: HighlightableContainer | null | undefined,
  editingCell: CellCoord | null,
  references: readonly CellCoord[],
): void {
  if (!container) return;
  if (editingCell) {
    highlightCell(container, editingCell, CELL_EDITING);
    addClassById(container, columnHeadingIdOf(editingCell.col), HEADING_ACTIVE);
    addClassById(container, rowHeadingIdOf(editingCell.row), HEADING_ACTIVE);
  }
  references.forEach((reference) => highlightCell(container, reference, CELL_REFERENCED));
}
