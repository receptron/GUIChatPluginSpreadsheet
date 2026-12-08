// Which tab stays active when sheets are moved or deleted, and the identity each tab is keyed by. Pure.

/** Where the active sheet is after the sheet at `from` moves to `to`. */
export function activeAfterMove(active: number, from: number, to: number): number {
  if (active === from) return to;
  if (from < active && to >= active) return active - 1;
  if (from > active && to <= active) return active + 1;
  return active;
}

/** The active sheet after the sheet at `deleted` goes: the same sheet, or the one now in the deleted one's place. */
export function activeAfterDelete(active: number, deleted: number, remaining: number): number {
  const shifted = deleted < active ? active - 1 : active;
  return Math.max(0, Math.min(shifted, remaining - 1));
}

/** A key per tab, its sheet's name; a name repeated in a workbook gets its occurrence number, so keys stay unique. */
export function tabKeys(names: readonly string[]): string[] {
  return names.map((name, index) => {
    const earlier = names.slice(0, index).filter((other) => other === name).length;
    return earlier === 0 ? name : `${name}\u0000${earlier}`;
  });
}
