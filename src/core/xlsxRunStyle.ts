// A run of an opened .xlsx's rich text (`<r><rPr>`) as the font parts it sets over its cell's style. Excel reads a
// run's font as whole, while a run here lays its parts over the cell's (cellRuns.ts), so a run sets each part where
// it differs from the cell's: a run left plain in a bold cell sets bold off. What a run's font sets that a style
// here cannot hold is told. Pure.

import type { CellStyle } from "./cellStyle";
import type { RunStyle } from "./cellRuns";
import type { Font } from "./xlsxFontImport";
import type { StyleLoss } from "./xlsxStyleImport";

// A run in Excel's automatic colour, laid over a cell with a colour of its own.
const AUTOMATIC_TEXT = "black";
// The theme's dark text colour (Text 1) without a tint, as otherColourOf writes it.
const DARK_TEXT = "1||";
const MARKS: readonly ("bold" | "italic" | "strike")[] = ["bold", "italic", "strike"];
const FONT_LOST: StyleLoss[] = ["font"];

/** The run's bold, italic and strike-through where they differ from the cell's: a part on or off. */
function markParts(run: CellStyle, cell: CellStyle): RunStyle {
  const parts = MARKS.filter((part) => Boolean(run[part]) !== Boolean(cell[part]));
  return Object.fromEntries(parts.map((part) => [part, Boolean(run[part])]));
}

/** The run's underline where it differs from the cell's; "none" turns the cell's off. */
function underlinePart(run: CellStyle, cell: CellStyle): RunStyle {
  const [runLine, cellLine] = [run.underline ?? "none", cell.underline ?? "none"];
  return runLine === cellLine ? {} : { underline: runLine };
}

/** Whether a run's theme or indexed colour cannot be held: one of its own, or the default font's over a coloured cell
 *  when that is not the dark text colour, which reads as black. */
function colourNotHeld(run: Font, cell: CellStyle, plain: Font | undefined): boolean {
  const colour = untintedOf(run);
  if (colour === "") return false;
  if (!likeDefault(run, plain).colour) return true;
  return cell.color !== undefined && colour !== DARK_TEXT;
}

/** A theme or indexed colour (otherColourOf's `theme|indexed|tint`) with a zero tint written as none, which it is. */
export function untinted(colour: string): string {
  const [theme, indexed, tint] = colour.split("|");
  return tint === undefined || tint === "" || Number(tint) !== 0 ? colour : `${theme ?? ""}|${indexed ?? ""}|`;
}

/** Fonts' colours as untinted gives them, worked out once per font however many formats a run is laid over. */
const untintedColours = new WeakMap<Font, string>();
function untintedOf(font: Font): string {
  const known = untintedColours.get(font);
  if (known !== undefined) return known;
  const fresh = untinted(font.otherColour);
  untintedColours.set(font, fresh);
  return fresh;
}

/** Which of a run font's colour, face and size are the default font's. */
interface LikeDefault {
  colour: boolean;
  name: boolean;
  size: boolean;
}

/** likeDefault's answers by run font and default font: a font's parts are as long as its markup, so each pair is
 *  compared once however many formats the run is laid over. */
const likeDefaults = new WeakMap<Font, WeakMap<Font, LikeDefault>>();
const NO_DEFAULT_FONT: Font = { style: {}, more: false, face: {}, kept: {}, otherColour: "" };

/** Which of a run font's colour (untinted), face and size are the default font's; none for a workbook without one. */
function likeDefault(run: Font, plain: Font | undefined): LikeDefault {
  const against = plain ?? NO_DEFAULT_FONT;
  const byDefault = likeDefaults.get(run) ?? new WeakMap<Font, LikeDefault>();
  likeDefaults.set(run, byDefault);
  const known = byDefault.get(against);
  if (known !== undefined) return known;
  const fresh = { colour: untintedOf(run) === untintedOf(against), name: run.face.name === against.face.name, size: run.face.size === against.face.size };
  byDefault.set(against, fresh);
  return fresh;
}

/** The run's RGB colour where it differs from the cell's; a theme or indexed one is not held, so the run keeps the cell's. */
function colourPart(run: Font, cell: CellStyle, plain: Font | undefined): { style: RunStyle; lost: StyleLoss[] } {
  if (colourNotHeld(run, cell, plain)) return { style: {}, lost: ["colour"] };
  const colour = run.style.color ?? (cell.color === undefined ? undefined : AUTOMATIC_TEXT);
  return { style: colour === cell.color ? {} : { color: colour }, lost: [] };
}

/** The run's face or size where it differs from the cell's, which is the default font's where the cell gives none. A
 *  run's font is whole, so a face or size it leaves out is the default font's, not the cell's. */
function facePart(run: Font, cell: CellStyle, plain: Font | undefined, part: "font" | "size"): { style: RunStyle; lost: StyleLoss[] } {
  const key = part === "font" ? "name" : "size";
  const source = run.face[key] === undefined ? plain : run;
  const written = source?.face[key];
  if (written === undefined || sameAsCell(run, cell, plain, part)) return { style: {}, lost: [] };
  const kept = source?.kept[part];
  return kept === undefined ? { style: {}, lost: FONT_LOST } : { style: { [part]: kept }, lost: [] };
}

/** Whether the run's face or size (the default font's where it gives none) is the cell's, which is the default font's
 *  where the cell gives none. */
function sameAsCell(run: Font, cell: CellStyle, plain: Font | undefined, part: "font" | "size"): boolean {
  const key = part === "font" ? "name" : "size";
  if (cell[part] === undefined) return run.face[key] === undefined || likeDefault(run, plain)[key];
  return (run.face[key] ?? plain?.face[key]) === String(cell[part]).toLowerCase();
}

/** A run's font (`fontOf` its `<rPr>`) as the parts it sets over its cell's `style`, and what it sets that is not kept. */
export function runStyleOver(run: Font, style: CellStyle | null, plain: Font | undefined): { style: RunStyle; lost: StyleLoss[] } {
  const cell = style ?? {};
  const colour = colourPart(run, cell, plain);
  const faces = [facePart(run, cell, plain, "font"), facePart(run, cell, plain, "size")];
  const runStyle = { ...markParts(run.style, cell), ...underlinePart(run.style, cell), ...colour.style, ...faces[0]?.style, ...faces[1]?.style };
  const lost = [...(run.more ? FONT_LOST : []), ...colour.lost, ...faces.flatMap((face) => face.lost)];
  return { style: runStyle, lost: [...new Set(lost)] };
}
