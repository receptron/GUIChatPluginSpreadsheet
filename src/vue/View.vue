<template>
  <div class="ss-root w-full h-full flex flex-col" :data-appearance="appearance">
    <div v-if="loading" class="min-h-full p-8 flex items-center justify-center">
      <div class="text-[var(--ss-muted)]">{{ t.loading }}</div>
    </div>
    <div v-else-if="errorMessage" class="min-h-full p-8 flex items-center justify-center">
      <div class="my-4 rounded-lg bg-[var(--ss-error-bg)] p-4 text-[var(--ss-error-text)]">{{ errorMessage }}</div>
    </div>
    <div v-else-if="!resolvedSheets || resolvedSheets.length === 0" class="min-h-full p-8 flex items-center justify-center">
      <div class="text-[var(--ss-muted)]">{{ t.noData }}</div>
    </div>
    <template v-else>
      <div ref="cardScrollArea" class="flex-1 min-h-0 overflow-y-auto">
        <div class="p-4">
          <div class="mb-3 flex items-center justify-between gap-3">
            <h1 class="m-0 min-w-0 truncate text-[17px] font-semibold tracking-[-0.01em]">
              {{ selectedResult.title || t.untitled }}
            </h1>
            <div :class="FIND_CLASSES">
              <input
                v-model="findQuery"
                type="search"
                :class="FIND_INPUT_CLASSES"
                :placeholder="t.find"
                :aria-label="t.find"
                @keydown.enter.prevent="stepFind($event.shiftKey ? -1 : 1)"
                @keydown.esc.prevent="clearFind"
              />
              <span v-if="findQuery !== ''" :class="FIND_COUNT_CLASSES" aria-live="polite">{{ findStatus }}</span>
            </div>
            <button
              class="download-btn flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg-subtle)] px-3 text-[13px] font-medium text-[var(--ss-text)] transition-colors hover:border-[var(--ss-accent)] hover:text-[var(--ss-accent)]"
              @click="downloadExcel"
            >
              <span class="material-icons text-[16px]" aria-hidden="true">download</span>
              {{ t.excel }}
            </button>
          </div>

          <div v-if="fileChangedNotice" class="mb-2 rounded-md bg-[var(--ss-notice-bg)] px-3 py-2 text-[13px] text-[var(--ss-notice-text)]">
            {{ fileChangedNotice }}
          </div>
          <div
            v-if="saveConflict"
            class="mb-2 flex flex-wrap items-center gap-2 rounded-md bg-[var(--ss-notice-bg)] px-3 py-2 text-[13px] text-[var(--ss-notice-text)]"
          >
            <span class="min-w-0 flex-1">{{ t.saveConflict }}</span>
            <button
              class="h-7 rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg)] px-2 text-[var(--ss-text)] hover:bg-[var(--ss-bg-hover)]"
              @click="useFileVersion"
            >
              {{ t.useFileVersion }}
            </button>
            <button
              class="h-7 rounded-md bg-[var(--ss-button-bg)] px-2 text-[var(--ss-on-accent)] hover:bg-[var(--ss-button-bg-hover)]"
              @click="overwriteWithMine"
            >
              {{ t.overwriteWithMine }}
            </button>
          </div>

          <!-- Sheet tabs (if multiple sheets) -->
          <div v-if="resolvedSheets.length > 1" class="mb-3 inline-flex gap-0.5 rounded-lg bg-[var(--ss-bg-header)] p-0.5" role="tablist">
            <button
              v-for="(sheet, index) in resolvedSheets"
              :key="index"
              role="tab"
              :aria-selected="activeSheetIndex === index"
              :class="sheetTabClasses(activeSheetIndex === index)"
              @click="activeSheetIndex = index"
            >
              {{ sheet.name }}
            </button>
          </div>

          <!-- Spreadsheet table -->
          <div v-if="sortState" :class="SORT_NOTICE_CLASSES" role="status">
            <span class="min-w-0 flex-1">{{ t.sortedNotice(indexToCol(sortState.col), sortState.direction) }}</span>
            <button :class="SORT_RESET_CLASSES" @click="sortState = null">{{ t.showStoredOrder }}</button>
          </div>
          <div v-if="filters.size > 0" :class="SORT_NOTICE_CLASSES" role="status">
            <span class="min-w-0 flex-1">{{ t.filteredNotice(dataRowCount - hiddenRows.size, dataRowCount) }}</span>
            <button :class="SORT_RESET_CLASSES" @click="clearFilters">{{ t.showAllRows }}</button>
          </div>
          <FilterMenu
            v-if="filterMenuCol !== null"
            :key="filterMenuCol"
            :letters="indexToCol(filterMenuCol)"
            :values="filterMenuValues"
            :hidden="filters.get(filterMenuCol) ?? NO_HIDDEN_TEXTS"
            @change="setColumnFilter"
            @close="filterMenuCol = null"
          />
          <div
            ref="tableContainer"
            :class="TABLE_CLASSES"
            @mousedown="handleTableMouseDown"
            @click="handleTableClick"
            @dblclick="resetColumn($event.target)"
            v-html="shownHtml"
          ></div>
          <div v-if="selectionSummaryItems.length > 0" :class="SELECTION_STATUS_CLASSES" role="status">
            <span v-for="item in selectionSummaryItems" :key="item.label">
              {{ item.label }}: <span :class="SELECTION_VALUE_CLASSES">{{ item.value }}</span>
            </span>
          </div>
        </div>
      </div>

      <!-- Collapsible Editor -->
      <details v-if="!miniEditorOpen" ref="editorDetails" :class="SOURCE_CLASSES">
        <summary :class="SOURCE_SUMMARY_CLASSES">{{ t.editData }}</summary>
        <textarea ref="editorTextarea" v-model="editableData" :class="EDITOR_CLASSES" spellcheck="false" @input="handleDataEdit"></textarea>
        <button :class="APPLY_BUTTON_CLASSES" :disabled="!hasChanges" @click="applyChanges">{{ t.applyChanges }}</button>
      </details>

      <!-- Mini Editor at Bottom -->
      <div v-if="miniEditorOpen" class="shrink-0 border-t border-t-[var(--ss-border)] bg-[var(--ss-bg-subtle)]">
        <div class="flex items-center gap-2 px-4 py-2">
          <span v-if="miniEditorCell" :class="CELL_REF_CLASSES"> {{ indexToCol(miniEditorCell.col) }}{{ miniEditorCell.row + 1 }} </span>

          <!-- Type Selector -->
          <div class="flex gap-3 border-r border-r-[var(--ss-border)] pr-3">
            <label :class="RADIO_OPTION_CLASSES">
              <input v-model="miniEditorType" type="radio" value="string" :class="RADIO_INPUT_CLASSES" />
              {{ t.stringType }}
            </label>
            <label :class="RADIO_OPTION_CLASSES">
              <input v-model="miniEditorType" type="radio" value="object" :class="RADIO_INPUT_CLASSES" />
              {{ t.formulaType }}
            </label>
          </div>

          <!-- String input -->
          <input
            v-if="miniEditorType === 'string'"
            v-model="miniEditorValue"
            type="text"
            :class="FORM_INPUT_CLASSES"
            :placeholder="t.valuePlaceholder"
            @keyup.enter="saveMiniEditor"
          />

          <!-- Formula inputs -->
          <template v-if="miniEditorType === 'object'">
            <input
              v-model="miniEditorFormula"
              type="text"
              :class="FORM_INPUT_CLASSES"
              :placeholder="t.valueOrFormulaPlaceholder"
              @keyup.enter="saveMiniEditor"
            />
            <input v-model="miniEditorFormat" type="text" :class="FORM_INPUT_CLASSES" :placeholder="t.formatPlaceholder" @keyup.enter="saveMiniEditor" />
          </template>

          <button :class="SAVE_BUTTON_CLASSES" @click="saveMiniEditor">{{ t.update }}</button>
          <button :class="CANCEL_BUTTON_CLASSES" @click="closeMiniEditor">✕</button>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, ref, shallowRef, watch, onMounted, onUnmounted } from "vue";
