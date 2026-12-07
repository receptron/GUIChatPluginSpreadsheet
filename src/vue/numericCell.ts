// Which rendered cells hold a number, so a column of amounts lines up on its right edge. The table is
// rendered from formatted text, so the decision is made on what the cell shows. A number is an
// optional sign, an optional currency before it (or the currency, then the sign: ja-JP writes
// `¥-1,235`), digits (thousands separators, a decimal part, an exponent), then an optional percent,
// k/M/B or currency after it; accounting notation wraps it in balanced parentheses, with the currency
// inside or out. Dates, times and text stay left-aligned.

const PREFIX_CURRENCY = "[$€£¥₩]";
const SUFFIX = "(?:%|[kKmMbB]|[€£¥₩円])";
// Thousands separators only where they belong ("1,234,567"); "1,2" or "12,34" is not a number.
const DIGITS = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[eE][-+]?\d+)?`;
const SIGNED_AMOUNT = new RegExp(String.raw`^(?:[-+−]?\s*(?:${PREFIX_CURRENCY}\s*)?|${PREFIX_CURRENCY}\s*[-+−]\s*)${DIGITS}\s*${SUFFIX}?$`);
const OUTER_CURRENCY = new RegExp(String.raw`^${PREFIX_CURRENCY}\s*`);

/** The amount inside accounting parentheses, `$ (1,234.50)` or `(1,200)`; the text itself when it
 *  has none; null when its parentheses do not pair up. */
function unwrapParentheses(text: string): string | null {
  const inner = text.replace(OUTER_CURRENCY, "");
  const opens = inner.startsWith("(");
  if (opens !== inner.endsWith(")")) return text.includes("(") || text.includes(")") ? null : text;
  return opens ? inner.slice(1, -1).trim() : text;
}

export function looksNumeric(text: string): boolean {
  const amount = unwrapParentheses(text.trim());
  return amount !== null && !amount.includes("(") && !amount.includes(")") && SIGNED_AMOUNT.test(amount);
}

/** The DOM a marking pass needs, so it can be tested without a browser. */
export interface MarkableCell {
  textContent: string | null;
  classList: { add: (name: string) => void; remove: (name: string) => void };
}
export interface MarkableTable {
  querySelectorAll: (selector: "td") => ArrayLike<MarkableCell> & Iterable<MarkableCell>;
}

/** Mark every body cell of `table` whose text looks numeric with `className`, and unmark the rest.
 *  Only that one class is touched, so the editor's highlight classes on a cell are left alone. */
export function markNumericCells(table: MarkableTable | null, className = "ss-num"): void {
  if (!table) return;
  for (const cell of table.querySelectorAll("td")) {
    if (looksNumeric(cell.textContent ?? "")) cell.classList.add(className);
    else cell.classList.remove(className);
  }
}
