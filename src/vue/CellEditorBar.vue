<template>
  <div class="shrink-0 border-t border-t-[var(--ss-border)] bg-[var(--ss-bg-subtle)]">
    <div class="flex items-center gap-2 px-4 py-2">
      <span v-if="cell" :class="CELL_REF_CLASSES"> {{ indexToColumn(cell.col) }}{{ cell.row + 1 }} </span>

      <!-- Type Selector -->
      <div class="flex gap-3 border-r border-r-[var(--ss-border)] pr-3">
        <label :class="RADIO_OPTION_CLASSES">
          <input v-model="type" type="radio" value="string" :disabled="locked" :class="RADIO_INPUT_CLASSES" />
          {{ t.stringType }}
        </label>
        <label :class="RADIO_OPTION_CLASSES">
          <input v-model="type" type="radio" value="object" :disabled="locked" :class="RADIO_INPUT_CLASSES" />
          {{ t.formulaType }}
        </label>
      </div>

      <!-- String input -->
      <input
        v-if="type === 'string'"
        v-model="value"
        type="text"
        :readonly="locked"
        :class="FORM_INPUT_CLASSES"
        :placeholder="t.valuePlaceholder"
        @keyup.enter="emit('save')"
      />

      <!-- Formula inputs -->
      <template v-if="type === 'object'">
        <FormulaInput v-model="formula" :readonly="locked" :placeholder="t.valueOrFormulaPlaceholder" :label="t.formulaType" @save="emit('save')" />
        <input v-model="format" type="text" :readonly="locked" :class="FORM_INPUT_CLASSES" :placeholder="t.formatPlaceholder" @keyup.enter="emit('save')" />
      </template>

      <button v-if="!locked" :class="SAVE_BUTTON_CLASSES" @click="emit('save')">{{ t.update }}</button>
      <button :class="CANCEL_BUTTON_CLASSES" @click="emit('close')">✕</button>
    </div>
    <p v-if="note" role="note" aria-live="polite" :class="CELL_NOTE_CLASSES">
      <span class="font-semibold">{{ t.cellNote }}:</span> {{ noteText(note) }}
    </p>
    <p v-if="locked" role="alert" :class="LOCKED_NOTICE_CLASSES">
      <span class="material-icons text-[16px]" aria-hidden="true">lock</span>
      {{ t.lockedCell }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { indexToColumn } from "../engine";
import { useT } from "../lang";
import type { CellCoord } from "./sheetHeadings";
import type { CellNote } from "../core/cellNotes";
import { noteText } from "./noteCells";
import FormulaInput from "./FormulaInput.vue";
import {
  CANCEL_BUTTON_CLASSES,
  CELL_NOTE_CLASSES,
  CELL_REF_CLASSES,
  FORM_INPUT_CLASSES,
  LOCKED_NOTICE_CLASSES,
  RADIO_INPUT_CLASSES,
  RADIO_OPTION_CLASSES,
  SAVE_BUTTON_CLASSES,
} from "./viewClasses";

defineProps<{
  /** The cell being edited, or null before one is picked. */
  cell: CellCoord | null;
  /** The note on that cell, shown under the inputs; keyboard navigation reaches it as hover does not. */
  note?: CellNote | null;
  /** Whether that cell is locked on a protected sheet: shown, but not saved. */
  locked?: boolean;
}>();

const emit = defineEmits<{
  save: [];
  close: [];
}>();

const type = defineModel<"number" | "string" | "object">("type", { required: true });
const value = defineModel<unknown>("value", { required: true });
const formula = defineModel<string>("formula", { required: true });
const format = defineModel<string>("format", { required: true });

const t = useT();
</script>
