import { describe, expect, it } from "vitest";
import { looksNumeric } from "../../src/vue/numericCell";

describe("looksNumeric", () => {
  it.each(["0", "1200", "1,200", "-3.5", "+4", "12.5%", "$1,234.00", "€9", "¥1,000", "(1,200)", "−7", " 42 ", "3.2k"])("reads %j as a number", (text) => {
    expect(looksNumeric(text)).toBe(true);
  });

  it.each(["", "Total", "Q1", "2025-01-15", "01/15/2025", "15-Jan-2025", "1,2a", "#DIV/0!", "abc 12", "12 apples", "%", "$"])("reads %j as text", (text) => {
    expect(looksNumeric(text)).toBe(false);
  });
});
