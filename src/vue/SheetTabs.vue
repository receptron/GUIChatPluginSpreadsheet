<template>
  <div class="relative mb-3 flex flex-wrap items-center gap-1">
    <div class="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg bg-[var(--ss-bg-header)] p-0.5" role="tablist">
      <template v-for="(name, index) in names" :key="keys[index]">
        <input
          v-if="editingIndex === index"
          ref="renameBox"
          v-model="draft"
          :class="SHEET_RENAME_INPUT_CLASSES"
          :aria-label="t.renameSheet"
          @keydown.enter.prevent="finishRename"
          @keydown.esc.prevent="editingIndex = null"
          @blur="finishRename"
        />
        <button
          v-else
          role="tab"
          draggable="true"
          :aria-selected="active === index"
          :class="sheetTabClasses(active === index)"
          @click="emit('select', index)"
          @dblclick="startRename(index)"
          @contextmenu.prevent="openMenu(index, $event)"
          @dragstart="dragFrom = index"
          @dragover.prevent
          @drop.prevent="dropOn(index)"
        >
          {{ name }}
        </button>
      </template>
    </div>
    <button :class="SHEET_TAB_ICON_CLASSES" :title="t.addSheet" :aria-label="t.addSheet" :disabled="busy" @click="emit('add')">
      <span class="material-icons text-[18px]" aria-hidden="true">add</span>
    </button>
    <button
      :class="SHEET_TAB_ICON_CLASSES"
      :title="t.sheetMenu(activeName)"
      :aria-label="t.sheetMenu(activeName)"
      aria-haspopup="menu"
      @click="openMenu(active, $event)"
    >
      <span class="material-icons text-[18px]" aria-hidden="true">more_vert</span>
    </button>
    <span v-if="problem !== ''" role="alert" class="text-[12px] text-[var(--ss-error-text)]">{{ problem }}</span>
    <div v-if="menuIndex !== null" class="fixed inset-0 z-10" @click="menuIndex = null" @contextmenu.prevent="menuIndex = null"></div>
    <div
      v-if="menuIndex !== null"
      role="menu"
      :aria-label="t.sheetMenu(names[menuIndex] ?? '')"
      :class="SHEET_MENU_CLASSES"
      :style="{ left: `${menuPlace.x}px`, top: `${menuPlace.y}px` }"
      @keydown.esc.prevent="menuIndex = null"
    >
      <button v-for="item in menuItems" :key="item.label" role="menuitem" :class="SHEET_MENU_ITEM_CLASSES" :disabled="item.disabled" @click="item.run">
        {{ item.label }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { useT } from "../lang";
import { tabKeys } from "./sheetTabIndex";
import { SHEET_MENU_CLASSES, SHEET_MENU_ITEM_CLASSES, SHEET_RENAME_INPUT_CLASSES, SHEET_TAB_ICON_CLASSES, sheetTabClasses } from "./viewClasses";

const props = defineProps<{
  names: readonly string[];
  active: number;
  /** Why the last rename or delete was refused, or "". */
  problem: string;
  /** An edit is still saving; another waits for it. */
  busy: boolean;
}>();

const emit = defineEmits<{
  select: [index: number];
  add: [];
  rename: [index: number, name: string];
  delete: [index: number];
  move: [from: number, to: number];
}>();

const t = useT();
const keys = computed(() => tabKeys(props.names));
const activeName = computed(() => props.names[props.active] ?? "");
const editingIndex = ref<number | null>(null);
const draft = ref("");
const renameBox = ref<HTMLInputElement[]>([]);
const menuIndex = ref<number | null>(null);
const dragFrom = ref<number | null>(null);
// The menu is placed on the page, not in the card, whose scroll area would cut it off under a short table.
const menuPlace = ref({ x: 0, y: 0 });

/** Opens a tab's menu: at the pointer for a right-click, under the button that opened it otherwise. */
function openMenu(index: number, event: MouseEvent) {
  const button = event.currentTarget instanceof HTMLElement ? event.currentTarget.getBoundingClientRect() : null;
  menuPlace.value = event.type === "contextmenu" || button === null ? { x: event.clientX, y: event.clientY } : { x: button.left, y: button.bottom };
  menuIndex.value = index;
}

async function startRename(index: number) {
  menuIndex.value = null;
  editingIndex.value = index;
  draft.value = props.names[index] ?? "";
  await nextTick();
  renameBox.value[0]?.select();
}

/** Ends the rename on Enter or on leaving the box; Escape has already ended it unsaved. */
function finishRename() {
  const index = editingIndex.value;
  if (index === null) return;
  editingIndex.value = null;
  emit("rename", index, draft.value);
}

function dropOn(index: number) {
  if (dragFrom.value !== null && dragFrom.value !== index) emit("move", dragFrom.value, index);
  dragFrom.value = null;
}

function deleteAt(index: number) {
  menuIndex.value = null;
  if (window.confirm(t.value.confirmDeleteSheet(props.names[index] ?? ""))) emit("delete", index);
}

function moveBy(index: number, step: number) {
  menuIndex.value = null;
  emit("move", index, index + step);
}

const menuItems = computed(() => {
  const index = menuIndex.value ?? 0;
  return [
    { label: t.value.renameSheet, disabled: props.busy, run: () => void startRename(index) },
    { label: t.value.deleteSheet, disabled: props.busy || props.names.length < 2, run: () => deleteAt(index) },
    { label: t.value.moveSheetLeft, disabled: props.busy || index === 0, run: () => moveBy(index, -1) },
    { label: t.value.moveSheetRight, disabled: props.busy || index >= props.names.length - 1, run: () => moveBy(index, 1) },
  ];
});
</script>
