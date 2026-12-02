// Which rendered cells hold a number, so a column of amounts lines up on its right edge. The table is
// rendered from formatted text, so the decision is made on what the cell shows: an optional sign or
// currency, digits with thousands separators and a decimal part, then an optional percent or unit
// suffix. Dates and text stay left-aligned.

const NUMERIC_DISPLAY = /^[-+−(]?\s*[$€£¥₩]?\s*\d[\d,]*(\.\d+)?\s*(%|[kKmMbB])?\)?$/;

export const looksNumeric = (text: string): boolean => NUMERIC_DISPLAY.test(text.trim());

/** Mark every body cell of `table` whose text looks numeric with `className`. */
export function markNumericCells(table: ParentNode | null, className = "ss-num"): void {
  if (!table) return;
  table.querySelectorAll("td").forEach((cell) => {
    if (looksNumeric(cell.textContent ?? "")) cell.classList.add(className);
    else cell.classList.remove(className);
  });
}
