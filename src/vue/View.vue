<template>
  <div class="ss-root w-full h-full flex flex-col outline-none" :data-appearance="appearance" tabindex="-1" @keydown="handleHistoryKey">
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
              class="replace-toggle"
              :class="ICON_BUTTON_CLASSES"
              :aria-pressed="replaceOpen"
              :title="t.findReplace"
              :aria-label="t.findReplace"
              @click="toggleReplace"
            >
              <span class="material-icons text-[18px]" aria-hidden="true">find_replace</span>
            </button>
            <button class="undo-btn" :class="ICON_BUTTON_CLASSES" :disabled="!canUndo" :title="t.undo" :aria-label="t.undo" @click="undoEdit">
              <span class="material-icons text-[18px]" aria-hidden="true">undo</span>
            </button>
            <button class="redo-btn" :class="ICON_BUTTON_CLASSES" :disabled="!canRedo" :title="t.redo" :aria-label="t.redo" @click="redoEdit">
              <span class="material-icons text-[18px]" aria-hidden="true">redo</span>
            </button>
            <button
              class="download-btn flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg-subtle)] px-3 text-[13px] font-medium text-[var(--ss-text)] transition-colors hover:border-[var(--ss-accent)] hover:text-[var(--ss-accent)]"
              @click="downloadExcel"
            >
              <span class="material-icons text-[16px]" aria-hidden="true">download</span>
              {{ t.excel }}
            </button>
            <button
              class="csv-download-btn flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg-subtle)] px-3 text-[13px] font-medium text-[var(--ss-text)] transition-colors hover:border-[var(--ss-accent)] hover:text-[var(--ss-accent)]"
              :title="t.csvTitle"
              @click="downloadCsv"
            >
              <span class="material-icons text-[16px]" aria-hidden="true">download</span>
              {{ t.csv }}
            </button>
            <button
              class="ods-download-btn flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg-subtle)] px-3 text-[13px] font-medium text-[var(--ss-text)] transition-colors hover:border-[var(--ss-accent)] hover:text-[var(--ss-accent)]"
              :title="t.odsTitle"
              @click="downloadOdsFile"
            >
              <span class="material-icons text-[16px]" aria-hidden="true">download</span>
              {{ t.ods }}
            </button>
          </div>

          <div v-if="replaceOpen" :class="REPLACE_BAR_CLASSES">
            <input
              v-model="replacement"
              type="text"
              :class="FIND_INPUT_CLASSES"
              :placeholder="t.replaceWith"
              :aria-label="t.replaceWith"
              @keydown.enter.prevent="replaceCurrent"
            />
            <button class="replace-btn" :class="REPLACE_BUTTON_CLASSES" :disabled="!currentFound" @click="replaceCurrent">{{ t.replace }}</button>
            <button class="replace-all-btn" :class="REPLACE_BUTTON_CLASSES" :disabled="foundCells.length === 0" @click="replaceAll">
              {{ t.replaceAll }}
            </button>
            <label :class="REPLACE_OPTION_CLASSES"><input v-model="findMatchCase" type="checkbox" />{{ t.matchCase }}</label>
            <label :class="REPLACE_OPTION_CLASSES"><input v-model="findWholeCell" type="checkbox" />{{ t.entireCell }}</label>
            <span v-if="lastReplaceCount" :class="FIND_COUNT_CLASSES" aria-live="polite">{{
              t.replaceDone(lastReplaceCount.replaced, lastReplaceCount.refused, lastReplaceCount.locked)
            }}</span>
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

          <SheetTabs
            :names="sheetNames"
            :active="activeSheetIndex"
            :problem="sheetTabProblem"
            :busy="savingSheets"
            @select="activeSheetIndex = $event"
            @add="addSheet"
            @rename="renameTab"
            @delete="deleteTab"
            @move="moveSheet"
          />

          <FilterViewBar
            v-if="!mergedAcrossRows && (sheetViews.views.length > 0 || filters.size > 0 || sortState)"
            :names="sheetViews.views.map((view) => view.name)"
            :picked="pickedView"
            :busy="savingView"
            @pick="pickView"
            @save="saveView"
            @delete="deleteView"
          />
          <SlicerBar
            v-for="slicer in mergedAcrossRows ? [] : sheetViews.slicers"
            :key="slicer.col"
            :letters="indexToCol(slicer.col)"
            :title="slicer.title"
            :values="slicerValues.get(slicer.col) ?? []"
            :hidden="filters.get(slicer.col) ?? NO_HIDDEN_TEXTS"
            :kept="slicerKept.get(slicer.col) ?? NO_HIDDEN_TEXTS"
            @change="setFilterOf(slicer.col, $event)"
          />
          <!-- Spreadsheet table -->
          <div v-if="sortState" :class="SORT_NOTICE_CLASSES" role="status">
            <span class="min-w-0 flex-1">{{ t.sortedNotice(indexToCol(sortState.col), sortState.direction) }}</span>
            <button :class="SORT_RESET_CLASSES" @click="sortState = null">{{ t.showStoredOrder }}</button>
          </div>
          <div v-if="sortRefused && mergedAcrossRows" :class="SORT_NOTICE_CLASSES" role="status">
            <span class="min-w-0 flex-1">{{ t.mergedRowsNoSort }}</span>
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
            :condition="filterMenuCondition"
            :condition-kept="filterMenuConditionKept"
            @change="setColumnFilter"
            @condition="setColumnCondition"
            @close="filterMenuCol = null"
          />
          <div
            ref="tableContainer"
            :class="TABLE_CLASSES"
            @mousedown="handleTableMouseDown"
            @click="handleTableClick"
            @dblclick="resetColumn($event.target)"
            @contextmenu="openHeadingMenu"
            v-html="shownHtml"
          ></div>
          <HeadingMenu
            v-if="headingMenu !== null"
            :target="headingMenu.target"
            :place="headingMenu.place"
            :busy="savingSheets"
            @choose="chooseHeadingAction"
            @close="headingMenu = null"
          />
          <div v-if="selectionSummaryItems.length > 0" :class="SELECTION_STATUS_CLASSES" role="status">
            <span :class="FILL_ACTIONS_CLASSES">
              <button class="fill-down-btn" :class="FILL_BUTTON_CLASSES" title="Ctrl+D" @click="fillCells('down')">{{ t.fillDown }}</button>
              <button class="fill-right-btn" :class="FILL_BUTTON_CLASSES" title="Ctrl+R" @click="fillCells('right')">{{ t.fillRight }}</button>
              <button class="fill-series-btn" :class="FILL_BUTTON_CLASSES" @click="fillSeries">{{ t.fillSeries }}</button>
            </span>
            <span v-for="item in selectionSummaryItems" :key="item.label">
              {{ item.label }}: <span :class="SELECTION_VALUE_CLASSES">{{ item.value }}</span>
            </span>
          </div>
          <div v-if="pivots.length > 0" class="mt-2 flex flex-wrap items-center gap-1">
            <button
              v-for="pivot in pivots"
              :key="pivot.index"
              :class="sheetTabClasses(openPivot?.index === pivot.index)"
              :aria-expanded="openPivot?.index === pivot.index"
              @click="togglePivot(pivot)"
            >
              {{ t.pivotOpen(pivot.at) }}
            </button>
          </div>
          <PivotFieldEditor
            v-if="openPivot !== null"
            :key="openPivot.index"
            :at="openPivot.at"
            :fields="pivotFields"
            :areas="pivotAreas(openPivot.entry)"
            :busy="savingPivot"
            :refusal="pivotRefusal"
            @move="(move) => changePivot((entry) => withFieldMoved(entry, move))"
            @function="(index, aggregation) => changePivot((entry) => withValueFunction(entry, index, aggregation))"
          />
        </div>
      </div>

      <!-- Collapsible Editor -->
      <details v-if="!miniEditorOpen" ref="editorDetails" :class="SOURCE_CLASSES">
        <summary :class="SOURCE_SUMMARY_CLASSES">{{ t.editData }}</summary>
        <textarea ref="editorTextarea" v-model="editableData" :class="EDITOR_CLASSES" spellcheck="false" @input="handleDataEdit"></textarea>
        <button :class="APPLY_BUTTON_CLASSES" :disabled="!hasChanges" @click="applyChanges">{{ t.applyChanges }}</button>
      </details>

      <!-- Mini Editor at Bottom -->
      <CellEditorBar
        v-if="miniEditorOpen"
        v-model:type="miniEditorType"
        v-model:value="miniEditorValue"
        v-model:formula="miniEditorFormula"
        v-model:format="miniEditorFormat"
        :cell="miniEditorCell"
        :note="miniEditorNote"
        :control="editorControlShown"
        :chosen="editorChosen"
        :checked="editorShownValue === true"
        :message="editorRule?.message"
        :verdict="miniEditorVerdict"
        :locked="miniEditorLocked"
        @save="saveMiniEditor"
        @choose="saveChoice"
        @close="closeMiniEditor"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, ref, shallowRef, watch, onMounted, onUnmounted } from "vue";
