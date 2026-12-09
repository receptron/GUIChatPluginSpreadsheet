// A sheet layout's pixels as an .xlsx stores them and back: a column's width in widths of the default font's widest
// digit (Calibri 11's is 7 pixels), kept to 1/256, and a row's height in points. Pure.

const DIGIT_WIDTH_PX = 7;
const WIDTH_STEPS = 256;
const POINTS_PER_PX = 0.75;
// ECMA-376 §18.3.1.13 rounds a stored width to pixels by adding this many 1/256ths before truncating.
const WIDTH_ROUNDING_STEPS = Math.trunc(WIDTH_STEPS / 2 / DIGIT_WIDTH_PX);

/** A width in pixels as the `width` Excel stores. */
export const excelColumnWidth = (px: number): number => Math.round((px / DIGIT_WIDTH_PX) * WIDTH_STEPS) / WIDTH_STEPS;

/** A stored `width` as the pixels Excel draws it at, by ECMA-376's formula. */
export const columnWidthPx = (width: number): number => Math.trunc(((WIDTH_STEPS * width + WIDTH_ROUNDING_STEPS) / WIDTH_STEPS) * DIGIT_WIDTH_PX);

/** A height in pixels as the points Excel stores. */
export const excelRowPoints = (px: number): number => px * POINTS_PER_PX;

/** A stored height in points as whole pixels. */
export const rowHeightPx = (points: number): number => Math.round(points / POINTS_PER_PX);
