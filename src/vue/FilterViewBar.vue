<template>
  <div :class="VIEW_BAR_CLASSES">
    <label class="flex min-w-0 items-center gap-1.5">
      <span class="material-icons text-[16px]" aria-hidden="true">filter_alt</span>
      <span>{{ t.filterViewLabel }}</span>
      <select :class="VIEW_SELECT_CLASSES" :value="picked ?? ''" @change="pickFrom($event.target)">
        <option value="">{{ t.noFilterView }}</option>
        <option v-for="name in names" :key="name" :value="name">{{ name }}</option>
      </select>
    </label>
    <button v-if="picked !== null" :class="SORT_RESET_CLASSES" :disabled="busy" @click="emit('delete', picked)">{{ t.deleteView }}</button>
    <input
      v-model="draftName"
      :class="VIEW_NAME_CLASSES"
      :placeholder="t.viewNamePlaceholder"
      :aria-label="t.viewNamePlaceholder"
      @keydown.enter.prevent="save"
    />
    <button :class="SORT_RESET_CLASSES" :disabled="busy || draftName.trim() === ''" @click="save">{{ t.saveView }}</button>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import { useT } from "../lang";
import { SORT_RESET_CLASSES, VIEW_BAR_CLASSES, VIEW_NAME_CLASSES, VIEW_SELECT_CLASSES } from "./viewClasses";

const props = defineProps<{
  /** The sheet's saved views, in the order the workbook lists them. */
  names: readonly string[];
  /** The view picked now, or null. */
  picked: string | null;
  busy: boolean;
}>();

const emit = defineEmits<{
  pick: [name: string | null];
  save: [name: string];
  delete: [name: string];
}>();

const t = useT();
// The name to save under starts as the picked view's, so saving again updates it.
const draftName = ref(props.picked ?? "");
watch(
  () => props.picked,
  (name) => {
    draftName.value = name ?? "";
  },
);

function pickFrom(target: EventTarget | null) {
  const name = target instanceof HTMLSelectElement ? target.value : "";
  emit("pick", name === "" ? null : name);
}

function save() {
  if (draftName.value.trim() !== "") emit("save", draftName.value);
}
</script>