import { PLUGIN_RUNTIME_KEY, type ToolResult } from "gui-chat-protocol/vue";
import type { SpreadsheetToolData } from "../core/types";
import { noteAt, readCellNotes, type CellNote } from "../core/cellNotes";
import { indexToColumn, prefersDayFirst } from "agentcalc/internal/index";
import { applyCellHighlights, clearCellHighlights, highlightFound, highlightRange } from "./cellHighlights";
import { useAppearance } from "./appearance";
import { markNumericCells } from "./numericCell";
import {
  APPLY_BUTTON_CLASSES,
  EDITOR_CLASSES,
  FIND_CLASSES,
  FIND_COUNT_CLASSES,
  FIND_INPUT_CLASSES,
  FILL_ACTIONS_CLASSES,
  FILL_BUTTON_CLASSES,
  ICON_BUTTON_CLASSES,
  REPLACE_BAR_CLASSES,
  REPLACE_BUTTON_CLASSES,
  REPLACE_OPTION_CLASSES,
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
import { useSheetFile } from "./useSheetFile";
import { errorMessage as formatErrorMessage } from "agentcalc/internal/guards";
import { useCustomFunctions } from "./useCustomFunctions";
import { useMiniEditor } from "./useMiniEditor";
import { selectCellInEditor } from "./editorSelection";
import { downloadWorkbook } from "./excelDownload";
import { downloadOds } from "./odsDownload";
import { csvDownloadHandler } from "./csvDownload";
import { useRenderedTable } from "./useRenderedTable";
import { useShownCalculation } from "./useShownCalculation";
import { useStyledTable } from "./useStyledTable";
import { useConditionalLooks } from "./useConditionalLooks";
import { useValidation } from "./useValidation";
import { withMarkedCells } from "./markedCells";
import { chosenIndex, editorControl, INVALID_ATTRIBUTE, shownValue } from "./validationEditor";
import { storedValue } from "../core/workbookCells";
import { useCellSelection } from "./useCellSelection";
import { useActiveCalculation } from "./useActiveCalculation";
import { gridSizeOf } from "./editableCell";
import { gridWithBlocks } from "./mergedNav";
import { useFind } from "./useFind";
import { useEditHistory } from "./useEditHistory";
import { useReplace } from "./useReplace";
import { historyShortcut } from "./historyShortcut";
import { editedSheet, type Edit } from "./editHistory";
import { readSheets } from "../core/sheetGuards";
import { isEditableTarget } from "./editableTarget";
import { copyIsTables } from "./copyRange";
import { useCellBlocks } from "./useCellBlocks";
import { fillShortcut } from "./fillShortcut";
import { cellAddressFromId, cellIdOf, columnFromHeadingId, columnIndexFromAttribute, type CellCoord } from "./sheetHeadings";
import { nextSort, sortedRowOrder, withRowOrder, withSortMark, type SortState } from "./sortView";
import { revealDelta, visibleSpan, type Span } from "./revealCell";
import CellEditorBar from "./CellEditorBar.vue";
import FilterMenu from "./FilterMenu.vue";
import { useFilterMenuCondition } from "./useFilterMenuCondition";
import FilterViewBar from "./FilterViewBar.vue";
import SlicerBar from "./SlicerBar.vue";
import { useFilterViews } from "./useFilterViews";
import { readMerges, spansRows } from "../core/mergedCells";
import SheetTabs from "./SheetTabs.vue";
import HeadingMenu from "./HeadingMenu.vue";
import { headingChange, headingTargetOf, placeAfterChange, type HeadingAction, type HeadingTarget } from "./headingTarget";
import PivotFieldEditor from "./PivotFieldEditor.vue";
import { usePivotEditor } from "./usePivotEditor";
import { pivotAreas, withFieldMoved, withValueFunction } from "./pivotFieldMoves";
import { useSheetTabs } from "./useSheetTabs";
import { RESIZE_COLUMN_ATTRIBUTE, withColumnWidths, withResizeHandles } from "./columnWidths";
import { useColumnResize } from "./useColumnResize";
import { useColumnWidthSave } from "./useColumnWidthSave";
import { readSheetLayout } from "../core/sheetLayout";
import { isHiddenAt, spanAt } from "../core/axisSpans";
import { layoutRowsToLeaveOut, withoutColumns, withRowHeights } from "./sheetLayoutView";
import { PINNED_COLUMN_CLASS, PINNED_ROW_CLASS, pinFrozenPanes } from "./frozenPanes";
import { FILTER_COLUMN_ATTRIBUTE, NO_FILTER, columnValues, hiddenRowsOf, withFilterButtons, withoutRows, type FilterState } from "./filterView";

// Import all spreadsheet functions to populate the function registry
import "agentcalc/internal/functions/index";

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

const activeSheetIndex = ref(0);

const {
  loading,
  errorMessage,
  resolvedSheets,
  editableData,
  hasChanges,
  fileChangedNotice,
  saveConflict,
  fetchSheets,
  followFile,
  stopFollowingFile,
  persistSheets,
  latestSheets,
  adoptOwnUpdate,
  useFileVersion,
  overwriteWithMine,
} = useSheetFile({
  runtime,
  selectedResult: () => props.selectedResult,
  messages: t,
  activeSheetIndex,
  closeCellEditor,
  onFileReplaced: clearEditHistory,
  emitUpdate: (result) => emit("updateResult", result),
});
// The workbook's own functions (#114), visible to its formulas while it is calculated.
const customFunctions = useCustomFunctions(resolvedSheets);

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
  miniEditorLocked,
  openMiniEditor,
  closeMiniEditor,
  saveMiniEditor,
  saveChoice,
  miniEditorVerdict,
  handleKeyboardNavigation,
} = useMiniEditor({
  editableData,
  activeSheetIndex,
  persistSheets,
  verdictOf: (place, cell) => validation.verdictOf(place, cell),
  recordEdit: (before, after) => editHistory.record(before, after),
  drawnGrid: () => drawnGridSize.value,
  hiddenAxes: () => ({ rows: shownHiddenRows.value, columns: shownHiddenColumns.value }),
  mergedBlocks: () => mergeBlocks.value,
});

