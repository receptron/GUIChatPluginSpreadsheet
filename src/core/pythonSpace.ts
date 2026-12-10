// Python's whitespace (str.isspace), which pandas' str.strip removes: JavaScript's \s and trim add
// U+FEFF and leave out U+001C to U+001F and U+0085. Pure.

/** Every Python whitespace character, as the body of a regular-expression character class. */
export const PYTHON_SPACE = "\\t\\n\\v\\f\\r\\u001C-\\u001F \\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000";
/** The Python whitespace that does not end a line (str.splitlines' boundaries left out). */
export const PYTHON_INLINE_SPACE = "\\t\\u001F \\u00A0\\u1680\\u2000-\\u200A\\u202F\\u205F\\u3000";

const AROUND = new RegExp(`^[${PYTHON_SPACE}]+|[${PYTHON_SPACE}]+$`, "gu");

/** The text with the spaces around it removed, as Python's str.strip removes them. */
export const stripped = (text: string): string => text.replace(AROUND, "");
