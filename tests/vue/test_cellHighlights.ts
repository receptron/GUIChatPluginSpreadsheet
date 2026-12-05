import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyCellHighlights,
  clearCellHighlights,
  highlightCell,
  CELL_EDITING,
  CELL_REFERENCED,
  HEADING_ACTIVE,
  CELL_SELECTED,
  highlightRange,
  CELL_FOUND,
  CELL_FOUND_CURRENT,
  highlightFound,
  type HighlightableContainer,
} from "../../src/vue/cellHighlights.js";

interface MockElement {
  id: string;
  classes: Set<string>;
  classList: { add: (cls: string) => void; remove: (cls: string) => void };
}

const makeElement = (id: string): MockElement => {
  const classes = new Set<string>();
  return { id, classes, classList: { add: (cls) => void classes.add(cls), remove: (cls) => void classes.delete(cls) } };
};

/** A container answering `#id` and `.class` the way the DOM does, over the given element ids. */
function makeContainer(ids: string[]): { container: HighlightableContainer; byId: (id: string) => MockElement } {
  const elements = ids.map(makeElement);
  const byId = (id: string): MockElement => {
    const element = elements.find((candidate) => candidate.id === id);
    assert.ok(element, `mock has no element ${id}`);
    return element;
  };
  const container: HighlightableContainer = {
    querySelector: (selector) => (selector.startsWith("#") ? (elements.find((element) => `#${element.id}` === selector) ?? null) : null),
    querySelectorAll: (selector) => (selector.startsWith(".") ? elements.filter((element) => element.classes.has(selector.slice(1))) : []),
  };
  return { container, byId };
}

const CELLS = ["A1", "B1", "C1", "A2", "B2", "C2"].map((address) => `spreadsheet-table-${address}`);
const HEADINGS = ["spreadsheet-table-col-A", "spreadsheet-table-col-B", "spreadsheet-table-col-C", "spreadsheet-table-row-1", "spreadsheet-table-row-2"];

describe("highlightCell", () => {
  it("adds the class to the cell whose id is that address", () => {
    const { container, byId } = makeContainer(CELLS);
    highlightCell(container, { row: 1, col: 2 }, CELL_EDITING);
    assert.ok(byId("spreadsheet-table-C2").classes.has(CELL_EDITING));
    assert.equal(byId("spreadsheet-table-B2").classes.size, 0);
  });

  it("is a no-op for a null container", () => {
    assert.doesNotThrow(() => highlightCell(null, { row: 0, col: 0 }, "x"));
  });

  it("is a no-op for a cell the table does not have", () => {
    const { container, byId } = makeContainer(CELLS);
    highlightCell(container, { row: 5, col: 0 }, "x");
    highlightCell(container, { row: 0, col: 99 }, "x");
    CELLS.forEach((id) => assert.equal(byId(id).classes.size, 0));
  });
});

describe("applyCellHighlights", () => {
  it("marks the editing cell, its column letter and row number, and the referenced cells", () => {
    const { container, byId } = makeContainer([...CELLS, ...HEADINGS]);
    applyCellHighlights(container, { row: 0, col: 1 }, [{ row: 1, col: 2 }]);
    assert.ok(byId("spreadsheet-table-B1").classes.has(CELL_EDITING));
    assert.ok(byId("spreadsheet-table-C2").classes.has(CELL_REFERENCED));
    assert.ok(byId("spreadsheet-table-col-B").classes.has(HEADING_ACTIVE));
    assert.ok(byId("spreadsheet-table-row-1").classes.has(HEADING_ACTIVE));
    assert.equal(byId("spreadsheet-table-col-C").classes.size, 0);
    assert.equal(byId("spreadsheet-table-row-2").classes.size, 0);
  });

  it("still applies references when there is no editing cell, and marks no heading", () => {
    const { container, byId } = makeContainer([...CELLS, ...HEADINGS]);
    applyCellHighlights(container, null, [{ row: 0, col: 1 }]);
    assert.ok(byId("spreadsheet-table-B1").classes.has(CELL_REFERENCED));
    HEADINGS.forEach((id) => assert.equal(byId(id).classes.size, 0));
  });

  it("is a no-op for a null container or a table without headings", () => {
    assert.doesNotThrow(() => applyCellHighlights(null, { row: 0, col: 0 }, []));
    const { container, byId } = makeContainer(CELLS);
    applyCellHighlights(container, { row: 0, col: 0 }, []);
    assert.ok(byId("spreadsheet-table-A1").classes.has(CELL_EDITING));
  });
});

