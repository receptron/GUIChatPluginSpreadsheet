<template>
  <div class="shrink-0 border-t border-t-[var(--ss-border)] bg-[var(--ss-bg-subtle)]">
    <div class="flex items-center gap-2 px-4 py-2">
      <span v-if="cell" :class="CELL_REF_CLASSES"> {{ indexToColumn(cell.col) }}{{ cell.row + 1 }} </span>

      <!-- A list rule's dropdown, or a checkbox rule's checkbox: picking saves (validationEditor.ts) -->
      <select v-if="control.kind === 'list'" :aria-label="t.chooseValue" :class="FORM_INPUT_CLASSES" :value="chosen" :disabled="locked" @change="pick">
        <option v-if="chosen < 0" :value="-1" disabled></option>
        <option v-for="(choice, index) in control.choices" :key="index" :value="index">{{ choice }}</option>
      </select>
      <label v-else-if="control.kind === 'checkbox'" :class="RADIO_OPTION_CLASSES">
        <input type="checkbox" :class="RADIO_INPUT_CLASSES" :checked="checked" :disabled="locked" @change="toggle" />
        {{ checked ? "TRUE" : "FALSE" }}
      </label>

      <!-- Type Selector -->
      <div v-if="control.kind === 'fields'" class="flex gap-3 border-r border-r-[var(--ss-border)] pr-3">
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
        v-if="control.kind === 'fields' && type === 'string'"
        v-model="value"
        type="text"
        :readonly="locked"
        :class="FORM_INPUT_CLASSES"
        :placeholder="t.valuePlaceholder"
        @keyup.enter="emit('save')"
      />

      <!-- Formula inputs -->
      <template v-if="control.kind === 'fields' && type === 'object'">
        <FormulaInput v-model="formula" :readonly="locked" :placeholder="t.valueOrFormulaPlaceholder" :label="t.formulaType" @save="emit('save')" />
        <input v-model="format" type="text" :readonly="locked" :class="FORM_INPUT_CLASSES" :placeholder="t.formatPlaceholder" @keyup.enter="emit('save')" />
      </template>

      <button v-if="control.kind === 'fields' && !locked" :class="SAVE_BUTTON_CLASSES" @click="emit('save')">{{ t.update }}</button>
      <button :class="CANCEL_BUTTON_CLASSES" @click="emit('close')">✕</button>
    </div>
    <p v-if="note" role="note" aria-live="polite" :class="CELL_ASIDE_CLASSES">
      <span class="font-semibold">{{ t.cellNote }}:</span> {{ noteText(note) }}
    </p>
    <p v-if="message" :class="CELL_ASIDE_CLASSES">{{ message }}</p>
    <p v-if="verdict.kind !== 'accepted'" role="alert" :class="CELL_VERDICT_CLASSES">
      {{ asSentence(verdict.text) }} {{ verdict.kind === "refused" ? t.valueNotSaved : t.valueSavedFlagged }}
    </p>
    <p v-if="locked" role="alert" :class="LOCKED_NOTICE_CLASSES">
      <span class="material-icons text-[16px]" aria-hidden="true">lock</span>
      {{ t.lockedCell }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { indexToColumn } from "agentcalc/internal/index";
import { useT } from "../lang";
import type { CellCoord } from "./sheetHeadings";
import type { CellNote } from "../core/cellNotes";
import { noteText } from "./noteCells";
import { asSentence, type EditorControl } from "./validationEditor";
import type { Verdict } from "./useValidation";
import FormulaInput from "./FormulaInput.vue";
import {
  CANCEL_BUTTON_CLASSES,
  CELL_ASIDE_CLASSES,
  CELL_REF_CLASSES,
  CELL_VERDICT_CLASSES,
  FORM_INPUT_CLASSES,
  LOCKED_NOTICE_CLASSES,
  RADIO_INPUT_CLASSES,
  RADIO_OPTION_CLASSES,
  SAVE_BUTTON_CLASSES,
} from "./viewClasses";

const props = withDefaults(
  defineProps<{
    /** The cell being edited, or null before one is picked. */
    cell: CellCoord | null;
    /** Whether that cell is locked on a protected sheet: shown, but not saved. */
    locked?: boolean;
    /** The note on that cell, shown under the inputs; keyboard navigation reaches it as hover does not. */
    note?: CellNote | null;
    /** The text fields, or the dropdown or checkbox of the cell's validation rule. */
    control?: EditorControl;
    /** Which of the dropdown's choices the cell holds; -1 for none. */
    chosen?: number;
    /** Whether the checkbox cell holds TRUE. */
    checked?: boolean;
    /** The rule's message for whoever fills the cell in. */
    message?: string;
    /** What the rule said of the last value saved here. */
    verdict?: Verdict;
  }>(),
  { note: null, locked: false, control: () => ({ kind: "fields" }), chosen: -1, checked: false, message: "", verdict: () => ({ kind: "accepted" }) },
);

const emit = defineEmits<{
  save: [];
  close: [];
  choose: [choice: string | number | boolean];
}>();

const type = defineModel<"number" | "string" | "object">("type", { required: true });
const value = defineModel<unknown>("value", { required: true });
const formula = defineModel<string>("formula", { required: true });
const format = defineModel<string>("format", { required: true });

const t = useT();

function pick(event: Event) {
  const choices = props.control.kind === "list" ? props.control.choices : [];
  const choice = event.target instanceof HTMLSelectElement ? choices[Number(event.target.value)] : undefined;
  if (choice !== undefined) emit("choose", choice);
}

function toggle(event: Event) {
  if (event.target instanceof HTMLInputElement) emit("choose", event.target.checked);
}
</script>
