<template>
  <div :class="FILTER_PANEL_CLASSES" role="dialog" :aria-label="t.filterColumn(letters, hidden.size > 0)" @keydown.esc.prevent="emit('close')">
    <div class="flex flex-wrap items-center gap-2">
      <span class="font-semibold text-[var(--ss-text)]">{{ t.filterColumn(letters, hidden.size > 0) }}</span>
      <input ref="searchBox" v-model="query" type="search" :class="FILTER_SEARCH_CLASSES" :placeholder="t.filterSearch" :aria-label="t.filterSearch" />
      <button :class="FILTER_DONE_CLASSES" @click="emit('close')">{{ t.filterDone }}</button>
    </div>
    <label :class="FILTER_OPTION_CLASSES">
      <input type="checkbox" :class="FILTER_CHECKBOX_CLASSES" :checked="allShown" :disabled="choices.listed.length === 0" @change="setAllListed" />
      <span class="font-medium">{{ t.filterSelectAll }}</span>
    </label>
    <div :class="FILTER_LIST_CLASSES">
      <label v-for="text in choices.listed" :key="text" :class="FILTER_OPTION_CLASSES">
        <input type="checkbox" :class="FILTER_CHECKBOX_CLASSES" :checked="!hidden.has(text)" @change="emit('change', toggledValue(hidden, text))" />
        <span :class="text === '' ? 'italic text-[var(--ss-muted)]' : 'truncate'">{{ text === "" ? t.filterBlank : text }}</span>
      </label>
    </div>
    <div v-if="choices.more > 0" class="text-[12px] text-[var(--ss-muted)]">{{ t.filterMore(choices.more) }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useT } from "../lang";
import { allListedShown, listedValues, toggledValue, withListedShown } from "./filterChoices";
import {
  FILTER_CHECKBOX_CLASSES,
  FILTER_DONE_CLASSES,
  FILTER_LIST_CLASSES,
  FILTER_OPTION_CLASSES,
  FILTER_PANEL_CLASSES,
  FILTER_SEARCH_CLASSES,
} from "./viewClasses";

const props = defineProps<{
  /** The column's letters, such as `B`. */
  letters: string;
  /** The column's distinct texts, in sorted order (filterView.ts columnValues). */
  values: readonly string[];
  /** The texts whose rows are hidden now. */
  hidden: ReadonlySet<string>;
}>();

const emit = defineEmits<{
  change: [hidden: Set<string>];
  close: [];
}>();

const t = useT();
const query = ref("");
const searchBox = ref<HTMLInputElement | null>(null);
const choices = computed(() => listedValues(props.values, query.value));
const allShown = computed(() => allListedShown(choices.value.listed, props.hidden));

function setAllListed(event: Event) {
  const show = event.target instanceof HTMLInputElement && event.target.checked;
  emit("change", withListedShown(props.hidden, choices.value.listed, show));
}

onMounted(() => searchBox.value?.focus());
</script>
