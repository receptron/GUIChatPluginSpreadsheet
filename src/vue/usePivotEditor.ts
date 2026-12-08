// The pivot field editor's state: the active sheet's pivots, the one whose fields are open, its source's
// fields, and a change to it saved as any edit is (pivotFieldMoves.ts). One change at a time: a change made
// while the last is still saving would start from the sheets before it, and its save would undo it.

import { computed, ref, watch, type Ref } from "vue";
import { isRecord } from "../engine/guards";
import { readPivotTables } from "../engine/pivotTables";
import { storedHeader } from "../core/pivotSourceHeader";
import type { SpreadsheetSheet } from "../core/types";

/** A readable pivot of the active sheet: its place in the sheet's `pivots`, its anchor and its stored entry. */
export interface ShownPivot {
  index: number;
  at: string;
  entry: Record<string, unknown>;
}

export interface PivotEditorSources {
  resolvedSheets: Ref<SpreadsheetSheet[]>;
  activeSheetIndex: Ref<number>;
  editableData: Ref<string>;
  persistSheets: (sheets: SpreadsheetSheet[]) => Promise<void>;
}

/** The sheet's pivots the engine can read, keeping each one's place in the stored list. */
function readablePivots(sheet: SpreadsheetSheet | undefined): ShownPivot[] {
  const stored = Array.isArray(sheet?.pivots) ? sheet.pivots : [];
  return stored.flatMap((entry: unknown, index) => {
    const read = readPivotTables([entry]).pivots[0];
    return read === undefined || !isRecord(entry) ? [] : [{ index, at: read.at, entry }];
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

/** The active sheet's readable pivots, the open one and its source's fields. */
function shownPivots({ resolvedSheets, activeSheetIndex }: PivotEditorSources, openIndex: Ref<number | null>) {
  const activeSheet = computed(() => resolvedSheets.value[activeSheetIndex.value]);
  const pivots = computed(() => readablePivots(activeSheet.value));
  const open = computed(() => pivots.value.find((pivot) => pivot.index === openIndex.value) ?? null);
  const fields = computed(() => (open.value === null ? [] : sourceFields(open.value.entry, resolvedSheets.value, activeSheet.value?.name ?? "")));
  return { pivots, open, fields };
}

type PivotChange = (entry: Record<string, unknown>) => Record<string, unknown> | string;

/** Saves the open pivot as a change leaves it, one save at a time; a reason the change gives is kept instead. */
function pivotSaver(sources: PivotEditorSources, open: Ref<ShownPivot | null>, saving: Ref<boolean>, refusal: Ref<string>) {
  return async (change: PivotChange): Promise<void> => {
    const pivot = open.value;
    if (pivot === null || saving.value) return;
    const changed = change(pivot.entry);
    refusal.value = typeof changed === "string" ? changed : "";
    if (typeof changed === "string") return;
    const sheets = withPivotEntry(sources.resolvedSheets.value, sources.activeSheetIndex.value, pivot.index, changed);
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
  const openIndex = ref<number | null>(null);
  const refusal = ref("");
  const { pivots, open, fields } = shownPivots(sources, openIndex);
  watch(sources.activeSheetIndex, () => {
    openIndex.value = null;
  });
  function toggle(index: number): void {
    openIndex.value = openIndex.value === index ? null : index;
    refusal.value = "";
  }
  return { pivots, open, fields, saving, refusal, toggle, apply: pivotSaver(sources, open, saving, refusal) };
}
