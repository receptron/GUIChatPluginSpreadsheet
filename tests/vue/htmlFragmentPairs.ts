// Generated clipboard fragments, each written twice: `raw` with what a fragment may hold that a scan for style blocks
// must see past (a `>` in a quoted value, single quotes, upper case, `</style >`, style tags inside comments and
// attribute values, a `<style-x>` element) and `plain` with none of it; `css` is the text of their style blocks.

import { pick, type Random } from "../engine/seededRandom.ts";

export interface FragmentPair {
  raw: string;
  plain: string;
  css: string[];
}

const CSS = ["", ".a{}", 'td{mso-number-format:"0\\.00";}', "a > b{color:red}", '<!--table\n.xl65{mso-number-format:"0%";}\n-->', "p:not(.x)>q{}"];
const VALUES = ["screen", "a>b", "x'y", 'q"r', ">", ""];
const OPENINGS = ["style", "STYLE", "Style"];
const ENDINGS = ["</style>", "</STYLE>", "</style >", "</Style\n>"];
const SAME = ["<table><tr><td class=xl65>1</td></tr></table>", "<!DOCTYPE html>", '<?xml version="1.0"?>', "<p>text</p>", "<br/>", "\n"];
const GHOSTS: readonly { raw: string; plain: string }[] = [
  { raw: "<!-- <style>.ghost{}</style> -->", plain: "" },
  { raw: '<p title="<style>.ghost{}</style>">t</p>', plain: '<p title="x">t</p>' },
  { raw: "<p title='<style>'>t</p>", plain: "<p>t</p>" },
  { raw: "<style-x>.ghost{}</style-x>", plain: "" },
  { raw: "<![if !supportLists]><style-y>", plain: "<![if !supportLists]>" },
];
const MAX_PIECES = 6;
const MAX_ATTRIBUTES = 2;
const STYLE_SHARE = 0.4;
const GHOST_SHARE = 0.3;
const SINGLE_QUOTE_SHARE = 0.4;

const nothing = (): FragmentPair => ({ raw: "", plain: "", css: [] });
const joined = (pairs: readonly FragmentPair[]): FragmentPair =>
  pairs.reduce((all, pair) => ({ raw: all.raw + pair.raw, plain: all.plain + pair.plain, css: [...all.css, ...pair.css] }), nothing());

/** One quoted attribute; a value may hold `>` and the other quote. */
function attribute(random: Random, index: number): string {
  const value = pick(random, VALUES);
  const single = random() < SINGLE_QUOTE_SHARE && !value.includes("'");
  return single || value.includes('"') ? ` a${index}='${value.replaceAll("'", "&#39;")}'` : ` a${index}="${value}"`;
}

function styleBlock(random: Random): FragmentPair {
  const css = pick(random, CSS);
  const attributes = Array.from({ length: Math.floor(random() * (MAX_ATTRIBUTES + 1)) }, (_, index) => attribute(random, index)).join("");
  return { raw: `<${pick(random, OPENINGS)}${attributes}>${css}${pick(random, ENDINGS)}`, plain: `<style>${css}</style>`, css: [css] };
}

function piece(random: Random): FragmentPair {
  const roll = random();
  if (roll < STYLE_SHARE) return styleBlock(random);
  if (roll < STYLE_SHARE + GHOST_SHARE) return { ...pick(random, GHOSTS), css: [] };
  const same = pick(random, SAME);
  return { raw: same, plain: same, css: [] };
}

/** One generated fragment, raw and plain, with the text of its style blocks. */
export function fragmentPair(random: Random): FragmentPair {
  return joined(Array.from({ length: 1 + Math.floor(random() * MAX_PIECES) }, () => piece(random)));
}
