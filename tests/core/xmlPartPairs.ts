// Generated package parts, each written twice: `raw` with what XML allows a file to hold (a `>` left raw in a quoted
// value, single quotes, spaces around `=`, comments, processing instructions and CDATA sections holding tags) and
// `plain` the same markup with none of them, so a reader must answer both alike.

import { pick, type Random } from "../engine/seededRandom.ts";

/** A tag the part holds outside comments, processing instructions and CDATA: its name and its attributes by local name. */
export interface WrittenTag {
  name: string;
  attributes: [string, string][];
}

export interface PartPair {
  raw: string;
  plain: string;
  tags: WrittenTag[];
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
interface Written {
  raw: string;
  plain: string;
}

const joined = (pieces: readonly Written[]): Written => ({ raw: pieces.map(({ raw }) => raw).join(""), plain: pieces.map(({ plain }) => plain).join("") });
const localName = (name: string): string => name.replace(/^[\w.-]+:/, "");

/** A value quoted as a file may write it, `>` left raw or not, in either quotes. */
function rawValue(random: Random, value: string): string {
  const escaped = escapedText(value, random() < RAW_GT_SHARE ? ">" : "&gt;");
  return random() < SINGLE_QUOTE_SHARE ? `'${escaped.replaceAll("'", "&apos;")}'` : `"${escaped.replaceAll('"', "&quot;")}"`;
}

function attribute(random: Random, name: string): Written & { value: string } {
  const value = random() < TYPICAL_SHARE ? pick(random, TYPICAL[name] ?? ANY_VALUES) : pick(random, ANY_VALUES);
  const equals = random() < SPACED_SHARE ? " = " : "=";
  return { raw: ` ${name}${equals}${rawValue(random, value)}`, plain: ` ${name}="${escapedText(value, "&gt;").replaceAll('"', "&quot;")}"`, value };
}

function element(random: Random): PartPair {
  const name = pick(random, ELEMENTS);
  const names = [...Object.keys(TYPICAL), "xmlns:r", "si"].filter(() => random() < ATTRIBUTE_SHARE);
  const written = names.map((attributeName) => attribute(random, attributeName));
  const attributes = joined(written);
  const tags = [{ name, attributes: written.map(({ value }, index): [string, string] => [localName(names[index] ?? ""), value]) }];
  if (random() < SELF_CLOSING_SHARE) return { raw: `<${name}${attributes.raw}/>`, plain: `<${name}${attributes.plain}/>`, tags };
  const text = pick(random, TEXTS);
  return { raw: `<${name}${attributes.raw}>${text}</${name}>`, plain: `<${name}${attributes.plain}>${text}</${name}>`, tags };
}

/** A comment, processing instruction or CDATA section holding a tag; plainly, nothing or escaped text. */
function lexical(random: Random): PartPair {
  const tag = pick(random, FAKE_TAGS);
  return pick(random, [
    { raw: `<!-- ${tag} -->`, plain: "", tags: [] },
    { raw: `<?pi ${tag} ?>`, plain: "", tags: [] },
    { raw: `<![CDATA[${tag}]]>`, plain: escapedText(tag, "&gt;"), tags: [] },
  ]);
}

/** One generated part, raw and plain. */
export function partPair(random: Random): PartPair {
  const count = 1 + Math.floor(random() * MAX_PIECES);
  const pieces = Array.from({ length: count }, () => (random() < LEXICAL_SHARE ? lexical(random) : element(random)));
  return { ...joined(pieces), tags: pieces.flatMap(({ tags }) => tags) };
}