describe("clearCellHighlights", () => {
  it("removes every highlight from cells and headings, and nothing else", () => {
    const { container, byId } = makeContainer([...CELLS, ...HEADINGS]);
    applyCellHighlights(container, { row: 1, col: 0 }, [{ row: 0, col: 2 }]);
    byId("spreadsheet-table-A1").classList.add("ss-num");
    clearCellHighlights(container);
    [...CELLS, ...HEADINGS].forEach((id) => [CELL_EDITING, CELL_REFERENCED, HEADING_ACTIVE].forEach((cls) => assert.ok(!byId(id).classes.has(cls))));
    assert.ok(byId("spreadsheet-table-A1").classes.has("ss-num"));
  });

  it("is a no-op for a null container or one with no highlights", () => {
    assert.doesNotThrow(() => clearCellHighlights(null));
    assert.doesNotThrow(() => clearCellHighlights(makeContainer(CELLS).container));
  });
});

describe("highlightRange", () => {
  it("marks every cell of the range and the headings it spans, leaving the rest alone", () => {
    const { container, byId } = makeContainer([...CELLS, ...HEADINGS]);
    highlightRange(container, { top: 1, left: 1, bottom: 1, right: 2 });
    const marked = (className: string) => [...CELLS, ...HEADINGS].filter((id) => byId(id).classes.has(className));
    assert.deepEqual(marked(CELL_SELECTED), ["spreadsheet-table-B2", "spreadsheet-table-C2"]);
    assert.deepEqual(marked(HEADING_ACTIVE), ["spreadsheet-table-col-B", "spreadsheet-table-col-C", "spreadsheet-table-row-2"]);
  });

  it("marks only the cells the table has when the range runs past it, and is cleared with the other highlights", () => {
    const { container, byId } = makeContainer(CELLS);
    highlightRange(container, { top: 1, left: 2, bottom: 9, right: 9 });
    assert.deepEqual(
      CELLS.filter((id) => byId(id).classes.has(CELL_SELECTED)),
      ["spreadsheet-table-C2"],
    );
    clearCellHighlights(container);
    CELLS.forEach((id) => assert.equal(byId(id).classes.size, 0));
  });

  it("is a no-op with no container or no range", () => {
    const { container, byId } = makeContainer(CELLS);
    assert.doesNotThrow(() => highlightRange(null, { top: 0, left: 0, bottom: 1, right: 1 }));
    highlightRange(container, null);
    CELLS.forEach((id) => assert.equal(byId(id).classes.size, 0));
  });
});

describe("highlightFound", () => {
  it("marks every match, and the current one apart, skipping cells the table lacks", () => {
    const { container, byId } = makeContainer(CELLS);
    highlightFound(
      container,
      [
        { row: 0, col: 1 },
        { row: 1, col: 2 },
        { row: 7, col: 7 },
      ],
      { row: 1, col: 2 },
    );
    assert.deepEqual(
      CELLS.filter((id) => byId(id).classes.has(CELL_FOUND)),
      ["spreadsheet-table-B1", "spreadsheet-table-C2"],
    );
    assert.deepEqual(
      CELLS.filter((id) => byId(id).classes.has(CELL_FOUND_CURRENT)),
      ["spreadsheet-table-C2"],
    );
    clearCellHighlights(container);
    CELLS.forEach((id) => assert.equal(byId(id).classes.size, 0));
  });

  it("is a no-op with no container, no matches or no current match", () => {
    const { container, byId } = makeContainer(CELLS);
    assert.doesNotThrow(() => highlightFound(null, [{ row: 0, col: 0 }], null));
    highlightFound(container, [], null);
    CELLS.forEach((id) => assert.equal(byId(id).classes.size, 0));
  });
});