// Undo and redo of the card's edits (useEditHistory.ts); each step is saved like an edit.
const editHistory = useEditHistory({ editableData, persistSheets, afterStep: showSteppedEdit });
const { canUndo, canRedo, undo: undoEdit, redo: redoEdit } = editHistory;

function clearEditHistory() {
  editHistory.clear();
}

/** Shows where a step wrote: its sheet, and the cell editor's cell read again if it is open. */
function showSteppedEdit(edit: Edit) {
  const sheet = editedSheet(edit);
  if (sheet !== undefined && sheet !== activeSheetIndex.value) {
    closeMiniEditor();
    activeSheetIndex.value = sheet;
    return;
  }
  refreshCellEditor();
}

/** An open cell editor reads its cell again, after a step or a replace wrote over it. */
function refreshCellEditor() {
  const cell = miniEditorCell.value;
  if (miniEditorOpen.value && cell) openMiniEditor(cell.row, cell.col);
}

// A text field keeps its own undo; the card's history steps only for keys pressed on the card itself.
function handleHistoryKey(event: KeyboardEvent) {
  if (isEditableTarget(event.target)) return;
  const direction = historyShortcut(event);
  if (!direction) return;
  event.preventDefault();
  void (direction === "undo" ? undoEdit() : redoEdit());
}

