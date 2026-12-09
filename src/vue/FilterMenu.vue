<template>
  <div :class="FILTER_PANEL_CLASSES" role="dialog" :aria-label="t.filterColumn(letters, hidden.size > 0)" @keydown.esc.prevent="emit('close')">
    <div class="flex flex-wrap items-center gap-2">
      <span class="font-semibold text-[var(--ss-text)]">{{ t.filterColumn(letters, hidden.size > 0) }}</span>
      <input ref="searchBox" v-model="query" type="search" :class="FILTER_SEARCH_CLASSES" :placeholder="t.filterSearch" :aria-label="t.filterSearch" />
      <button :class="FILTER_DONE_CLASSES" @click="emit('close')">{{ t.filterDone }}</button>
    </div>
    <div :class="FILTER_CONDITION_CLASSES" role="group" :aria-label="t.filterConditionTitle">
      <span class="font-medium">{{ t.filterConditionTitle }}</span>
      <select v-model="draft.operator" :class="FILTER_CONDITION_FIELD_CLASSES" :aria-label="t.filterConditionOperator(1)">
        <option v-for="operator in CONDITION_OPERATORS" :key="operator" :value="operator">{{ operator }}</option>
      </select>
      <input v-model="draft.value" type="text" :class="FILTER_CONDITION_VALUE_CLASSES" :aria-label="t.filterConditionValue(1)" @keydown.enter.prevent="apply" />
      <select v-model="draft.join" :class="FILTER_CONDITION_FIELD_CLASSES" :aria-label="t.filterConditionJoin">
        <option :value="null">{{ t.filterConditionOneTest }}</option>
        <option value="and">{{ t.filterConditionAnd }}</option>
        <option value="or">{{ t.filterConditionOr }}</option>
      </select>
      <template v-if="draft.join !== null">
        <select v-model="draft.secondOperator" :class="FILTER_CONDITION_FIELD_CLASSES" :aria-label="t.filterConditionOperator(2)">
          <option v-for="operator in CONDITION_OPERATORS" :key="operator" :value="operator">{{ operator }}</option>
        </select>
        <input
          v-model="draft.secondValue"
          type="text"
          :class="FILTER_CONDITION_VALUE_CLASSES"
          :aria-label="t.filterConditionValue(2)"
          @keydown.enter.prevent="apply"
        />
      </template>
      <button :class="SORT_RESET_CLASSES" @click="apply">{{ t.filterConditionApply }}</button>
      <button v-if="condition !== null" :class="SORT_RESET_CLASSES" @click="emit('condition', null)">{{ t.filterConditionRemove }}</button>
    </div>
    <div v-if="condition !== null" class="text-[12px] text-[var(--ss-muted)]">{{ t.filterConditionNote }}</div>
    <label :class="FILTER_OPTION_CLASSES">
      <input type="checkbox" :class="FILTER_CHECKBOX_CLASSES" :checked="allShown" :disabled="choices.listed.length === 0" @change="setAllListed" />
      <span class="font-medium">{{ t.filterSelectAll }}</span>
    </label>
    <div :class="FILTER_LIST_CLASSES">
      <label v-for="text in choices.listed" :key="text" :class="FILTER_OPTION_CLASSES" :title="conditionKept.has(text) ? t.filterConditionKept : undefined">
        <input
          type="checkbox"
          :class="FILTER_CHECKBOX_CLASSES"
          :checked="!hidden.has(text)"
          :disabled="conditionKept.has(text)"
          @change="emit('change', toggledValue(hidden, text))"
        />
        <span :class="text === '' ? 'italic text-[var(--ss-muted)]' : 'truncate'">{{ text === "" ? t.filterBlank : text }}</span>
      </label>
    </div>
    <div v-if="choices.more > 0" class="text-[12px] text-[var(--ss-muted)]">{{ t.filterMore(choices.more) }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { CONDITION_OPERATORS, type ViewCondition } from "../core/filterCondition";
import { useT } from "../lang";
import { allListedShown, listedValues, toggledValue, withListedShown } from "./filterChoices";
import { conditionOfDraft, draftOf } from "./filterConditionEdit";
import {
  FILTER_CHECKBOX_CLASSES,
  FILTER_CONDITION_CLASSES,
  FILTER_CONDITION_FIELD_CLASSES,
  FILTER_CONDITION_VALUE_CLASSES,
  FILTER_DONE_CLASSES,
  FILTER_LIST_CLASSES,
  FILTER_OPTION_CLASSES,
  FILTER_PANEL_CLASSES,
  FILTER_SEARCH_CLASSES,
  SORT_RESET_CLASSES,
} from "./viewClasses";

const props = defineProps<{
  /** The column's letters, such as `B`. */
  letters: string;
  /** The column's distinct texts, in sorted order (filterView.ts columnValues). */
  values: readonly string[];
  /** The texts whose rows are hidden now. */
  hidden: ReadonlySet<string>;
  /** The column's condition, null for none. */
  condition: ViewCondition | null;
  /** The texts some row shows by meeting the condition, which a tick cannot hide. */
  conditionKept: ReadonlySet<string>;
}>();

const emit = defineEmits<{
  change: [hidden: Set<string>];
  /** A condition applied, or null when the column's is removed. */
  condition: [condition: ViewCondition | null];
  close: [];
}>();

const t = useT();
const query = ref("");
const searchBox = ref<HTMLInputElement | null>(null);
const choices = computed(() => listedValues(props.values, query.value));
const allShown = computed(() => allListedShown(choices.value.listed, props.hidden));

const draft = ref(draftOf(props.condition));
watch(
  () => props.condition,
  (condition) => {
    draft.value = draftOf(condition);
  },
);
const apply = () => emit("condition", conditionOfDraft(draft.value));

function setAllListed(event: Event) {
  const show = event.target instanceof HTMLInputElement && event.target.checked;
  emit("change", withListedShown(props.hidden, choices.value.listed, show));
}

onMounted(() => searchBox.value?.focus());
</script>
