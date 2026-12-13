// The pivot field editor's state: the active sheet's pivots, the one whose fields are open, its source's
// fields, and a change to it saved as any edit is (pivotFieldMoves.ts). One change at a time: a change made
// while the last is still saving would start from the sheets before it, and its save would undo it. A change
// starts from the sheets last sent, so a cell edit still saving is kept.

import { computed, ref, watch, type Ref } from "vue";
import { isRecord } from "agentcalc/internal/guards";
import { readPivotTables } from "agentcalc/internal/pivotTables";
import { storedHeader } from "../core/pivotSourceHeader";
import { pivotChangeRefusal } from "../core/pivotChangeRefusal";
import type { SpreadsheetSheet } from "../core/types";

/** A readable pivot of the active sheet: its sheet's name, its place in the sheet's `pivots`, its anchor and its stored entry. */
export interface ShownPivot {
  sheet: string;
  index: number;
  at: string;
  entry: Record<string, unknown>;
}

export interface PivotEditorSources {
  resolvedSheets: Ref<SpreadsheetSheet[]>;
  activeSheetIndex: Ref<number>;
  editableData: Ref<string>;
  persistSheets: (sheets: SpreadsheetSheet[]) => Promise<void>;
  /** The sheets as last sent: the latest save still in flight, else the ones shown. */
  latestSheets: () => SpreadsheetSheet[];
  /** Runs before an accepted change is saved. */
  beforeSave: () => void;
}

/** The sheet's pivots the engine can read, keeping each one's place in the stored list. */
function readablePivots(sheet: SpreadsheetSheet | undefined): ShownPivot[] {
  const stored = Array.isArray(sheet?.pivots) ? sheet.pivots : [];
  return stored.flatMap((entry: unknown, index) => {
    const read = readPivotTables([entry]).pivots[0];
    return read === undefined || !isRecord(entry) ? [] : [{ sheet: sheet?.name ?? "", index, at: read.at, entry }];
  });
}

/** The source's field names as its stored header row holds them; none when they cannot be told. */
function sourceFields(entry: Record<string, unknown>, sheets: readonly SpreadsheetSheet[], ownSheet: string): string[] {
  const read = readPivotTables([entry]).pivots[0];
  const header = read === undefined ? null : storedHeader(read, sheets, ownSheet);
  return (header ?? []).flatMap((value) => (typeof value === "string" && value.trim() !== "" ? [value.trim()] : []));
}

/** The workbook with pivot `index` of sheet `sheetIndex` replaced by `entry`. */
function withPivotEntry(sheets: readonly SpreadsheetSheet[], sheetIndex: number, index: number, entry: Record<string, unknown>): SpreadsheetSheet[] {
  return sheets.map((sheet, place) =>
    place === sheetIndex && Array.isArray(sheet.pivots) ? { ...sheet, pivots: sheet.pivots.map((each: unknown, at) => (at === index ? entry : each)) } : sheet,
  );
}

/** The pivot opened: its sheet, its place in the sheet's `pivots` and its anchor. */
export type OpenedPivot = Pick<ShownPivot, "sheet" | "index" | "at">;

/** The opened pivot among `pivots`, or null once its sheet, its place or its anchor is no longer the pivot's: a
 *  pivot taken out shifts the places after it, a sheet replaced brings others, and the editor must not go on
 *  editing whichever pivot comes there. */
export const openedAmong = (pivots: readonly ShownPivot[], opened: OpenedPivot | null): ShownPivot | null =>
  pivots.find((pivot) => opened !== null && pivot.sheet === opened.sheet && pivot.index === opened.index && pivot.at === opened.at) ?? null;

/** The active sheet's readable pivots, the open one and its source's fields. */
function shownPivots({ resolvedSheets, activeSheetIndex }: PivotEditorSources, opened: Ref<OpenedPivot | null>) {
  const activeSheet = computed(() => resolvedSheets.value[activeSheetIndex.value]);
  const pivots = computed(() => readablePivots(activeSheet.value));
  const open = computed(() => openedAmong(pivots.value, opened.value));
  const fields = computed(() => (open.value === null ? [] : sourceFields(open.value.entry, resolvedSheets.value, activeSheet.value?.name ?? "")));
  return { pivots, open, fields };
}

type PivotChange = (entry: Record<string, unknown>) => Record<string, unknown> | string;

const PIVOT_MOVED = "the pivot changed while the last edit was saving; try again";

/** The open pivot as the sheets last sent hold it, or null when it is no longer there. */
function sentPivot(sources: PivotEditorSources, open: ShownPivot): { sheets: SpreadsheetSheet[]; pivot: ShownPivot } | null {
  const sheets = sources.latestSheets();
  const pivot = openedAmong(readablePivots(sheets[sources.activeSheetIndex.value]), open);
  return pivot === null ? null : { sheets, pivot };
}

/** Saves the open pivot as a change leaves it, one save at a time; a reason the change gives is kept instead. */
function pivotSaver(sources: PivotEditorSources, open: Ref<ShownPivot | null>, saving: Ref<boolean>, refusal: Ref<string>) {
  return async (change: PivotChange): Promise<void> => {
    if (open.value === null || saving.value) return;
    const sent = sentPivot(sources, open.value);
    const changed = sent === null ? PIVOT_MOVED : (pivotChangeRefusal(sent.sheets[sources.activeSheetIndex.value]) ?? change(sent.pivot.entry));
    refusal.value = typeof changed === "string" ? changed : "";
    if (sent === null || typeof changed === "string") return;
    const sheets = withPivotEntry(sent.sheets, sources.activeSheetIndex.value, sent.pivot.index, changed);
    sources.beforeSave();
    saving.value = true;
    sources.editableData.value = JSON.stringify(sheets, null, 2);
    try {
      await sources.persistSheets(sheets);
    } finally {
      saving.value = false;
    }
  };
}

export function usePivotEditor(sources: PivotEditorSources) {
  const saving = ref(false);
  const opened = ref<OpenedPivot | null>(null);
  const refusal = ref("");
  const { pivots, open, fields } = shownPivots(sources, opened);
  // Shown as soon as the pivot is open, so the person knows before trying; a change is refused again when saved.
  const locked = computed(() => (open.value === null ? "" : (pivotChangeRefusal(sources.resolvedSheets.value[sources.activeSheetIndex.value]) ?? "")));
  watch(sources.activeSheetIndex, () => {
    opened.value = null;
  });
  function toggle(pivot: ShownPivot): void {
    opened.value = open.value?.index === pivot.index ? null : { sheet: pivot.sheet, index: pivot.index, at: pivot.at };
    refusal.value = "";
  }
  const shownRefusal = computed(() => refusal.value || locked.value);
  return { pivots, open, fields, saving, refusal: shownRefusal, toggle, apply: pivotSaver(sources, open, saving, refusal) };
}
