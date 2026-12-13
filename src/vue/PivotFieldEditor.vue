<template>
  <div :class="PIVOT_PANEL_CLASSES" role="group" :aria-label="t.pivotOpen(at)" :aria-busy="busy">
    <div class="text-[12px] text-[var(--ss-muted)]">{{ t.pivotHint }}</div>
    <div v-if="refusal !== ''" class="text-[12px] text-[var(--ss-error-text)]" role="alert">{{ t.sheetEditRefused(refusal) }}</div>
    <div class="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(8rem,1fr)_2fr]">
      <div
        :class="pivotZoneClasses(over === 'list')"
        data-pivot-zone="list"
        @dragover.prevent="over = 'list'"
        @dragleave="over = null"
        @drop.prevent="drop('list')"
      >
        <span :class="PIVOT_ZONE_TITLE_CLASSES">{{ t.pivotFieldList }}</span>
        <span
          v-for="(field, place) in fields"
          :key="`${place}:${field}`"
          :class="PIVOT_CHIP_CLASSES"
          draggable="true"
          :data-pivot-field="field"
          @dragstart="start({ field, from: 'list', index: -1 })"
          @dragend="end"
          >{{ field }}</span
        >
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div
          v-for="area in AREAS"
          :key="area"
          :class="pivotZoneClasses(over === area)"
          :data-pivot-zone="area"
          @dragover.prevent="over = area"
          @dragleave="over = null"
          @drop.prevent="drop(area)"
        >
          <span :class="PIVOT_ZONE_TITLE_CLASSES">{{ areaName(area) }}</span>
          <span v-if="area !== 'values' && areas[area].length === 0" class="text-[12px] italic text-[var(--ss-muted)]">{{ t.pivotDropHere }}</span>
          <template v-if="area !== 'values'">
            <span
              v-for="(field, index) in areas[area]"
              :key="`${index}:${field}`"
              :class="PIVOT_CHIP_CLASSES"
              draggable="true"
              :data-pivot-field="field"
              @dragstart="start({ field, from: area, index })"
              @dragend="end"
              >{{ field }}</span
            >
          </template>
          <template v-else>
            <span v-if="areas.values.length === 0" class="text-[12px] italic text-[var(--ss-muted)]">{{ t.pivotDropHere }}</span>
            <span
              v-for="(value, index) in areas.values"
              :key="`${index}:${value.field}`"
              :class="PIVOT_CHIP_CLASSES"
              draggable="true"
              :data-pivot-field="value.field"
              @dragstart="start({ field: value.field, from: 'values', index })"
              @dragend="end"
            >
              <select
                :class="PIVOT_FUNCTION_CLASSES"
                :value="value.function"
                :aria-label="t.pivotFunctionOf(value.field)"
                :disabled="busy"
                @change="choose(index, $event)"
              >
                <option v-for="name in PIVOT_FUNCTIONS" :key="name" :value="name">{{ name }}</option>
              </select>
              {{ value.field }}
            </span>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useT } from "../lang";
import { PIVOT_FUNCTIONS, type PivotFunction } from "agentcalc/internal/pivotSpec";
import type { FieldMove, FieldPlace, PivotArea, PivotAreas } from "./pivotFieldMoves";
import { PIVOT_CHIP_CLASSES, PIVOT_FUNCTION_CLASSES, PIVOT_PANEL_CLASSES, PIVOT_ZONE_TITLE_CLASSES, pivotZoneClasses } from "./viewClasses";

const AREAS: readonly PivotArea[] = ["filters", "columns", "rows", "values"];

const props = defineProps<{
  /** The pivot's anchor, such as `B2`. */
  at: string;
  /** The source's field names, from its header row. */
  fields: readonly string[];
  areas: PivotAreas;
  busy: boolean;
  /** Why the last change was refused, or "". */
  refusal: string;
}>();

const emit = defineEmits<{
  move: [move: FieldMove];
  function: [index: number, aggregation: PivotFunction];
}>();

const t = useT();
const over = ref<FieldPlace | null>(null);
const dragged = ref<Omit<FieldMove, "to"> | null>(null);

const areaName = (area: PivotArea): string =>
  ({ filters: t.value.pivotFilters, columns: t.value.pivotColumns, rows: t.value.pivotRows, values: t.value.pivotValues })[area];

function start(move: Omit<FieldMove, "to">): void {
  dragged.value = move;
}

/** A drag over, dropped or cancelled: none is in progress. */
function end(): void {
  dragged.value = null;
  over.value = null;
}

function drop(to: FieldPlace): void {
  const move = dragged.value;
  over.value = null;
  dragged.value = null;
  if (move === null || props.busy || (move.from === "list" && to === "list")) return;
  emit("move", { ...move, to });
}

const isPivotFunction = (name: string): name is PivotFunction => PIVOT_FUNCTIONS.some((each) => each === name);

function choose(index: number, event: Event): void {
  const name = event.target instanceof HTMLSelectElement ? event.target.value : "";
  if (isPivotFunction(name)) emit("function", index, name);
}
</script>
