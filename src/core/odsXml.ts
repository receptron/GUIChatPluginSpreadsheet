// Text and attribute values as an OpenDocument part's XML holds them. Pure.

const ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const TAB = 0x09;
const LINE_FEED = 0x0a;
const CARRIAGE_RETURN = 0x0d;
const FIRST_PRINTABLE = 0x20;
const NON_CHARACTERS = new Set([0xfffe, 0xffff]);
const FIRST_SURROGATE = 0xd800;
const LAST_SURROGATE = 0xdfff;

/** Whether XML 1.0 in UTF-8 can hold the character: not a C0 control other than tab, line feed and carriage return, not
 *  a noncharacter, and not half of a surrogate pair. */
function isWritable(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  if (NON_CHARACTERS.has(code) || (code >= FIRST_SURROGATE && code <= LAST_SURROGATE)) return false;
  return code >= FIRST_PRINTABLE || code === TAB || code === LINE_FEED || code === CARRIAGE_RETURN;
}

const writable = (text: string): string => [...text].filter(isWritable).join("");

/** `text` escaped for an element's content or a double-quoted attribute, the characters XML cannot hold dropped. */
export const xmlText = (text: string): string => writable(text).replace(/[&<>"]/g, (character) => ESCAPES[character] ?? character);
