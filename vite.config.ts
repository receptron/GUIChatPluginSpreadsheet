import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "path";

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  build: {
    lib: {
      entry: {
        index: resolve(import.meta.dirname, "src/index.ts"),
        core: resolve(import.meta.dirname, "src/core/index.ts"),
        vue: resolve(import.meta.dirname, "src/vue/index.ts"),
        engineApi: resolve(import.meta.dirname, "src/engine/publicApi.ts"),
        engineCustomFunctions: resolve(import.meta.dirname, "src/engine/publicCustomFunctions.ts"),
      },
      name: "GUIChatPluginSpreadsheet",
      formats: ["es", "cjs"],
      fileName: (format, entryName) => `${entryName}.${format === "es" ? "js" : "cjs"}`,
    },
    rollupOptions: {
      // gui-chat-protocol must stay the host's copy: useRuntime/createUseT find the
      // runtime by injection Symbol, and a bundled copy has a different one.
      // QuickJS stays a dependency the host resolves: bundled here, Vite swaps Node's `module` for a
      // browser stub and the WebAssembly loader stops working under Node (readCalculatedRange).
      external: ["vue", /^gui-chat-protocol(\/.*)?$/, "quickjs-emscripten-core", /^@jitl\/quickjs-/],
      output: {
        exports: "named",
        globals: {
          vue: "Vue",
        },
        assetFileNames: "style.[ext]",
      },
    },
    cssCodeSplit: false,
  },
});