import { PLUGIN_RUNTIME_KEY, type ToolResult } from "gui-chat-protocol/vue";
import type { SpreadsheetToolData, SpreadsheetSheet } from "../core/types";
import { isSpreadsheetArtifactPath } from "../core/paths";
import { indexToColumn, prefersDayFirst } from "../engine";
import { errorMessage as formatErrorMessage } from "../engine/guards";
import { applyCellHighlights, clearCellHighlights, highlightFound, highlightRange } from "./cellHighlights";
import { useAppearance } from "./appearance";
import { markNumericCells } from "./numericCell";
import {
  APPLY_BUTTON_CLASSES,
  CANCEL_BUTTON_CLASSES,
  CELL_REF_CLASSES,
  EDITOR_CLASSES,
  FIND_CLASSES,
  FIND_COUNT_CLASSES,
  FIND_INPUT_CLASSES,
  FORM_INPUT_CLASSES,
  RADIO_INPUT_CLASSES,
  RADIO_OPTION_CLASSES,
  SAVE_BUTTON_CLASSES,
  SELECTION_STATUS_CLASSES,
  SELECTION_VALUE_CLASSES,
  SOURCE_CLASSES,
  SOURCE_SUMMARY_CLASSES,
  SORT_NOTICE_CLASSES,
  SORT_RESET_CLASSES,
  TABLE_CLASSES,
  sheetTabClasses,
} from "./viewClasses";
import { isCrossOriginHttpUrl } from "./htmlText";
import { useT } from "../lang";
import { createSheetSession, type LoadOutcome } from "./sheetSession";
import { readLoadReply, readSaveReply, type LoadedWorkbook, type SaveReply } from "../core/dispatchReplies";
import { fileChangeAction } from "./fileFollow";
import { useCustomFunctions } from "./useCustomFunctions";
import { useMiniEditor } from "./useMiniEditor";
import { selectCellInEditor } from "./editorSelection";
import { downloadWorkbook } from "./excelDownload";
import { useRenderedTable } from "./useRenderedTable";
import { useCellSelection } from "./useCellSelection";
import { useActiveCalculation } from "./useActiveCalculation";
import { useFind } from "./useFind";
import { isEditableTarget } from "./editableTarget";
import { copyIsTables } from "./copyRange";
import { cellAddressFromId, cellIdOf, columnFromHeadingId, columnIndexFromAttribute, type CellCoord } from "./sheetHeadings";
import { nextSort, sortedRowOrder, withRowOrder, withSortMark, type SortState } from "./sortView";
import { revealDelta, visibleSpan, type Span } from "./revealCell";
import FilterMenu from "./FilterMenu.vue";
import { withColumnWidths, withResizeHandles } from "./columnWidths";
import { useColumnResize } from "./useColumnResize";
import {
  FILTER_COLUMN_ATTRIBUTE,
  NO_FILTER,
  columnValues,
  hiddenRowsOf,
  withColumnFilter,
  withFilterButtons,
  withoutRows,
  type FilterState,
} from "./filterView";

