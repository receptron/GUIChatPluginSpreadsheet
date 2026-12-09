<template>
  <div :class="SLICER_CLASSES" role="group" :aria-label="t.slicerLabel(letters)">
    <span :class="SLICER_TITLE_CLASSES">{{ title ?? letters }}</span>
    <button
      v-for="button in buttons"
      :key="button.text"
      type="button"
      :class="[SLICER_BUTTON_CLASSES, button.shown ? SLICER_SHOWN_CLASSES : SLICER_HIDDEN_CLASSES]"
      :aria-pressed="button.shown"
      :disabled="button.kept"
      :title="titleOf(button)"
      @click="emit('change', slicerClick(values, hidden, button.text, $event.ctrlKey || $event.metaKey))"
    >
      <span :class="button.text === '' ? 'italic' : ''">{{ button.text === "" ? t.filterBlank : button.text }}</span>
    </button>
    <span v-if="values.length > buttons.length" class="text-[12px] text-[var(--ss-muted)]">{{ t.filterMore(values.length - buttons.length) }}</span>
    <button v-if="hidden.size > 0" type="button" :class="SORT_RESET_CLASSES" @click="emit('change', new Set())">{{ t.slicerClear }}</button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useT } from "../lang";
import { slicerButtons, slicerClick, type SlicerButton } from "./slicerState";
import { SLICER_BUTTON_CLASSES, SLICER_CLASSES, SLICER_HIDDEN_CLASSES, SLICER_SHOWN_CLASSES, SLICER_TITLE_CLASSES, SORT_RESET_CLASSES } from "./viewClasses";

const props = defineProps<{
  /** The column's letters, such as `B`. */
  letters: string;
  title: string | null;
  /** The column's distinct texts, in sorted order (filterView.ts columnValues). */
  values: readonly string[];
  /** The texts whose rows are hidden now. */
  hidden: ReadonlySet<string>;
  /** The texts some row shows by meeting the column's condition, which a click cannot hide. */
  kept: ReadonlySet<string>;
}>();

const emit = defineEmits<{
  change: [hidden: Set<string>];
}>();

const t = useT();
const buttons = computed(() => slicerButtons(props.values, props.hidden, props.kept));
const titleOf = ({ text, kept }: SlicerButton): string => {
  const label = text === "" ? t.value.filterBlank : text;
  return kept ? `${label}\n${t.value.filterConditionKept}` : label;
};
</script>
