// The elements directly inside an element's content (from `plainXmlMarkup`), each its opening tag read, in one pass:
// an element nested in one of them is not one of them. Pure.

/** A child element's local name, its namespace prefix dropped, and its attributes' text. */
export interface ChildTag {
  name: string;
  attributes: string;
}

// XML's own whitespace, not JavaScript's `\s`: a name may hold characters `\s` matches, such as U+1680.
const SPACE = String.raw`[ \t\r\n]`;
const NAME = String.raw`[^ \t\r\n<>/"'=!?]+`;
// Attributes as XML writes them, a quoted value holding no `<` but perhaps `>`; then `>` or `/>`.
const ATTRIBUTES = String.raw`((?:${SPACE}+${NAME}${SPACE}*=${SPACE}*(?:"[^"<]*"|'[^'<]*'))*)${SPACE}*(\/?)>`;
const TAG = new RegExp(String.raw`<(?:\/(${NAME})${SPACE}*>|(${NAME})${ATTRIBUTES})`, "g");

/** The elements opened and not yet closed, innermost last, with how many of each name are open. */
interface OpenElements {
  names: string[];
  counts: Map<string, number>;
}

function opened(open: OpenElements, name: string): void {
  open.names.push(name);
  open.counts.set(name, (open.counts.get(name) ?? 0) + 1);
}

/** Closes the innermost open element named `name` and every one left open inside it; with none open, nothing.
 *  Each element is closed once, so the pass stays linear on malformed input. */
function closed(open: OpenElements, name: string): void {
  if ((open.counts.get(name) ?? 0) === 0) return;
  for (let innermost = open.names.pop(); innermost !== undefined; innermost = open.names.pop()) {
    open.counts.set(innermost, (open.counts.get(innermost) ?? 1) - 1);
    if (innermost === name) return;
  }
}

const localNameOf = (name: string): string => name.slice(name.lastIndexOf(":") + 1);

/** The first `limit` elements directly inside `content`, in order, read no further. */
export function childTagsUpTo(content: string, limit: number): ChildTag[] {
  const children: ChildTag[] = [];
  if (limit < 1) return children;
  const open: OpenElements = { names: [], counts: new Map() };
  for (const [, closing, name = "", attributes = "", slash = ""] of content.matchAll(TAG)) {
    if (closing !== undefined) {
      closed(open, closing);
      continue;
    }
    if (open.names.length === 0) children.push({ name: localNameOf(name), attributes });
    if (children.length >= limit) break;
    if (slash !== "/") opened(open, name);
  }
  return children;
}