// Import all spreadsheet functions to populate the function registry
import "../engine/functions";

const t = useT();

// Absent outside a host that provides the gui-chat-protocol runtime (a
// standalone demo, MulmoChat): only inline workbooks render there.
const runtime = inject(PLUGIN_RUNTIME_KEY, undefined);
const locale = computed(() => runtime?.locale.value ?? "en");

const props = defineProps<{
  selectedResult: ToolResult<SpreadsheetToolData>;
}>();

const emit = defineEmits<{
  updateResult: [result: ToolResult];
}>();

const loading = ref(false);
const errorMessage = ref("");
const resolvedSheets = ref<SpreadsheetSheet[]>([]);
// The workbook's own functions (#114), visible to its formulas while it is calculated.
const customFunctions = useCustomFunctions(resolvedSheets);

// Declared before fetchSheets, which writes it once a load lands.
const editableData = ref(JSON.stringify(resolvedSheets.value || [], null, 2));

const readDispatchedSheets = (raw: unknown): LoadedWorkbook => {
  const loaded = readLoadReply(raw);
  if (!loaded) throw new Error(t.value.dataMustBeArray);
  return loaded;
};

const readDispatchedSave = (raw: unknown): SaveReply => {
  const reply = readSaveReply(raw);
  if (!reply) throw new Error(t.value.dataMustBeArray);
  return reply;
};