/** Closes the cell editor if it is open, answering whether it was. */
function closeCellEditor(): boolean {
  const editorWasOpen = miniEditorOpen.value;
  if (editorWasOpen) closeMiniEditor();
  return editorWasOpen;
}

// The note on the cell the editor is open on (cellNotes.ts).
const miniEditorNote = computed((): CellNote | null => {
  const cell = miniEditorCell.value;
  if (!cell) return null;
  return noteAt(readCellNotes(resolvedSheets.value[activeSheetIndex.value]?.notes).notes, cell.row, cell.col) ?? null;
});

// Short alias used in the template column header.
const indexToCol = indexToColumn;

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
// Sorting or filtering moves or hides single rows, which would cut a block merged across rows, so a sheet with one has neither, as Excel refuses.
const mergeBlocks = computed(() => readMerges(resolvedSheets.value[activeSheetIndex.value]?.merges).blocks);
const mergedAcrossRows = computed(() => spansRows(mergeBlocks.value));
const sortRefused = ref(false);

// The shown sheet calculated with no row filtered, which its filters match and list, and as the card draws it, the rows
// the filters hide left out of SUBTOTAL and AGGREGATE (useShownCalculation.ts).
const unfiltered = useActiveCalculation({ resolvedSheets, activeSheetIndex, customFunctions, locale });
const { workbookTexts, storedData } = unfiltered;
// The texts are read only while a filter is set, so an unfiltered card costs no extra calculation.
const hiddenRows = computed((): ReadonlySet<number> => (filters.value.size === 0 ? new Set() : hiddenRowsOf(unfiltered.texts.value, filters.value)));
const cardFilteredRows = computed((): ReadonlySet<number> | null => (filters.value.size === 0 ? null : hiddenRows.value));
const shown = useShownCalculation({ resolvedSheets, activeSheetIndex, customFunctions, locale, cardFilteredRows, unfiltered });
const { values, spills, texts } = shown;
const renderedHtml = useRenderedTable({ resolvedSheets, activeSheetIndex, customFunctions, locale, messages: t, engineSheets: shown.engineSheets });
// Each cell drawn in its style and its format's colour (styledCells.ts), before sorting moves rows.
const looks = useConditionalLooks({ resolvedSheets, activeSheetIndex, customFunctions, locale, values });
const styledHtml = useStyledTable({ renderedHtml, storedData, values, spills, looks });
// Data validation (useValidation.ts): cells breaking their rule circled, and the editor's dropdown, checkbox and checks.
const validation = useValidation({ resolvedSheets, activeSheetIndex, customFunctions, locale, values, editorCell: miniEditorCell, messages: t });
const { brokenMarks, editorRule, editorChoices } = validation;
const validatedHtml = computed(() => withMarkedCells(styledHtml.value, INVALID_ATTRIBUTE, brokenMarks.value));
const editorControlShown = computed(() => editorControl(editorRule.value, editorChoices.value));
const editorShownValue = computed(() => {
  const cell = miniEditorCell.value;
  return cell ? shownValue(storedValue(storedData.value[cell.row]?.[cell.col]), values.value[cell.row]?.[cell.col]) : undefined;
});
const editorChosen = computed(() => chosenIndex(editorChoices.value, editorShownValue.value));

