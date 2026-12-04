// Register EGM's namespaced reviewer tool and Pi-specific workflow guidance.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { guidance } from "./workflow.ts";
import { personas, type Reviewer, runReviewer } from "./reviewer.ts";

/** Install EGM without registering or replacing the generic subagent tool. */
export default function egmExtension(pi: ExtensionAPI) {
  const egmRoot = fileURLToPath(new URL("../vendor/egm/", import.meta.url));
  pi.on("before_agent_start", (event) => ({ systemPrompt: `${event.systemPrompt}\n\n${guidance(egmRoot)}` }));
  pi.on("tool_result", (event) => {
    if (event.toolName !== "egm_review") return;
    const details = event.details as { isError?: boolean } | undefined;
    if (details?.isError) return { isError: true };
  });
  pi.registerTool({
    name: "egm_review",
    label: "EGM review",
    description: "Run one EGM reviewer in a fresh read-only Pi process, with no parent conversation or discovered instruction files. Saves the complete raw report before returning. Use sequential calls for EGM stages; independent reviewers within a stage may run concurrently. Never use a generic subagent tool for EGM.",
    parameters: Type.Object({
      reviewer: Type.Union(Object.keys(personas).map((name) => Type.Literal(name))),
      task: Type.String({ minLength: 1, description: "Explicit review task with mode, absolute target/standard/context paths and line scope. Do not include parent history." }),
      outputDir: Type.String({ minLength: 1, description: "Directory for immutable raw reviewer reports. Relative paths resolve against the current working directory." }),
    }),
    async execute(_id, params, signal, _onUpdate, ctx) {
      if (!ctx.model) throw new Error("Select a model before running an EGM reviewer");
      const result = await runReviewer({ reviewer: params.reviewer as Reviewer, task: params.task }, {
        cwd: ctx.cwd, egmRoot, outputDir: resolve(ctx.cwd, params.outputDir),
        model: `${ctx.model.provider}/${ctx.model.id}`, thinking: ctx.thinkingLevel, signal,
      });
      const text = result.status === "completed"
        ? `Complete raw report: ${result.reportPath}\n\n${result.text.length > 12000 ? `${result.text.slice(0, 12000)}\n[Preview truncated; read the saved report for the complete text.]` : result.text}`
        : `${result.reviewer}: ${result.status}\n${result.error}${result.reportPath ? `\nIncomplete review evidence: ${result.reportPath}` : ""}${result.text ? `\n\nGenerated text (not a successful review):\n${result.text}` : ""}`;
      return { content: [{ type: "text" as const, text: [text, ...result.warnings].join("\n") }], details: { result, isError: result.status !== "completed" } };
    },
  });
}
