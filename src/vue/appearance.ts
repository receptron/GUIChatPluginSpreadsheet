// Whether the host draws its page light or dark. A host says so with `data-appearance` on <html>
// (MulmoTerminal does, and changes it with the theme); a host that says nothing is drawn light.
import { onMounted, onUnmounted, ref, type Ref } from "vue";

export type Appearance = "light" | "dark";

export const appearanceOf = (attribute: string | null): Appearance => (attribute === "dark" ? "dark" : "light");

/** What watching the host needs: the element that carries the attribute, and a way to observe it. */
export interface AppearanceHost {
  root: { getAttribute: (name: string) => string | null };
  observe: (onChange: () => void) => () => void;
}

/** Report the host's appearance now and on every change; the returned function stops watching. */
export function watchAppearance(host: AppearanceHost, report: (appearance: Appearance) => void): () => void {
  const read = (): void => report(appearanceOf(host.root.getAttribute("data-appearance")));
  read();
  return host.observe(read);
}

function documentHost(): AppearanceHost | null {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") return null;
  const root = document.documentElement;
  return {
    root,
    observe: (onChange) => {
      const observer = new MutationObserver(onChange);
      observer.observe(root, { attributes: true, attributeFilter: ["data-appearance"] });
      return () => observer.disconnect();
    },
  };
}

/** The host page's appearance, kept up to date while the view is mounted; light where there is no page. */
export function useAppearance(): Ref<Appearance> {
  const appearance = ref<Appearance>("light");
  const host = documentHost();
  if (host) appearance.value = appearanceOf(host.root.getAttribute("data-appearance"));
  let stop: (() => void) | null = null;
  onMounted(() => {
    if (host) stop = watchAppearance(host, (next) => (appearance.value = next));
  });
  onUnmounted(() => stop?.());
  return appearance;
}
