<template>
  <div :class="FIELD_CLASSES">
    <input
      ref="input"
      type="text"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="suggestions.length > 0"
      :aria-controls="listId"
      :aria-activedescendant="suggestions.length > 0 ? optionId(activeIndex) : undefined"
      :value="formula"
      :class="FORM_INPUT_CLASSES"
      :placeholder="placeholder"
      :readonly="readonly"
      @input="typedIn(input?.value ?? formula, caretOf(input))"
      @keydown="onKeydown"
      @keyup="onKeyup($event, caretOf(input))"
      @click="caretMoved(caretOf(input))"
      @focus="entered"
      @blur="left"
    />
    <ul v-if="suggestions.length > 0" :id="listId" role="listbox" :aria-label="label" :class="LIST_CLASSES">
      <li
        v-for="(name, index) in suggestions"
        :id="optionId(index)"
        :key="name"
        role="option"
        :aria-selected="index === activeIndex"
        :class="[OPTION_CLASSES, index === activeIndex && ACTIVE_OPTION_CLASSES]"
        @mousedown.prevent="accept(name)"
      >
        {{ name }}
      </li>
    </ul>
    <div v-else-if="focused && hint" role="tooltip" :class="HINT_CLASSES">
      <code
        >{{ hint.before }}<strong class="text-[var(--ss-accent)]">{{ hint.active }}</strong
        >{{ hint.after }}</code
      >
      <span v-if="hint.description" class="text-[var(--ss-muted)]">{{ hint.description }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref, useId } from "vue";
import { documentedFunctionNames, functionHelpFor } from "./functionCatalog";
import { useFormulaAssist } from "./useFormulaAssist";
import { FORM_INPUT_CLASSES } from "./viewClasses";

defineProps<{
  placeholder: string;
  /** What the list of function names is announced as. */
  label: string;
  /** Shown but not typed into: a cell its sheet locks. */
  readonly?: boolean;
}>();

const emit = defineEmits<{
  save: [];
}>();

const formula = defineModel<string>({ required: true });

const FIELD_CLASSES = "relative flex flex-1 min-w-[120px]";
const LIST_CLASSES =
  "absolute bottom-full left-0 z-20 mb-1 max-h-60 min-w-48 overflow-auto rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg)] py-1 text-[13px] shadow-lg";
const OPTION_CLASSES = "cursor-pointer px-2.5 py-0.5 font-mono text-[var(--ss-text)]";
const ACTIVE_OPTION_CLASSES = "bg-[var(--ss-bg-hover)] text-[var(--ss-accent)]";
const HINT_CLASSES =
  "absolute bottom-full left-0 z-20 mb-1 flex w-max max-w-xl flex-col gap-0.5 rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg)] px-2.5 py-1 text-[12px] text-[var(--ss-text)] shadow-lg";

const input = ref<HTMLInputElement | null>(null);
const focused = ref(false);
const listId = useId();
const optionId = (index: number): string => `${listId}-${index}`;

const { suggestions, activeIndex, hint, caretMoved, typedIn, accept, close, onKeydown, onKeyup } = useFormulaAssist({
  formula,
  functionNames: documentedFunctionNames(),
  helpFor: functionHelpFor,
  placeCaret: (position) => void nextTick(() => input.value?.setSelectionRange(position, position)),
  save: () => emit("save"),
});

const caretOf = (field: HTMLInputElement | null): number | null => field?.selectionStart ?? null;

function entered(): void {
  focused.value = true;
  caretMoved(caretOf(input.value));
}

function left(): void {
  focused.value = false;
  close();
}
</script>
