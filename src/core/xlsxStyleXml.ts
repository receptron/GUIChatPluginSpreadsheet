// The small readings every part of an .xlsx styles part shares: an element's attributes, and a `<color>` as the RGB a
// style here holds or as the theme or indexed colour it is not. Pure.

import { attributesOf, isOn } from "./xlsxDataTableImport";
import { elementsOf } from "./xmlElements";
import { readColour, type StyleColour } from "./styleColour";

const ARGB = /^(?:[0-9a-f]{2})?([0-9a-f]{6})$/i;

/** The first `name` element's attributes in `markup`, if any. */
export function firstTag(markup: string, name: string): Map<string, string> | undefined {
  const [found] = elementsOf(markup, name);
  return found === undefined ? undefined : attributesOf(found.attributes);
}

/** A `<color>`'s RGB as `#rrggbb`; undefined for a theme, indexed or automatic colour, or none. */
export function rgbOf(attributes: ReadonlyMap<string, string> | undefined): StyleColour | undefined {
  if (Number(attributes?.get("tint") ?? "0") !== 0) return undefined;
  const hex = ARGB.exec(attributes?.get("rgb")?.trim() ?? "")?.[1];
  return hex === undefined ? undefined : (readColour(`#${hex}`) ?? undefined);
}

/** A `<color>` that names a colour other than RGB (a theme or indexed one), as text; "" for an RGB, automatic or no colour. */
export function otherColourOf(attributes: ReadonlyMap<string, string> | undefined): string {
  if (attributes === undefined || rgbOf(attributes) !== undefined || isOn(attributes.get("auto"))) return "";
  return `${attributes.get("theme") ?? ""}|${attributes.get("indexed") ?? ""}|${attributes.get("tint") ?? ""}`;
}