// The shown sheet's stored layout (sheetLayout.ts): its hidden rows join the filter's in what is drawn.
const sheetLayout = computed(() => readSheetLayout(resolvedSheets.value?.[activeSheetIndex.value] ?? {}).layout);
const layoutHiddenRows = computed(() => layoutRowsToLeaveOut(sheetLayout.value.rows, values.value.length, mergeBlocks.value));
const shownHiddenRows = computed((): ReadonlySet<number> =>
  layoutHiddenRows.value.size === 0 ? hiddenRows.value : new Set([...hiddenRows.value, ...layoutHiddenRows.value]),
);
// The grid the table draws, grown to hold the merged blocks, and the columns of it the sheet's layout hides: the arrow keys
// move over it and pass the hidden ones.
const drawnGridSize = computed(() => gridWithBlocks(gridSizeOf(values.value), mergeBlocks.value));
const shownHiddenColumns = computed(
  (): ReadonlySet<number> =>
    new Set(Array.from({ length: drawnGridSize.value.cols }, (_, col) => col).filter((col) => isHiddenAt(sheetLayout.value.columns, col))),
);
// A width the card's drag chooses is saved into the sheet's `columns`, and can be undone.
const { saveColumnWidth } = useColumnWidthSave({ editableData, persistSheets, recordEdit: (before, after) => editHistory.record(before, after) });
const storedWidths = computed(
  (): ReadonlyMap<number, number> =>
    new Map(
      sheetLayout.value.columns.flatMap(({ first, last, size }) =>
        size === undefined ? [] : Array.from({ length: last - first + 1 }, (_, index): [number, number] => [first + index, size]),
      ),
    ),
);
const dataRowCount = computed(() => Math.max(0, texts.value.length - 1));
const filterMenuValues = computed(() =>
  filterMenuCol.value === null ? [] : columnValues(unfiltered.values.value, unfiltered.texts.value, filterMenuCol.value, locale.value),
);
const {
  menuCondition: filterMenuCondition,
  conditionKept: filterMenuConditionKept,
  conditionKeptOf,
  setHiddenOf: setFilterOf,
  setMenuCondition: setColumnCondition,
} = useFilterMenuCondition({ filters, menuCol: filterMenuCol, values: unfiltered.values, texts: unfiltered.texts, locale });
function setColumnFilter(hidden: ReadonlySet<string>) {
  if (filterMenuCol.value !== null) setFilterOf(filterMenuCol.value, hidden);
}

// Saved filter views and slicers (useFilterViews.ts): a sheet opens with its active view, and another
// sheet opens with its own; picking a view sets the filter and sort as setting them by hand would.
const {
  sheetViews,
  picked: pickedView,
  saving: savingView,
  pick: pickView,
  save: saveView,
  remove: deleteView,
  reopen: reopenViews,
  activeFilters,
} = useFilterViews({
  resolvedSheets,
  activeSheetIndex,
  values: unfiltered.values,
  texts: unfiltered.texts,
  workbookTexts,
  locale,
  filters,
  sortState,
  editableData,
  persistSheets,
});
watch(activeSheetIndex, () => {
  filterMenuCol.value = null;
  sortRefused.value = false;
  reopenViews(false);
});
// A view, sort or filter set before the sheet gained such a block would go on cutting it.
watch(mergedAcrossRows, (merged) => {
  if (!merged) return;
  pickView(null);
  clearFilters();
});
const slicerValues = computed(
  () =>
    new Map(
      sheetViews.value.slicers.map(({ col }): [number, string[]] => [col, columnValues(unfiltered.values.value, unfiltered.texts.value, col, locale.value)]),
    ),
);
const slicerKept = computed(() => new Map(sheetViews.value.slicers.map(({ col }): [number, ReadonlySet<string>] => [col, conditionKeptOf(col)])));

