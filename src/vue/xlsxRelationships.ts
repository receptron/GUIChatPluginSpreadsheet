// The package plumbing a part added to a written .xlsx needs: a relationship to it from the part that uses it, the
// `r:` namespace on that part's root, and the part's content type. Pure: parts are read and answered as text.

const RELATIONSHIPS_NAMESPACE = "http://schemas.openxmlformats.org/package/2006/relationships";
const REFERENCE_NAMESPACE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export const XML_DECLARATION = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;
export const EMPTY_RELATIONSHIPS = `${XML_DECLARATION}<Relationships xmlns="${RELATIONSHIPS_NAMESPACE}"></Relationships>`;
export const CONTENT_TYPES_PATH = "[Content_Types].xml";
const RELATIONSHIP_NUMBER = /\bId="rId(\d+)"/g;

/** A relationship's type and target, the target relative to the part that holds the relationship. */
export interface RelationshipTarget {
  type: string;
  target: string;
}

/** `xml` with `added` before its closing `</tag>`, a self-closed `<tag/>` opened first. */
export function withInside(xml: string, tag: string, added: string): string {
  const opened = xml.replace(new RegExp(`<${tag}(\\b[^>]*?)\\s*/>`), `<${tag}$1></${tag}>`);
  const at = opened.lastIndexOf(`</${tag}>`);
  if (at < 0) throw new Error(`The written workbook has no <${tag}> to add parts to`);
  return `${opened.slice(0, at)}${added}${opened.slice(at)}`;
}

/** `relationships` with one to each of `targets`, and the ids given them, numbered past those it has. */
export function withRelationships(relationships: string, targets: readonly RelationshipTarget[]): { xml: string; ids: string[] } {
  const first = Math.max(0, ...[...relationships.matchAll(RELATIONSHIP_NUMBER)].map((match) => Number(match[1]))) + 1;
  const ids = targets.map((_, index) => `rId${first + index}`);
  const added = targets.map(({ type, target }, index) => `<Relationship Id="${ids[index]}" Type="${type}" Target="${target}"/>`);
  return { xml: withInside(relationships, "Relationships", added.join("")), ids };
}

/** `xml` with the relationship namespace its `r:id` attributes need declared on its `<root>`. */
export function withReferenceNamespace(xml: string, root: string): string {
  const opening = new RegExp(`<${root}\\b[^>]*>`).exec(xml)?.[0] ?? "";
  return opening.includes("xmlns:r=") ? xml : xml.replace(opening, opening.replace(/>$/, ` xmlns:r="${REFERENCE_NAMESPACE}">`));
}

/** The content types with an override giving each of `parts` (paths without a leading `/`) its type. */
export const withContentTypes = (types: string, parts: readonly { path: string; type: string }[]): string =>
  withInside(types, "Types", parts.map(({ path, type }) => `<Override PartName="/${path}" ContentType="${type}"/>`).join(""));