const session = createSheetSession(
  runtime
    ? {
        loadFromHost: (path) => runtime.dispatch({ kind: "loadSpreadsheet", path }, readDispatchedSheets),
        saveToHost: (path, sheets, baseVersion) =>
          runtime.dispatch(
            baseVersion === undefined ? { kind: "saveSpreadsheet", path, sheets } : { kind: "saveSpreadsheet", path, sheets, baseVersion },
            readDispatchedSave,
          ),
      }
    : null,
);

function loadErrorText(outcome: LoadOutcome): string {
  if (outcome.kind === "notSheets") return t.value.dataMustBeArray;
  if (outcome.kind === "noHost") return t.value.loadFailed(outcome.path);
  if (outcome.kind === "loadFailed") return t.value.loadFailed(formatErrorMessage(outcome.error, t.value.unknownError));
  return "";
}

/** Load the selected result's workbook. A load overtaken by a newer one
 *  (the result changed while it was in flight) leaves the state alone. */
async function fetchSheets(resetActiveSheet: boolean): Promise<void> {
  // Clear any stale error from a previous result first, otherwise switching
  // from a failed file-backed load to an inline result leaves the error up.
  errorMessage.value = "";
  loading.value = isSpreadsheetArtifactPath(props.selectedResult.data?.sheets);
  const raw = props.selectedResult.data?.sheets;
  const outcome = await session.load(raw);
  if (!outcome) return;
  loading.value = false;
  if (outcome.kind === "sheets" && isSpreadsheetArtifactPath(raw)) session.adopt(raw, outcome.version);
  resolvedSheets.value = outcome.kind === "sheets" ? outcome.sheets : [];
  errorMessage.value = loadErrorText(outcome);
  editableData.value = JSON.stringify(resolvedSheets.value, null, 2);
  if (resetActiveSheet) activeSheetIndex.value = 0;
}

const fileChangedNotice = ref("");

/** A save the file refused because it changed since this View read it: the user's sheets,
 *  and the file's as they are now, until the user picks one. */
interface SaveConflict {
  path: string;
  mine: SpreadsheetSheet[];
  theirs: SpreadsheetSheet[];
  version: string;
}
const saveConflict = ref<SaveConflict | null>(null);

/** Read the workbook again after the host said it changed on disk — an agent, or
 *  another View, wrote it. Without this, this View kept the old sheets, and its
 *  next edit saved them over the newer file. */
async function refreshFromFile(path: string): Promise<void> {
  const outcome = await session.load(path);
  if (outcome?.kind !== "sheets" || props.selectedResult.data?.sheets !== path) return;
  // While the user is choosing, a newer file replaces the one they would take.
  const conflict = saveConflict.value;
  if (conflict && outcome.version !== undefined) {
    saveConflict.value = { ...conflict, theirs: outcome.sheets, version: outcome.version };
    return;
  }
  const action = fileChangeAction(outcome.sheets, resolvedSheets.value, hasChanges.value, savesInFlight);
  if (action === "same") return;
  if (action === "hold") {
    fileChangedNotice.value = t.value.fileChangedElsewhere;
    return;
  }
  session.adopt(path, outcome.version);
  showFileSheets(outcome.sheets);
  // An open cell editor holds the old cell; its Update would write that over the
  // change. It is closed, and the user told why, rather than left pointing at it.
  const editorWasOpen = miniEditorOpen.value;
  if (editorWasOpen) closeMiniEditor();
  fileChangedNotice.value = editorWasOpen ? t.value.cellEditorClosedByChange : "";
}