const {
  range: selectedRange,
  summary: selectionSummaryItems,
  extendTo: extendSelectionTo,
  clear: clearSelection,
  copyText: selectionCopyText,
} = useCellSelection({
  values,
  texts,
  activeSheetIndex,
  locale,
  messages: t,
  editingCell: miniEditorCell,
  editorOpen: miniEditorOpen,
  hiddenRows: shownHiddenRows,
  filterOn: computed(() => filters.value.size > 0),
});

/** Opens the editor on `cell` again and, once the selection has started over, selects to `focus` again. */
async function reopenEditor(cell: CellCoord, focus: CellCoord | null) {
  openMiniEditor(cell.row, cell.col);
  await nextTick();
  if (focus) extendSelectionTo(focus);
}

// Paste, fill down / right and fill series write a block of cells as one save (useCellBlocks.ts).
const {
  paste: pasteBlock,
  fill: fillCells,
  fillSeries,
} = useCellBlocks({
  editableData,
  activeSheetIndex,
  persistSheets,
  recordEdit: (before, after) => editHistory.record(before, after),
  messages: t,
  editingCell: miniEditorCell,
  selection: selectedRange,
  hiddenRows,
  dayFirst: computed(() => prefersDayFirst(locale.value)),
  reopen: reopenEditor,
});

const sortedHtml = computed(() => {
  const sort = sortState.value;
  if (!sort) return validatedHtml.value;
  return withSortMark(withRowOrder(validatedHtml.value, sortedRowOrder(values.value, sort, locale.value)), sort);
});

// A column letter's right edge resizes the column on the card only (columnWidths.ts); a sheet's stored widths are where it starts.
const {
  widths: columnWidths,
  startDrag,
  resetColumn,
  isResizeClick,
  forgetAll: forgetColumnWidths,
  adoptStoredWidths,
} = useColumnResize(tableContainer, activeSheetIndex, storedWidths, saveColumnWidth);

/** `html` without the shown sheet's hidden columns and with its rows at their stored heights. */
function laidOut(html: string, part: "columns" | "rows"): string {
  const spans = sheetLayout.value[part];
  if (spans.length === 0) return html;
  return part === "columns" ? withoutColumns(html, (col) => isHiddenAt(spans, col)) : withRowHeights(html, (row) => spanAt(spans, row)?.size);
}

const shownHtml = computed(() => {
  const rows = withoutRows(laidOut(sortedHtml.value, "columns"), shownHiddenRows.value);
  const filtered = mergedAcrossRows.value ? rows : withFilterButtons(rows, filters.value, t.value.filterColumn);
  const withHandles = withResizeHandles(filtered);
  return laidOut(columnWidths.value ? withColumnWidths(withHandles, columnWidths.value) : withHandles, "rows");
});

const {
  query: findQuery,
  matchCase: findMatchCase,
  wholeCell: findWholeCell,
  inContents: findInContents,
  options: findOptions,
  matches: foundCells,
  currentIndex: findIndex,
  current: currentFound,
  step: stepFind,
  goOnAfter: findAfter,
  stayAt: findStayAt,
  clear: clearFind,
} = useFind({ texts, storedData, hiddenRows: shownHiddenRows });

// Replace in the matches (replaceCells.ts); each replace is saved as an edit, so it can be undone.
const {
  replacement,
  lastCount: lastReplaceCount,
  replaceCurrent,
  replaceAll,
} = useReplace({
  editableData,
  activeSheetIndex,
  query: findQuery,
  options: findOptions,
  matches: foundCells,
  current: currentFound,
  goOnAfter: findAfter,
  saveEdit: async (before, after) => {
    const saved = editHistory.saveEdit(before, after);
    // The editors hold the replaced sheets at once; the save to the host follows.
    refreshCellEditor();
    await saved;
  },
});
const replaceOpen = ref(false);
// The options live in the replace bar, so closing it takes them away rather than leaving them hidden.
function toggleReplace() {
  replaceOpen.value = !replaceOpen.value;
  findInContents.value = replaceOpen.value;
  if (replaceOpen.value) return;
  findMatchCase.value = false;
  findWholeCell.value = false;
}
const findStatus = computed(() => (foundCells.value.length === 0 ? t.value.findNoMatch : t.value.findPosition(findIndex.value + 1, foundCells.value.length)));

