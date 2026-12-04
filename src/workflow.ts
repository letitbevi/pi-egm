// Map the unmodified EGM workflow onto Pi's dedicated reviewer tool.
/** Describe dispatch, context isolation, report preservation, and stage ordering. */
export function guidance(egmRoot: string): string {
  return `EGM integration for Pi (applies only to Elephant-Goldfish Model workflows):
The bundled EGM root is ${egmRoot}. Read the canonical skills and resolve their relative files against that bundle.
Use ONLY egm_review for Goldfish delegation, even if another subagent tool exists. Its reviewer names match EGM's persona names. Call {reviewer: "egm-comprehension", task: "Mode: REVIEW. Target: /absolute/path ...", outputDir: "/absolute/report-directory/raw"}.
Every call starts a fresh read-only Pi process with no parent history, discovered extensions, MCP, skills, or user/project instruction discovery. Only the bundled filesystem guard extension loads. Its egm_read, egm_grep, egm_find and egm_ls tools read bounded private copies under the project directory and EGM bundle; sensitive paths, hard links and symbolic-link escapes are blocked. Keep supplied context and report directories inside the project. It inherits the selected model and thinking level. This is tool-level confinement, not an operating-system sandbox.
Pass only the stage's explicit target, scope, persona, standards and allowed GoldfishContext. Never pass parent conversation, hidden assumptions or deliberation. The persona is loaded from the bundle by the child. Required standards must be absolute paths under ${egmRoot}/resources/document_standards.
Reviewers cannot nest or write files. Use EGM's direct-dispatch fallback: do not invoke egm-synthesizer or egm-bootstrap-orchestrator. The root coordinates reviewers and writes consolidated reports. For bootstrap, use the canonical sequential fallback; this tool supports the eight Goldfish personas only.
For egm-review full flow, execute stages 5, 6, 7, 8, 9 in strict order. Finish each stage and save its report before starting the next. Uninterrupted means no approval pauses, never concurrent stages. Parallelism is allowed only WITHIN a stage.
Stage 5: egm-zoom-out (zoom-out-standard) and egm-inventive-catalyst, full target plus GoldfishContext.
Stage 6: egm-comprehension, target only, no standard and no GoldfishContext. Preserve BOTH headings "What this proposes" and "How the existing system works, per this document" and their complete content.
Stage 7: egm-design, egm-structural (both feature-spec-standard), egm-style; feature range plus GoldfishContext.
Stage 8: egm-zoom-out (zoom-out-standard), full target plus GoldfishContext and the earlier zoom_out_report.md.
Stage 9: egm-implementation-readiness, egm-codebase-details (both implementation-readiness-standard), egm-style; implementation range plus GoldfishContext.
egm_review automatically saves each COMPLETE raw report to a unique path. Never overwrite or shorten those files. For comprehension_report.md, copy the complete saved comprehension report verbatim, not a model-written summary. Consolidated reports must link all raw reports and preserve the two comprehension paragraphs verbatim. Read the full saved report if the tool preview was truncated.
A failed, aborted, empty or explicitly incomplete reviewer result is NOT approval. At most three reviewers run at once; wait for active reviewers before retrying a concurrency rejection. Each process has a ten-minute deadline and bounded input/output. Partial text is preserved on interruption, but is never approval. For other failures retry once, then list the reviewer as not run. Do not claim a complete review when a required reviewer failed.
Follow the skill's approval gates. If no structured question tool is available, ask one question in plain chat and wait. Do not implement changes as part of a review.`;
}