/** The sheets of saves sent but not yet finished, so their own file notification
 *  is recognised as this View's echo. */
const savesInFlight: SpreadsheetSheet[][] = [];

const fileSubscription: { stop: (() => void) | null } = { stop: null };

function stopFollowingFile(): void {
  fileSubscription.stop?.();
  fileSubscription.stop = null;
}

/** Subscribe to the workbook's file channel, replacing any earlier subscription. */
function followFile(raw: unknown): void {
  stopFollowingFile();
  fileChangedNotice.value = "";
  saveConflict.value = null;
  if (!runtime || !isSpreadsheetArtifactPath(raw)) return;
  fileSubscription.stop = runtime.pubsub.subscribe(`file:${raw}`, () => void refreshFromFile(raw));
}

/** Persist edited sheets to disk when file-backed, and emit updateResult. */
async function persistSheets(sheets: SpreadsheetSheet[]): Promise<void> {
  const raw = props.selectedResult.data?.sheets;
  const filePath = isSpreadsheetArtifactPath(raw) ? raw : null;
  if (filePath) {
    savesInFlight.push(sheets);
    try {
      const reply = await session.save(filePath, sheets);
      if (reply.kind === "conflict") {
        if (props.selectedResult.data?.sheets === raw) saveConflict.value = { path: filePath, mine: sheets, theirs: reply.sheets, version: reply.version };
        return;
      }
    } catch (error) {
      errorMessage.value = t.value.saveFailed(formatErrorMessage(error, t.value.unknownError));
      return;
    } finally {
      savesInFlight.splice(savesInFlight.indexOf(sheets), 1);
    }
    // The file is saved either way; only the result still on screen may take the edit.
    if (props.selectedResult.data?.sheets !== raw) return;
    // What is saved is what is shown now, so a notice about an earlier version is stale.
    fileChangedNotice.value = "";
    saveConflict.value = null;
  }

  resolvedSheets.value = sheets;

  const updatedResult: ToolResult<SpreadsheetToolData> = {
    ...props.selectedResult,
    data: {
      ...props.selectedResult.data,
      sheets: filePath ?? sheets,
    },
  };
  emit("updateResult", updatedResult);
}

/** Show the file's sheets, dropping what the editors hold. */
function showFileSheets(sheets: SpreadsheetSheet[]): void {
  resolvedSheets.value = sheets;
  editableData.value = JSON.stringify(sheets, null, 2);
}

/** Keep the file as it is now; the user's refused edit is dropped. */
function useFileVersion(): void {
  const conflict = saveConflict.value;
  if (!conflict) return;
  saveConflict.value = null;
  session.adopt(conflict.path, conflict.version);
  showFileSheets(conflict.theirs);
  if (miniEditorOpen.value) closeMiniEditor();
  fileChangedNotice.value = "";
}

/** Write the user's edit over the file as it is now. If the file changes yet again
 *  before this lands, the save is refused again and the user asked again. */
async function overwriteWithMine(): Promise<void> {
  const conflict = saveConflict.value;
  if (!conflict) return;
  saveConflict.value = null;
  session.adopt(conflict.path, conflict.version);
  await persistSheets(conflict.mine);
}

const activeSheetIndex = ref(0);

void fetchSheets(false);
followFile(props.selectedResult.data?.sheets);

const editorTextarea = ref<HTMLTextAreaElement | null>(null);
const editorDetails = ref<HTMLDetailsElement | null>(null);
const tableContainer = ref<HTMLDivElement | null>(null);
const cardScrollArea = ref<HTMLDivElement | null>(null);