// Download as Excel file
// The tab bar adds, renames, deletes and reorders sheets; widths are kept by sheet position, so they are dropped.
const sheetNames = computed(() => resolvedSheets.value.map((sheet) => sheet.name));
const sheetTabProblem = ref("");
const {
  saving: savingSheets,
  addSheet,
  renameSheet,
  deleteSheet,
  moveSheet,
  changeRowsOrColumns,
} = useSheetTabs({
  resolvedSheets,
  activeSheetIndex,
  editableData,
  persistSheets,
  latestSheets,
  beforeChange: () => {
    closeCellEditor();
    forgetColumnWidths();
    sheetTabProblem.value = "";
    // Adding, renaming, deleting or moving a sheet changes the workbook's shape, which no cell step can undo.
    editHistory.clear();
    // The tab shown after the edit may be another sheet at the same position, which opens with its own view.
    reopenViews(true);
  },
});
const refusal = (problem: string | null): string => (problem === null ? "" : t.value.sheetEditRefused(problem));
function renameTab(index: number, name: string) {
  sheetTabProblem.value = refusal(renameSheet(index, name));
}
function deleteTab(index: number) {
  sheetTabProblem.value = refusal(deleteSheet(index));
}

// A right-click on a row number or column letter offers inserting and deleting rows or columns (headingTarget.ts).
const headingMenu = ref<{ target: HeadingTarget; place: { x: number; y: number } } | null>(null);
// A heading's filter button and resize handle keep the browser's own menu: they are controls, not the heading.
const HEADING_CONTROLS = `[${FILTER_COLUMN_ATTRIBUTE}], [${RESIZE_COLUMN_ATTRIBUTE}]`;
function openHeadingMenu(event: MouseEvent) {
  const element = event.target instanceof Element ? event.target : null;
  const heading = element !== null && element.closest(HEADING_CONTROLS) === null ? element.closest("th") : null;
  const target = heading ? headingTargetOf(heading.id, selectedRange.value) : null;
  if (target === null) return;
  event.preventDefault();
  headingMenu.value = { target, place: { x: event.clientX, y: event.clientY } };
}
// Rows and columns move, so what the View keeps by position (the shown sort, filters, the selection) no longer points where it did;
// the find stays on its match where that cell went.
function chooseHeadingAction(action: HeadingAction) {
  const menu = headingMenu.value;
  headingMenu.value = null;
  const sheet = sheetNames.value[activeSheetIndex.value];
  if (menu === null || sheet === undefined) return;
  const change = headingChange(menu.target, action, sheet);
  const found = currentFound.value;
  const problem = changeRowsOrColumns(change);
  sheetTabProblem.value = refusal(problem);
  if (problem !== null) return;
  if (found !== null) findStayAt(placeAfterChange(found, change));
  sortState.value = null;
  clearFilters();
  clearSelection();
}

// A pivot's field editor saves its entry as any edit is; an open cell editor is closed first, as the tab bar does.
const {
  pivots,
  open: openPivot,
  fields: pivotFields,
  saving: savingPivot,
  refusal: pivotRefusal,
  toggle: togglePivot,
  apply: applyPivot,
} = usePivotEditor({
  resolvedSheets,
  activeSheetIndex,
  editableData,
  persistSheets,
  latestSheets,
  // A pivot's entry is part of the workbook's shape, which no cell step can undo.
  beforeSave: () => editHistory.clear(),
});
function changePivot(change: Parameters<typeof applyPivot>[0]) {
  closeCellEditor();
  void applyPivot(change);
}

const downloadOptions = () => ({
  customFunctions: customFunctions.value,
  preferDDMMYYYY: prefersDayFirst(locale.value),
  filters: activeFilters(),
});
const downloadExcel = () => downloadWorkbook(resolvedSheets.value, props.selectedResult.title, downloadOptions());
const downloadOdsFile = () => downloadOds(resolvedSheets.value, props.selectedResult.title, downloadOptions());

const downloadCsv = csvDownloadHandler({
  resolvedSheets,
  activeSheetIndex,
  title: () => props.selectedResult.title,
  customFunctions,
  locale,
  filters: activeFilters,
});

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

// Ctrl/Cmd+V on the card with a cell chosen pastes the clipboard's cells from there, from the table Excel and Sheets put
// in its HTML when there is one; a text field keeps its own paste.
function handleCellPaste(event: ClipboardEvent) {
  if (isEditableTarget(event.target) || !miniEditorOpen.value) return;
  const clipboard = event.clipboardData;
  if (pasteBlock(clipboard?.getData("text/plain") ?? "", clipboard?.getData("text/html") ?? "")) event.preventDefault();
}

