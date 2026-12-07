import { describe, expect, it } from "vitest";
import { looksNumeric, markNumericCells, type MarkableCell } from "../../src/vue/numericCell";

describe("looksNumeric", () => {
  it.each([
    "0",
    "1200",
    "1,200",
    "1,234,567.89",
    "-3.5",
    "+4",
    "−7",
    " 42 ",
    "12.5%",
    "3.2k",
    "$1,234.00",
    "€9",
    "¥1,000",
    "¥-1,235",
    "$-5.00",
    "-¥0",
    "1,000€",
    "1,000円",
    "1E+06",
    "1.2e-3",
    "(1,200)",
    "$ (1,234.50)",
    "($1,234.50)",
  ])("reads %j as a number", (text) => {
    expect(looksNumeric(text)).toBe(true);
  });

  it.each([
    "",
    "Total",
    "Q1",
    "2025-01-15",
    "01/15/2025",
    "15-Jan-2025",
    "January 2, 2020",
    "12:30",
    "1,2a",
    "#DIV/0!",
    "#N/A",
    "abc 12",
    "12 apples",
    "%",
    "$",
    "()",
    "1,000)",
    "(1,000",
    "((1))",
    "1e",
    "1,2",
    "12,34",
    "1,2,3",
    "1,23.4",
    "1234,567",
    "-¥-5",
    "¥--5",
    "¥-",
  ])("reads %j as text", (text) => {
    expect(looksNumeric(text)).toBe(false);
  });
});

/** A cell that records its classes, as the table's <td> would. */
function cell(text: string, classes: string[] = []): MarkableCell & { classes: Set<string> } {
  const set = new Set(classes);
  return { textContent: text, classes: set, classList: { add: (name) => set.add(name), remove: (name) => set.delete(name) } };
}

describe("markNumericCells", () => {
  it("marks the numeric cells, unmarks the rest, and leaves the editor's highlights alone", () => {
    const cells = [cell("1,200"), cell("Total", ["ss-num"]), cell("(5)", ["cell-editing"]), cell("Tea", ["cell-referenced"])];
    markNumericCells({ querySelectorAll: () => cells });
    expect(cells.map((one) => [...one.classes].toSorted())).toEqual([["ss-num"], [], ["cell-editing", "ss-num"], ["cell-referenced"]]);
  });

  it("does nothing with no table", () => {
    expect(() => markNumericCells(null)).not.toThrow();
  });
});