const {
  miniEditorOpen,
  miniEditorCell,
  miniEditorValue,
  miniEditorType,
  miniEditorFormula,
  miniEditorFormat,
  referencedCells,
  openMiniEditor,
  closeMiniEditor,
  saveMiniEditor,
  handleKeyboardNavigation,
} = useMiniEditor({ editableData, activeSheetIndex, persistSheets });

// Check if spreadsheet data has been modified
const hasChanges = computed(() => {
  try {
    const currentData = JSON.stringify(resolvedSheets.value || [], null, 2);
    return editableData.value !== currentData;
  } catch {
    return false;
  }
});

// Short alias used in the template column header.
const indexToCol = indexToColumn;

// Render the active sheet as HTML table
const renderedHtml = useRenderedTable({ resolvedSheets, activeSheetIndex, customFunctions, locale, messages: t });

// A click on a column letter sorts the shown rows; only their order on screen changes (sortView.ts).
const sortState = ref<SortState | null>(null);
// A column's filter button hides rows by value; only which rows show on screen changes (filterView.ts).
const filters = shallowRef<FilterState>(NO_FILTER);
const filterMenuCol = ref<number | null>(null);
const NO_HIDDEN_TEXTS: ReadonlySet<string> = new Set();
function clearFilters() {
  filters.value = NO_FILTER;
  filterMenuCol.value = null;
}
watch(activeSheetIndex, () => {
  sortState.value = null;
  clearFilters();
});

const { values, texts, storedData } = useActiveCalculation({ resolvedSheets, activeSheetIndex, customFunctions, locale });

// The texts are read only while a filter is set, so an unfiltered card costs no extra calculation.
const hiddenRows = computed((): ReadonlySet<number> => (filters.value.size === 0 ? new Set() : hiddenRowsOf(texts.value, filters.value)));
const dataRowCount = computed(() => Math.max(0, texts.value.length - 1));
const filterMenuValues = computed(() => (filterMenuCol.value === null ? [] : columnValues(values.value, texts.value, filterMenuCol.value, locale.value)));
function setColumnFilter(hidden: ReadonlySet<string>) {
  if (filterMenuCol.value !== null) filters.value = withColumnFilter(filters.value, filterMenuCol.value, hidden);
}

const {
  range: selectedRange,
  summary: selectionSummaryItems,
  extendTo: extendSelectionTo,
  clear: clearSelection,
  copyText: selectionCopyText,
} = useCellSelection({ values, texts, activeSheetIndex, locale, messages: t, editingCell: miniEditorCell, editorOpen: miniEditorOpen, hiddenRows });

const sortedHtml = computed(() => {
  const sort = sortState.value;
  if (!sort) return renderedHtml.value;
  return withSortMark(withRowOrder(renderedHtml.value, sortedRowOrder(values.value, sort, locale.value)), sort);
});

// A column letter's right edge resizes the column on the card only (columnWidths.ts).
const { widths: columnWidths, startDrag, resetColumn, isResizeClick, forgetAll: forgetColumnWidths } = useColumnResize(tableContainer, activeSheetIndex);

const shownHtml = computed(() => {
  const filtered = withFilterButtons(withoutRows(sortedHtml.value, hiddenRows.value), filters.value, t.value.filterColumn);
  const withHandles = withResizeHandles(filtered);
  return columnWidths.value ? withColumnWidths(withHandles, columnWidths.value) : withHandles;
});

const {
  query: findQuery,
  matches: foundCells,
  currentIndex: findIndex,
  current: currentFound,
  step: stepFind,
  clear: clearFind,
} = useFind({ texts, storedData, hiddenRows });
const findStatus = computed(() => (foundCells.value.length === 0 ? t.value.findNoMatch : t.value.findPosition(findIndex.value + 1, foundCells.value.length)));

