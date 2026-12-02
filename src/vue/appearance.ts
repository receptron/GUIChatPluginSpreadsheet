// Whether the host draws its page light or dark. A host says so with `data-appearance` on <html>
// (MulmoTerminal does, and changes it with the theme); a host that says nothing is drawn light.
import { onMounted, onUnmounted, ref, type Ref } from "vue";

export type Appearance = "light" | "dark";

export const appearanceOf = (attribute: string | null): Appearance => (attribute === "dark" ? "dark" : "light");

const readAppearance = (): Appearance => (typeof document === "undefined" ? "light" : appearanceOf(document.documentElement.getAttribute("data-appearance")));

/** The host's appearance, kept up to date while the view is mounted. */
export function useAppearance(): Ref<Appearance> {
  const appearance = ref<Appearance>(readAppearance());
  let observer: MutationObserver | null = null;
  onMounted(() => {
    appearance.value = readAppearance();
    observer = new MutationObserver(() => (appearance.value = readAppearance()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-appearance"] });
  });
  onUnmounted(() => observer?.disconnect());
  return appearance;
}