// Ctrl/Cmd+D and Ctrl/Cmd+R fill on the card, not the browser's bookmark and reload, while a cell is chosen.
function handleFillKey(event: KeyboardEvent) {
  const direction = fillShortcut(event);
  if (!direction || isEditableTarget(event.target) || !miniEditorOpen.value) return;
  event.preventDefault();
  fillCells(direction);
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
  if (mergedAcrossRows.value) sortRefused.value = true;
  else sortState.value = nextSort(sortState.value, col);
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

    // The shown sheets can lag a cell edit whose save is still in flight; the edit is not the JSON editor's.
    editHistory.record(latestSheets(), readSheets(parsedSheets));
    // Persist to disk (if file-backed) and emit update
    await persistSheets(parsedSheets);

    // Reset to first sheet after update, opening with the view the edited workbook names for it.
    activeSheetIndex.value = 0;
    reopenViews(false);
  } catch (error) {
    alert(t.value.invalidJsonAlert(formatErrorMessage(error, t.value.unknownError)));
  }
}

// Watch for external changes to selectedResult
watch(
  () => props.selectedResult.data?.sheets,
  (sheets) => {
    // This View's own edit of an inline workbook, handed back by the host: the same workbook, still on its sheet.
    if (adoptOwnUpdate(sheets)) return;
    editHistory.clear();
    void fetchSheets(true);
    followFile(sheets);
    // Another workbook: a sort, filter or column widths set on this one do not carry over, even when the sheet index stays 0.
    sortState.value = null;
    clearFilters();
    reopenViews(true);
    forgetColumnWidths();
  },
);

// Another result is another workbook, even one whose sheets read the same as this one's.
watch(
  () => props.selectedResult.uuid,
  () => editHistory.clear(),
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
  // The cells start showing below the last row stuck at the top and right of the last column stuck at the left.
  const corner = container.querySelector("tbody th")?.getBoundingClientRect();
  const coveredTo = (selector: string, edge: "bottom" | "right", fallback: number): number =>
    [...container.querySelectorAll(selector)].reduce((far, stuck) => Math.max(far, stuck.getBoundingClientRect()[edge]), corner?.[edge] ?? fallback);
  const clips = cardScrollArea.value ? [cardScrollArea.value.getBoundingClientRect()] : [];
  // A cell in the sheet's first row or a frozen one is stuck in view already.
  if (cell.row > 0 && !element.classList.contains(PINNED_ROW_CLASS)) {
    const top = coveredTo(`tbody th.${PINNED_ROW_CLASS}`, "bottom", view.top);
    container.scrollTop += revealDelta(visibleSpan(verticalSpan(view), top, clips.map(verticalSpan)), verticalSpan(item));
  }
  if (element.classList.contains(PINNED_COLUMN_CLASS)) return;
  const left = coveredTo(`thead th.${PINNED_COLUMN_CLASS}`, "right", view.left);
  container.scrollLeft += revealDelta(visibleSpan(horizontalSpan(view), left, clips.map(horizontalSpan)), horizontalSpan(item));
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

// Numbers line up on the right; the table is re-rendered as HTML, so they are found after each render. A sheet's
// stored widths are taken once its table is drawn at its content's widths, and its frozen panes pinned where they are drawn,
// again when only the freeze changes.
const freezeSignature = computed(() => JSON.stringify(sheetLayout.value.freeze));
watch(
  [shownHtml, freezeSignature],
  () => {
    markNumericCells(tableContainer.value);
    adoptStoredWidths();
    pinFrozenPanes(tableContainer.value, sheetLayout.value.freeze);
  },
  { flush: "post", immediate: true },
);
const repinFrozenPanes = () => pinFrozenPanes(tableContainer.value, sheetLayout.value.freeze);

// Add keyboard event listener on mount
onMounted(() => {
  document.addEventListener("keydown", handleKeyboardNavigation);
  document.addEventListener("keydown", handleSelectionKey);
  document.addEventListener("copy", handleSelectionCopy);
  window.addEventListener("resize", repinFrozenPanes);
  document.addEventListener("paste", handleCellPaste);
  document.addEventListener("keydown", handleFillKey);
});

// Remove keyboard event listener on unmount
onUnmounted(() => {
  document.removeEventListener("keydown", handleKeyboardNavigation);
  document.removeEventListener("keydown", handleSelectionKey);
  document.removeEventListener("copy", handleSelectionCopy);
  window.removeEventListener("resize", repinFrozenPanes);
  document.removeEventListener("paste", handleCellPaste);
  document.removeEventListener("keydown", handleFillKey);
  stopFollowingFile();
});
</script>
