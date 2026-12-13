// The tokens of an HTML fragment, in one pass that stays linear on any input: a comment (one left open runs to the
// end, as a browser reads it), a declaration (`<!DOCTYPE>`, `<![endif]>`), a processing instruction, a tag (quoted
// attribute values may hold `>`), a run of text, or a stray `<`. A pattern that tries each from every `<` rescans
// the rest of the text from each one that fails, so where a tag's attributes end is worked out for every place
// at once, from the end of the text back. Pure.

import { unmetered, type WorkMeter } from "agentcalc/internal/workMeter";

export interface HtmlToken {
  /** Where the token ends in the text. */
  end: number;
  /** For a tag: its name as written and whether it closes an element; for anything else, no name. */
  tagName: string | undefined;
  closing: boolean;
  /** For a tag: the text between its name and its `>`. */
  attributeSource: string;
  /** Whether the token is text: a run of text, or a stray `<`. */
  isText: boolean;
}

const NAME_START = /[A-Za-z]/;
const NAME_STOP = /[\s/>]/g;
const NOT_FOUND = -1;

/** For each place, where the `>` ends attributes read from it (each quote's value read whole), or -1 for none. */
function attributeEnds(text: string): Int32Array {
  const ends = new Int32Array(text.length + 1).fill(NOT_FOUND);
  const nextQuote = new Map<string, number>([
    ['"', NOT_FOUND],
    ["'", NOT_FOUND],
  ]);
  for (let at = text.length - 1; at >= 0; at -= 1) {
    const character = text.charAt(at);
    const close = nextQuote.get(character);
    if (character === ">") ends[at] = at;
    else if (close === undefined) ends[at] = ends[at + 1] ?? NOT_FOUND;
    else {
      ends[at] = close === NOT_FOUND ? NOT_FOUND : (ends[close + 1] ?? NOT_FOUND);
      nextQuote.set(character, at);
    }
  }
  return ends;
}

/** Where a tag name starting at a place may end at the latest: the next space, `/` or `>`. Asked for places that
 *  only move forward, so each stretch of text is scanned once; `meter` is told each scan's reach. */
function nameStopFinder(text: string, meter: WorkMeter): (from: number) => number {
  const known = { from: 0, stop: NOT_FOUND };
  return (from) => {
    if (from < known.from || from > known.stop) {
      NAME_STOP.lastIndex = from;
      known.stop = NAME_STOP.exec(text)?.index ?? text.length;
      meter(known.stop - from);
    }
    known.from = from;
    return known.stop;
  };
}

/** The last place at or before a place from which attributes end in `>`; asked for places that only move forward.
 *  `meter` is told each place looked at. */
function lastEndingFinder(ends: Int32Array, meter: WorkMeter): (upTo: number) => number {
  const scan = { next: 0, last: NOT_FOUND };
  return (upTo) => {
    meter(Math.max(0, upTo + 1 - scan.next));
    for (; scan.next <= upTo; scan.next += 1) if ((ends[scan.next] ?? NOT_FOUND) >= 0) scan.last = scan.next;
    return scan.last;
  };
}

const textToken = (end: number): HtmlToken => ({ end, tagName: undefined, closing: false, attributeSource: "", isText: true });
const markupToken = (end: number): HtmlToken => ({ end, tagName: undefined, closing: false, attributeSource: "", isText: false });

/** Reads the tag at each place asked, places only moving forward: the longest name after which the attributes end
 *  in `>`, as a backtracking pattern finds it; null when none does. */
function tagReader(text: string, meter: WorkMeter): (at: number) => HtmlToken | null {
  const ends = attributeEnds(text);
  meter(text.length);
  const nameStop = nameStopFinder(text, meter);
  const lastEnding = lastEndingFinder(ends, meter);
  return (at) => {
    const closing = text.charAt(at + 1) === "/";
    const nameStart = at + (closing ? 2 : 1);
    if (!NAME_START.test(text.charAt(nameStart))) return null;
    const attributesStart = lastEnding(nameStop(nameStart + 1));
    if (attributesStart <= nameStart) return null;
    const close = ends[attributesStart] ?? NOT_FOUND;
    return { end: close + 1, tagName: text.slice(nameStart, attributesStart), closing, attributeSource: text.slice(attributesStart, close), isText: false };
  };
}

/** Where what is searched for next ends, or the end of the text when it is not found; `meter` is told the reach. */
const endOf = (text: string, searched: string, from: number, meter: WorkMeter): number => {
  const found = text.indexOf(searched, from);
  const end = found < 0 ? text.length : found + searched.length;
  meter(end - from);
  return end;
};

/** Where a run of text from a place ends: at the next `<`, or the end of the text; `meter` is told the reach. */
const textEnd = (text: string, at: number, meter: WorkMeter): number => {
  const next = text.indexOf("<", at);
  const end = next < 0 ? text.length : next;
  meter(end - at);
  return end;
};

/** Reads the token at each place asked, places only moving forward; `meter` is told each search's reach. */
export function htmlTokenizer(text: string, meter: WorkMeter = unmetered): (at: number) => HtmlToken {
  const tagAt = tagReader(text, meter);
  const lastGreaterThan = text.lastIndexOf(">");
  meter(text.length);
  return (at) => {
    if (text.charAt(at) !== "<") return textToken(textEnd(text, at, meter));
    if (text.startsWith("<!--", at)) return markupToken(endOf(text, "-->", at + "<!--".length, meter));
    const bracketed = text.charAt(at + 1) === "!" || text.charAt(at + 1) === "?";
    // A declaration or instruction runs to the next `>`; with none left, its `<` is text.
    if (bracketed) return lastGreaterThan > at ? markupToken(endOf(text, ">", at + 2, meter)) : textToken(at + 1);
    return tagAt(at) ?? textToken(at + 1);
  };
}

/** Every token of `text`, in order; `meter` is told each search's reach. */
export function* htmlTokens(text: string, meter: WorkMeter = unmetered): Generator<HtmlToken & { start: number }> {
  const tokenAt = htmlTokenizer(text, meter);
  for (let at = 0; at < text.length;) {
    const token = tokenAt(at);
    yield { ...token, start: at };
    at = token.end;
  }
}
