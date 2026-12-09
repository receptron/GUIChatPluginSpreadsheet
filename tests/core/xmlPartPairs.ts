// Generated package parts, each written twice: `raw` with what XML allows a file to hold (a `>` left raw in a quoted
// value, single quotes, spaces around `=`, comments, processing instructions and CDATA sections holding tags) and
// `plain` the same markup with none of them, so a reader must answer both alike.

import { pick, type Random } from "../engine/seededRandom.ts";

export interface PartPair {
  raw: string;
  plain: string;
}

const ELEMENTS = ["Relationship", "sheet", "f", "x:f", "x:sheet", "sheets", "Relationships", "c", "v", "fx"];
const TYPICAL: Readonly<Record<string, readonly string[]>> = {
  Id: ["rId1", "rId2"],
  "r:id": ["rId1", "rId2"],
  Target: ["worksheets/sheet1.xml", "/xl/worksheets/sheet2.xml"],
  name: ["In>Out", "x'y", 'q"r', "a&b", "A1>0"],
  t: ["dataTable", "shared"],
  ref: ["B3:B4", "C3", "B2:D6", "A1"],
  r1: ["A1", "B1"],
  r2: ["A2"],
  dt2D: ["1", "0"],
  dtr: ["true", "0"],
};
const ANY_VALUES = ["rId3", "a>b>c", "", "1", "C2:D5", "dataTable", "worksheets/sheet1.xml"];
const FAKE_TAGS = ['<f t="dataTable" ref="B3:B4" r1="A9">', '<sheet name="Ghost" r:id="rId1"/>', '<Relationship Id="rId1" Target="ghost.xml"/>'];
const TEXTS = ["", "1", "A1&gt;0", "TABLE(B$2,$A$1)"];
const MAX_PIECES = 8;
const ATTRIBUTE_SHARE = 0.6;
const TYPICAL_SHARE = 0.7;
const RAW_GT_SHARE = 0.5;
const SINGLE_QUOTE_SHARE = 0.3;
const SPACED_SHARE = 0.15;
const SELF_CLOSING_SHARE = 0.5;
const LEXICAL_SHARE = 0.2;

const escapedText = (text: string, gt: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", gt);
const joined = (pairs: readonly PartPair[]): PartPair => ({ raw: pairs.map(({ raw }) => raw).join(""), plain: pairs.map(({ plain }) => plain).join("") });

/** A value quoted as a file may write it, `>` left raw or not, in either quotes. */
function rawValue(random: Random, value: string): string {
  const escaped = escapedText(value, random() < RAW_GT_SHARE ? ">" : "&gt;");
  return random() < SINGLE_QUOTE_SHARE ? `'${escaped.replaceAll("'", "&apos;")}'` : `"${escaped.replaceAll('"', "&quot;")}"`;
}

function attribute(random: Random, name: string): PartPair {
  const value = random() < TYPICAL_SHARE ? pick(random, TYPICAL[name] ?? ANY_VALUES) : pick(random, ANY_VALUES);
  const equals = random() < SPACED_SHARE ? " = " : "=";
  return { raw: ` ${name}${equals}${rawValue(random, value)}`, plain: ` ${name}="${escapedText(value, "&gt;").replaceAll('"', "&quot;")}"` };
}

function element(random: Random): PartPair {
  const name = pick(random, ELEMENTS);
  const names = [...Object.keys(TYPICAL), "xmlns:r", "si"].filter(() => random() < ATTRIBUTE_SHARE);
  const attributes = joined(names.map((attributeName) => attribute(random, attributeName)));
  if (random() < SELF_CLOSING_SHARE) return { raw: `<${name}${attributes.raw}/>`, plain: `<${name}${attributes.plain}/>` };
  const text = pick(random, TEXTS);
  return { raw: `<${name}${attributes.raw}>${text}</${name}>`, plain: `<${name}${attributes.plain}>${text}</${name}>` };
}

/** A comment, processing instruction or CDATA section holding a tag; plainly, nothing or escaped text. */
function lexical(random: Random): PartPair {
  const tag = pick(random, FAKE_TAGS);
  return pick(random, [
    { raw: `<!-- ${tag} -->`, plain: "" },
    { raw: `<?pi ${tag} ?>`, plain: "" },
    { raw: `<![CDATA[${tag}]]>`, plain: escapedText(tag, "&gt;") },
  ]);
}

/** One generated part, raw and plain. */
export function partPair(random: Random): PartPair {
  const count = 1 + Math.floor(random() * MAX_PIECES);
  return joined(Array.from({ length: count }, () => (random() < LEXICAL_SHARE ? lexical(random) : element(random))));
}