// Download as Excel file
const downloadExcel = () =>
  downloadWorkbook(resolvedSheets.value, props.selectedResult.title, { customFunctions: customFunctions.value, preferDDMMYYYY: prefersDayFirst(locale.value) });

function handleDataEdit() {
  // Just update the local state, don't apply yet
  // User needs to click "Apply Changes" button
}

// External http(s) links inside cells (XLSX hyperlink fields) open in a new
// tab instead of navigating the host app away.
function handleExternalLinkClick(event: MouseEvent): boolean {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  const anchor = event.target instanceof Element ? event.target.closest("a") : null;
  if (!anchor || !isCrossOriginHttpUrl(anchor.href, window.location.origin)) return false;
  event.preventDefault();
  if (runtime) runtime.openUrl(anchor.href);
  else window.open(anchor.href, "_blank", "noopener,noreferrer");
  return true;
}

// A shift-click extends the selection; without this the browser also selects the text between clicks.
function handleTableMouseDown(event: MouseEvent) {
  if (startDrag(event)) return;
  if (event.shiftKey && event.target instanceof Element && event.target.closest("td")) event.preventDefault();
}

function handleSelectionKey(event: KeyboardEvent) {
  if (event.key === "Escape" && selectedRange.value) clearSelection();
}

// Ctrl/Cmd+C with a selection shown copies it for a paste into Sheets or Excel; text the person selected, or a text field, keeps its own copy.
function handleSelectionCopy(event: ClipboardEvent) {
  if (!copyIsTables(isEditableTarget(event.target), String(window.getSelection() ?? "")) || !event.clipboardData) return;
  const text = selectionCopyText();
  if (text === null) return;
  event.clipboardData.setData("text/plain", text);
  event.preventDefault();
}

function handleFilterButtonClick(target: EventTarget | null): boolean {
  const button = target instanceof Element ? target.closest(`[${FILTER_COLUMN_ATTRIBUTE}]`) : null;
  const col = button ? columnIndexFromAttribute(button.getAttribute(FILTER_COLUMN_ATTRIBUTE)) : null;
  if (col === null) return false;
  filterMenuCol.value = filterMenuCol.value === col ? null : col;
  return true;
}

function handleHeadingClick(target: EventTarget | null): boolean {
  const heading = target instanceof Element ? target.closest("th") : null;
  const col = heading ? columnFromHeadingId(heading.id) : null;
  if (col === null) return false;
  sortState.value = nextSort(sortState.value, col);
  return true;
}

function handleTableClick(event: MouseEvent) {
  if (isResizeClick(event.target) || handleExternalLinkClick(event) || handleFilterButtonClick(event.target) || handleHeadingClick(event.target)) return;
  const cell = event.target instanceof Element ? event.target.closest("td") : null;
  // Only data cells carry an address; the column letters and row numbers are <th>.
  const address = cell ? cellAddressFromId(cell.id) : null;
  if (!address) return;
  const { row: rowIndex, col: colIndex } = address;

  // Check if the main editor details is open
  const isEditorOpen = editorDetails.value?.open ?? false;

  if (!isEditorOpen && event.shiftKey && miniEditorOpen.value) {
    extendSelectionTo(address);
    return;
  }
  // A plain click starts over even where the editor does not open, such as a cell past a short row.
  clearSelection();

  // If editor is closed, open mini editor
  if (!isEditorOpen) {
    openMiniEditor(rowIndex, colIndex);
    return;
  }

  // If editor is open, try to find and select this cell in the editor.
  if (!editorTextarea.value) return;
  selectCellInEditor(editorTextarea.value, editableData.value, activeSheetIndex.value, rowIndex, colIndex);
}

