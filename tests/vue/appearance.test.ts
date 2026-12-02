import { describe, expect, it } from "vitest";
import { appearanceOf } from "../../src/vue/appearance";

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
