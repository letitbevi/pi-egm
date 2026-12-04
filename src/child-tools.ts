// Expose only confined, read-only tool implementations inside reviewer children.
import fs from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createReadToolDefinition, createGrepToolDefinition, createFindToolDefinition, createLsToolDefinition, type ExtensionAPI, type ToolDefinition } from "@earendil-works/pi-coding-agent";
import type { Static, TSchema } from "typebox";
import { createFilePolicy, snapshotPath } from "./filesystem.ts";

/** Register the only reviewer tools; policy failure prevents extension startup. */
export default async function childTools(pi: ExtensionAPI) {
  const cwd = await fs.realpath(process.cwd());
  const policy = await createFilePolicy(cwd, fileURLToPath(new URL("../vendor/egm/", import.meta.url)));
  const scratchRoot = process.env.PI_EGM_SCRATCH;
  if (!scratchRoot) throw new Error("Reviewer filesystem guard requires supervisor-owned scratch storage");
  function register<T extends TSchema, D>(tool: ToolDefinition<T, D>) {
    pi.registerTool({
      ...tool,
      name: `egm_${tool.name}`,
      async execute(id, params, signal, onUpdate, ctx) {
        // Tool parameters are a validated wire boundary; these four tools share the optional path field.
        const input = params as Static<T> & { path?: string };
        const snapshot = await snapshotPath(resolve(cwd, input.path ?? "."), cwd, policy, signal, scratchRoot);
        try {
          const result = await tool.execute(id, { ...params, path: snapshot.path }, signal, undefined, { ...ctx, cwd: snapshot.directory });
          return { ...result, content: result.content.map(part => part.type === "text"
            ? { ...part, text: part.text.split(snapshot.path).join(snapshot.original) }
            : part) };
        } finally { await fs.rm(snapshot.directory, { recursive: true, force: true }); }
      },
    });
  }
  register(createReadToolDefinition(cwd));
  register(createGrepToolDefinition(cwd));
  register(createFindToolDefinition(cwd));
  register(createLsToolDefinition(cwd));
}
