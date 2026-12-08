// An in-memory host for tool calls: `files.artifacts` backed by a map, and the context that carries it.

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
    stat: async (rel) => ({ mtimeMs: 0, size: (await read(rel)).length }),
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