async function applyChanges() {
  try {
    // Parse the edited JSON
    const parsedSheets = JSON.parse(editableData.value);

    // Validate it's an array
    if (!Array.isArray(parsedSheets)) {
      throw new Error(t.value.dataMustBeArray);
    }

    // Persist to disk (if file-backed) and emit update
    await persistSheets(parsedSheets);

    // Reset to first sheet after update
    activeSheetIndex.value = 0;
  } catch (error) {
    alert(t.value.invalidJsonAlert(formatErrorMessage(error, t.value.unknownError)));
  }
}

// Watch for external changes to selectedResult
watch(
  () => props.selectedResult.data?.sheets,
  (sheets) => {
    void fetchSheets(true);
    followFile(sheets);
    // Another workbook: a sort, filter or column widths set on this one do not carry over, even when the sheet index stays 0.
    sortState.value = null;
    clearFilters();
    forgetColumnWidths();
  },
);

// Reset active sheet if it's out of bounds
watch(
  () => resolvedSheets.value?.length,
  (length) => {
    if (length && activeSheetIndex.value >= length) {
      activeSheetIndex.value = 0;
    }
  },
);

// Highlight selected cell and referenced cells when mini editor is
// open. The per-step DOM work lives in cellHighlights.ts so this
// callback stays trivial and the complexity lands on the helpers,
// each of which is linear.
watch(
  [miniEditorOpen, miniEditorCell, referencedCells, shownHtml, selectedRange, foundCells, currentFound],
  () => {
    clearCellHighlights(tableContainer.value);
    highlightFound(tableContainer.value, foundCells.value, currentFound.value);
    if (!miniEditorOpen.value) return;
    highlightRange(tableContainer.value, selectedRange.value);
    applyCellHighlights(tableContainer.value, miniEditorCell.value, referencedCells.value);
  },
  { flush: "post" },
);

const verticalSpan = (rect: DOMRect): Span => ({ start: rect.top, end: rect.bottom });
const horizontalSpan = (rect: DOMRect): Span => ({ start: rect.left, end: rect.right });

// The current match is scrolled into view inside the table's own area, clear of the sticky letters,
// the sheet's first row and the row numbers, and of the card's scroll area around the table.
function revealInTable(cell: CellCoord) {
  const container = tableContainer.value;
  const element = container?.querySelector(`#${cellIdOf(cell)}`);
  if (!container || !element) return;
  const view = container.getBoundingClientRect();
  const item = element.getBoundingClientRect();
  // The first row's number is stuck at both edges, so its bottom and right are where the cells start showing.
  const corner = container.querySelector("tbody th")?.getBoundingClientRect();
  const clips = cardScrollArea.value ? [cardScrollArea.value.getBoundingClientRect()] : [];
  // A cell in the sheet's first row is stuck in view already.
  if (cell.row > 0)
    container.scrollTop += revealDelta(visibleSpan(verticalSpan(view), corner?.bottom ?? view.top, clips.map(verticalSpan)), verticalSpan(item));
  container.scrollLeft += revealDelta(visibleSpan(horizontalSpan(view), corner?.right ?? view.left, clips.map(horizontalSpan)), horizontalSpan(item));
}

watch(
  currentFound,
  (cell) => {
    if (cell) revealInTable(cell);
  },
  { flush: "post" },
);

// The host's light or dark page, so the card is drawn to match it (style.css).
const appearance = useAppearance();

// Numbers line up on the right; the table is re-rendered as HTML, so they are found after each render.
watch(shownHtml, () => markNumericCells(tableContainer.value), { flush: "post", immediate: true });

// Add keyboard event listener on mount
onMounted(() => {
  document.addEventListener("keydown", handleKeyboardNavigation);
  document.addEventListener("keydown", handleSelectionKey);
  document.addEventListener("copy", handleSelectionCopy);
});

// Remove keyboard event listener on unmount
onUnmounted(() => {
  document.removeEventListener("keydown", handleKeyboardNavigation);
  document.removeEventListener("keydown", handleSelectionKey);
  document.removeEventListener("copy", handleSelectionCopy);
  stopFollowingFile();
});
</script>
