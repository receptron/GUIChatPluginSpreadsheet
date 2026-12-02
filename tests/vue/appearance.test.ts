import { describe, expect, it } from "vitest";
import { appearanceOf, watchAppearance, type AppearanceHost } from "../../src/vue/appearance";

describe("appearanceOf", () => {
  it("is dark only when the host says dark", () => {
    expect(appearanceOf("dark")).toBe("dark");
    expect(appearanceOf("light")).toBe("light");
  });

  it("is light when the host says nothing, or something else", () => {
    expect(appearanceOf(null)).toBe("light");
    expect(appearanceOf("")).toBe("light");
    expect(appearanceOf("Dark")).toBe("light");
  });
});

/** A host page whose attribute a test can change, and that tells its observer when it does. */
function fakeHost(initial: string | null) {
  let attribute = initial;
  let listener: (() => void) | null = null;
  let stopped = false;
  const host: AppearanceHost = {
    root: { getAttribute: () => attribute },
    observe: (onChange) => {
      listener = onChange;
      return () => {
        stopped = true;
        listener = null;
      };
    },
  };
  const set = (value: string | null): void => {
    attribute = value;
    listener?.();
  };
  return { host, set, stopped: () => stopped };
}

describe("watchAppearance", () => {
  it("reports the appearance at once, follows each change, and stops when told", () => {
    const page = fakeHost(null);
    const seen: string[] = [];
    const stop = watchAppearance(page.host, (appearance) => seen.push(appearance));
    page.set("dark");
    page.set("light");
    stop();
    page.set("dark");
    expect(seen).toEqual(["light", "dark", "light"]);
    expect(page.stopped()).toBe(true);
  });
});
