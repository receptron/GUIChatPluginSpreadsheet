// The formula field's completion list and argument hint: where the caret is, what the list offers, and
// the keys it takes while open. With the list closed no key is taken, so Enter saves and arrows move
// the caret as before. FormulaInput.vue only reads the field's text and caret and hands them here.

import { computed, ref, type Ref } from "vue";
import { argumentHint, type FunctionHelp } from "./argumentHint";
import { callAtCaret } from "./formulaCallAtCaret";
import { suggestFunctions, typedNameAt, withSuggestionAccepted } from "./functionSuggestions";

/** The part of a key event the field reads; a DOM KeyboardEvent is one. */
export interface AssistKeyEvent {
  key: string;
  isComposing?: boolean;
  /** Set on the presses a held key repeats. */
  repeat?: boolean;
  preventDefault: () => void;
  stopPropagation: () => void;
}

export interface FormulaAssistSources {
  formula: Ref<string>;
  functionNames: readonly string[];
  helpFor: (name: string) => FunctionHelp | null;
  /** Put the field's caret at `position` once the accepted name is shown. */
  placeCaret: (position: number) => void;
  /** Save the cell, as Enter did before the list. */
  save: () => void;
}

export function useFormulaAssist({ formula, functionNames, helpFor, placeCaret, save }: FormulaAssistSources) {
  // The caret as last read while the field had the focus, with the text it was read in: a formula put in
  // from outside (another cell opened) has no caret until the field reports one.
  const caretRead = ref<{ text: string; position: number } | null>(null);
  const listWanted = ref(false);
  const highlighted = ref(0);
  // The formula an Enter press made by accepting a name: its release must not also save that formula.
  // A release reaches the field only while it keeps the focus, so leaving the field forgets it.
  const acceptedByEnter = ref<string | null>(null);

  const caret = computed(() => (caretRead.value?.text === formula.value ? caretRead.value.position : null));
  const typed = computed(() => (caret.value === null ? null : typedNameAt(formula.value, caret.value)));
  const suggestions = computed(() => (listWanted.value && typed.value !== null ? suggestFunctions(functionNames, typed.value.prefix) : []));
  const activeIndex = computed(() => Math.min(highlighted.value, Math.max(0, suggestions.value.length - 1)));
  const hint = computed(() => {
    const call = caret.value === null ? null : callAtCaret(formula.value, caret.value);
    const help = call === null ? null : helpFor(call.name);
    return call === null || help === null ? null : argumentHint(help, call.argumentIndex);
  });

  /** The caret moved to `position` (the end when the field reports none) without the text changing. */
  function caretMoved(position: number | null): void {
    caretRead.value = { text: formula.value, position: position ?? formula.value.length };
  }

  /** `text` was typed into the field, the caret left at `position`: the list opens again for it. */
  function typedIn(text: string, position: number | null): void {
    formula.value = text;
    listWanted.value = true;
    highlighted.value = 0;
    caretMoved(position);
  }

  function accept(name: string): void {
    const typedName = typed.value;
    if (typedName === null) return;
    const accepted = withSuggestionAccepted(formula.value, typedName, name);
    formula.value = accepted.formula;
    caretRead.value = { text: accepted.formula, position: accepted.caret };
    listWanted.value = false;
    highlighted.value = 0;
    placeCaret(accepted.caret);
  }

  /** The field lost the focus: the list closes, its caret is unknown until it reports one again (another
   *  cell may be opened meanwhile, with the same text), and a release elsewhere is no longer awaited. */
  const close = (): void => {
    listWanted.value = false;
    caretRead.value = null;
    acceptedByEnter.value = null;
  };

  const step = (by: number): void => {
    const count = suggestions.value.length;
    highlighted.value = (activeIndex.value + by + count) % count;
  };

  function acceptHighlighted(event: AssistKeyEvent): void {
    accept(suggestions.value[activeIndex.value] ?? "");
    acceptedByEnter.value = event.key === "Enter" ? formula.value : null;
  }

  const LIST_KEYS: Readonly<Record<string, (event: AssistKeyEvent) => void>> = {
    ArrowDown: () => step(1),
    ArrowUp: () => step(-1),
    Tab: acceptHighlighted,
    Enter: acceptHighlighted,
    Escape: (event) => {
      event.stopPropagation();
      close();
    },
  };

  /** Takes the list's keys while it is open; any other key, or any key with it closed, is left alone. */
  function onKeydown(event: AssistKeyEvent): void {
    if (event.key === "Enter" && event.repeat !== true) acceptedByEnter.value = null;
    const action = LIST_KEYS[event.key];
    if (event.isComposing === true || suggestions.value.length === 0 || action === undefined) return;
    event.preventDefault();
    action(event);
  }

  /** A released key: Enter saves unless its press accepted the name the formula still shows; any other
   *  key may have moved the caret. */
  function onKeyup(event: Pick<AssistKeyEvent, "key">, position: number | null): void {
    if (event.key !== "Enter") return caretMoved(position);
    const acceptedJustNow = acceptedByEnter.value === formula.value;
    acceptedByEnter.value = null;
    if (!acceptedJustNow) save();
  }

  return { suggestions, activeIndex, hint, caretMoved, typedIn, accept, close, onKeydown, onKeyup };
}
