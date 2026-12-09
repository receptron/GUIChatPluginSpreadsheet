<template>
  <div class="fixed inset-0 z-10" @click="emit('close')" @contextmenu.prevent="emit('close')"></div>
  <div
    role="menu"
    :aria-label="t.headingMenu(headingLabel(target))"
    :class="SHEET_MENU_CLASSES"
    :style="{ left: `${place.x}px`, top: `${place.y}px` }"
    @keydown.esc.prevent="emit('close')"
  >
    <button
      v-for="item in items"
      :key="item.action"
      role="menuitem"
      :class="['heading-menu-item', SHEET_MENU_ITEM_CLASSES]"
      :data-action="item.action"
      :disabled="busy"
      @click="emit('choose', item.action)"
    >
      {{ item.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useT } from "../lang";
import { HEADING_ACTIONS, headingLabel, type HeadingAction, type HeadingTarget } from "./headingTarget";
import { SHEET_MENU_CLASSES, SHEET_MENU_ITEM_CLASSES } from "./viewClasses";

const props = defineProps<{
  target: HeadingTarget;
  /** Where the menu opens on the page: the pointer of the right-click. */
  place: { x: number; y: number };
  /** An edit is still saving; another waits for it. */
  busy: boolean;
}>();

const emit = defineEmits<{
  choose: [action: HeadingAction];
  close: [];
}>();

const t = useT();

/** The label of each action for the target's axis and count. */
const labelOf = (action: HeadingAction): string => {
  const { axis, count } = props.target;
  const messages = t.value;
  if (action === "delete") return axis === "row" ? messages.deleteRows(count) : messages.deleteColumns(count);
  if (action === "insertBefore") return axis === "row" ? messages.insertRowsAbove(count) : messages.insertColumnsLeft(count);
  return axis === "row" ? messages.insertRowsBelow(count) : messages.insertColumnsRight(count);
};

const items = computed(() => HEADING_ACTIONS.map((action) => ({ action, label: labelOf(action) })));
</script>
