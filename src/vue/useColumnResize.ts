// Dragging a column letter's right edge to resize the column, and a double-click on the edge to give it
// back its natural width. The widths are kept per sheet for as long as the card shows this workbook; a
// sheet that stores widths starts from them, once its table has been drawn and measured.

import { computed, nextTick, onUnmounted, ref, shallowRef, watch, type ComputedRef, type Ref } from "vue";
import { columnIndexFromAttribute } from "./sheetHeadings";
import {
  RESIZE_COLUMN_ATTRIBUTE,
  storedWidthsChanged,
  widthOf,
  widthsAtDragStart,
  widthsFromStored,
  withNaturalWidth,
  withWidth,
  type MeasuredWidths,
  type SheetWidths,
} from "./columnWidths";

interface Drag {
  /** The sheet the drag began on, which it keeps resizing even if another sheet is shown meanwhile. */
  sheet: number;
  col: number;
  startX: number;
  startWidth: number;
}

const handleColumn = (target: EventTarget | null): number | null => {
  const handle = target instanceof Element ? target.closest(`[${RESIZE_COLUMN_ATTRIBUTE}]`) : null;
  return handle ? columnIndexFromAttribute(handle.getAttribute(RESIZE_COLUMN_ATTRIBUTE)) : null;
};

/** The widths the column letters show at now, read from the table on screen. */
function measure(container: HTMLElement): MeasuredWidths {
  const corner = container.querySelector("thead th.ss-corner")?.getBoundingClientRect().width ?? 0;
  const handles = [...container.querySelectorAll(`thead [${RESIZE_COLUMN_ATTRIBUTE}]`)];
  const columns = new Map(
    handles.flatMap((handle): [number, number][] => {
      const col = columnIndexFromAttribute(handle.getAttribute(RESIZE_COLUMN_ATTRIBUTE));
      const heading = handle.closest("th");
      return col === null || !heading ? [] : [[col, heading.getBoundingClientRect().width]];
    }),
  );
  return { corner, columns };
}

export function useColumnResize(
  tableContainer: Ref<HTMLElement | null>,
  activeSheetIndex: Ref<number>,
  storedWidths: ComputedRef<ReadonlyMap<number, number>>,
  /** Told the width a drag ends at, or null for a double-click back to the content's width, to save it. */
  onWidthChosen: (sheetIndex: number, col: number, width_px: number | null) => void = () => undefined,
) {
  const bySheet = shallowRef<ReadonlyMap<number, SheetWidths>>(new Map());
  // The sheets whose stored widths the table has taken, so a double-click back to natural widths is not undone.
  const adopted = shallowRef<ReadonlySet<number>>(new Set());
  // What each sheet stored when last shown, so a switch that also changes it is seen.
  const seenStored = new Map<number, string>();
  const drag = ref<Drag | null>(null);
  // A drag that ends over the letter is followed by a click, which must not sort the column.
  const swallowClick = ref(false);

  const widths = computed((): SheetWidths | null => bySheet.value.get(activeSheetIndex.value) ?? null);

  const setWidths = (sheet: SheetWidths | null, sheetIndex: number = activeSheetIndex.value) => {
    const next = new Map(bySheet.value);
    if (sheet) next.set(sheetIndex, sheet);
    else next.delete(sheetIndex);
    bySheet.value = next;
  };

  function onMove(event: MouseEvent) {
    const current = drag.value;
    const sheet = current ? bySheet.value.get(current.sheet) : undefined;
    if (!current || !sheet) return;
    setWidths(withWidth(sheet, current.col, current.startWidth + event.clientX - current.startX), current.sheet);
  }

  function stopListening() {
    document.removeEventListener("mousemove", onMove);
    document.removeEventListener("mouseup", onUp);
  }

  function onUp() {
    const finished = drag.value;
    const width = finished ? bySheet.value.get(finished.sheet)?.widths.get(finished.col) : undefined;
    if (finished && width !== undefined && width !== finished.startWidth) onWidthChosen(finished.sheet, finished.col, width);
    drag.value = null;
    swallowClick.value = true;
    setTimeout(() => (swallowClick.value = false));
    stopListening();
  }
  onUnmounted(stopListening);

  /** Starts a drag when the press is on a resize handle; whether it was. */
  function startDrag(event: MouseEvent): boolean {
    const col = handleColumn(event.target);
    const container = tableContainer.value;
    if (col === null || !container || event.button !== 0) return false;
    event.preventDefault();
    const sheet = widthsAtDragStart(widths.value, measure(container));
    setWidths(sheet);
    drag.value = { sheet: activeSheetIndex.value, col, startX: event.clientX, startWidth: widthOf(sheet, col) };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    return true;
  }

  /** Gives a column its natural width back when the double-click is on its handle; whether it was. */
  function resetColumn(target: EventTarget | null): boolean {
    const col = handleColumn(target);
    if (col === null) return false;
    const sheet = widths.value;
    if (sheet) setWidths(withNaturalWidth(sheet, col));
    onWidthChosen(activeSheetIndex.value, col, null);
    return true;
  }

  /** Whether a click is the end of a drag, or on a handle, and so not the table's to act on. */
  const isResizeClick = (target: EventTarget | null): boolean => swallowClick.value || handleColumn(target) !== null;

  // A drag under way ends with nothing saved: the sheet positions it was keyed by may now name other sheets.
  const forgetAll = () => {
    drag.value = null;
    stopListening();
    bySheet.value = new Map();
    adopted.value = new Set();
    seenStored.clear();
  };

  /** Once the shown sheet's table is drawn at its content's widths, gives it the widths the sheet stores. */
  function adoptStoredWidths() {
    const [sheet, container] = [activeSheetIndex.value, tableContainer.value];
    if (adopted.value.has(sheet) || storedWidths.value.size === 0 || !container) return;
    adopted.value = new Set(adopted.value).add(sheet);
    setWidths(widthsFromStored(measure(container), storedWidths.value), sheet);
  }

  // Widths the shown sheet comes to store differently (a file changed on disk, an undo) are taken afresh.
  const storedSignature = computed(() => JSON.stringify([...storedWidths.value]));
  watch(
    [activeSheetIndex, storedSignature],
    ([sheet, stored], [sheetBefore]) => {
      const seen = seenStored.get(sheet);
      seenStored.set(sheet, stored);
      if (storedWidthsChanged(seen, stored, sheet !== sheetBefore)) forgetSheet(sheet);
    },
    { immediate: true },
  );

  function forgetSheet(sheet: number) {
    const next = new Set(adopted.value);
    next.delete(sheet);
    adopted.value = next;
    setWidths(null, sheet);
    // The table may draw the same as before (no widths were kept), so it is not redrawn to take the stored ones.
    if (sheet === activeSheetIndex.value) void nextTick(adoptStoredWidths);
  }

  return { widths, startDrag, resetColumn, isResizeClick, forgetAll, adoptStoredWidths };
}
