// An in-memory `files.artifacts` and the host context that carries it, for tests of the tool's file I/O.

import type { FileOps, ToolContext } from "gui-chat-protocol";

/** In-memory `files.artifacts`, keyed by the artifacts-relative path. */
export function memoryFiles(initial: Record<string, string> = {}): FileOps & { store: Map<string, string> } {
  const store = new Map(Object.entries(initial));
  const read = async (rel: string): Promise<string> => {
    const content = store.get(rel);
    if (content === undefined) throw new Error(`ENOENT: ${rel}`);
    return content;
  };
  return {
    store,
    read,
    readBytes: async (rel) => new TextEncoder().encode(await read(rel)),
    write: async (rel, content) => {
      store.set(rel, typeof content === "string" ? content : new TextDecoder().decode(content));
    },
    readDir: async () => [],
    stat: async () => ({ mtimeMs: 0, size: 0 }),
    exists: async (rel) => store.has(rel),
    unlink: async (rel) => {
      store.delete(rel);
    },
  };
}

export const hostContext = (artifacts: FileOps): ToolContext => {
  const context: ToolContext & { files: { artifacts: FileOps } } = { files: { artifacts } };
  return context;
};
