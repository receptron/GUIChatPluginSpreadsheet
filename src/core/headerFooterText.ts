// Whether an Excel header or footer (`<oddHeader>` and its kin, XML decoded) prints anything: text, or a field such as
// &P or &D. The codes that only place or style text print nothing: sections (&L &C &R), styles (&B &I &U &E &S &X &Y),
// a colour (&K), a font (&"name,style") and a font size (&12). A code written another way is counted as printing. Pure.

/** The codes that only place or style text, and `&&`, which prints an ampersand. */
const LAYOUT_CODES = /&&|&(?:[LCRBIUESXY]|K(?:[0-9A-Fa-f]{6}|\d{2}[+-]\d{3})|"[^"]*"|\d+)/g;

/** Whether `written` prints anything once the codes that only place or style text are taken out. */
export function printsHeaderText(written: string): boolean {
  return written.replace(LAYOUT_CODES, (code) => (code === "&&" ? "&" : "")).trim() !== "";
}
