// Run a fresh, read-only Pi reviewer and preserve its complete report.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import fs, { type FileHandle } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { JsonAgentSessionEvent } from "@earendil-works/pi-coding-agent";

export const personas = {
  "egm-zoom-out": "zoom_out",
  "egm-inventive-catalyst": "inventive_catalyst",
  "egm-comprehension": "comprehension",
  "egm-design": "design_critic",
  "egm-structural": "structural",
  "egm-style": "style",
  "egm-implementation-readiness": "implementation_readiness",
  "egm-codebase-details": "codebase_details",
} as const;

export type Reviewer = keyof typeof personas;
export interface ReviewRequest {
  reviewer: Reviewer;
  task: string;
}
export interface ReviewContext {
  cwd: string;
  egmRoot: string;
  outputDir: string;
  model: string;
  thinking?: string;
  signal?: AbortSignal;
}
export type ReviewResult =
  | { status: "completed"; reviewer: Reviewer; reportPath: string; text: string; pid: number | undefined; warnings: string[] }
  | { status: "failed" | "aborted"; reviewer: Reviewer; error: string; pid?: number; text?: string; reportPath?: string; warnings: string[] };

/** Run a reviewer with no inherited conversation or discovered instructions. */
export async function runReviewer(request: ReviewRequest, context: ReviewContext): Promise<ReviewResult> {
  const warnings: string[] = [];
  if (context.signal?.aborted) return { status: "aborted", reviewer: request.reviewer, error: "Aborted before start", warnings };
  let scratch: string | undefined;
  let reportDir: string | undefined;
  let reportFile: FileHandle | undefined;
  let reportPath: string | undefined;
  let result: ProcessResult = { status: "failed", error: "Reviewer did not start" };
  try {
    scratch = await fs.mkdtemp(join(tmpdir(), "pi-egm-prompt-"));
    const personaPath = join(context.egmRoot, "agents", `${personas[request.reviewer]}.md`);
    await fs.readFile(personaPath, "utf8");
    const promptPath = join(scratch, "persona.md");
    await fs.writeFile(promptPath, `You are an EGM Goldfish reviewer. Read and follow the canonical persona at ${personaPath} first.
Resolve EGM resources relative to ${context.egmRoot}.
Read the target and every supplied standard. If a required file cannot be read, explicitly report an incomplete review instead of a verdict.
Use only the delegated task and supplied review material. Do not inspect session history or unrelated files.
Return the complete report as your final answer. The host saves it verbatim. You have read-only tools and cannot delegate.
`, { mode: 0o600 });
    const basePath = join(scratch, "system.md");
    await fs.writeFile(basePath, "You are a read-only reviewer. Follow the supplied EGM persona and delegated review task.", { mode: 0o600 });
    const args = ["--mode", "json", "-p", "--no-session", "--offline", "--no-extensions", "--no-mcp",
      "--no-skills", "--no-prompt-templates", "--no-themes", "--no-context-files",
      "--tools", "read,grep,find,ls", "--model", context.model, "--system-prompt", basePath, "--append-system-prompt", promptPath];
    if (context.thinking) args.push("--thinking", context.thinking);
    // Reserve the destination before a paid call; keep its descriptor to avoid path replacement.
    await fs.mkdir(context.outputDir, { recursive: true });
    reportDir = await fs.mkdtemp(join(resolve(context.outputDir), `${request.reviewer}-`));
    reportFile = await fs.open(join(reportDir, "report.md"), "wx", 0o600);
    result = await runProcess(args, request.task, context);
    if (result.text) {
      // Preserve evidence even for interrupted or truncated reviews, without marking them successful.
      await reportFile.writeFile(result.text, "utf8");
      await reportFile.close();
      reportFile = undefined;
      reportPath = join(reportDir, "report.md");
    }
  } catch (error) {
    result = { ...result, status: "failed", error: error instanceof Error ? error.message : String(error) };
  } finally {
    // Cleanup must never replace a generated report or its failure with a rejected promise.
    try { await reportFile?.close(); } catch (error) { warnings.push(`Report close: ${String(error)}`); }
    for (const path of [scratch, reportPath ? undefined : reportDir]) {
      if (!path) continue;
      try { await fs.rm(path, { recursive: true, force: true }); }
      catch (error) { warnings.push(`Cleanup ${path}: ${String(error)}`); }
    }
  }
  // This is the completion boundary, including asynchronous persistence and cleanup.
  if (context.signal?.aborted) result = { ...result, status: "aborted", error: "Reviewer aborted" };
  if (result.status === "completed" && reportPath) return { ...result, reviewer: request.reviewer, reportPath, warnings };
  if (result.status === "completed") result = { ...result, status: "failed", error: "Report was not saved" };
  return { ...result, reviewer: request.reviewer, reportPath, warnings };
}

/** Reuse Pi's runtime for npm installs and standalone binaries. */
export function piInvocation(args: string[]): { command: string; args: string[] } {
  const script = process.argv[1];
  // Bun binaries expose a virtual script that must not be passed as a real entry file.
  const virtual = script !== undefined && (script.startsWith("/$bunfs/root/") || /^[A-Za-z]:[\\/]~BUN[\\/]root[\\/]/.test(script));
  if (script && !virtual && existsSync(script)) return { command: process.execPath, args: [script, ...args] };
  if (!/^(node|bun)(\.exe)?$/.test(basename(process.execPath).toLowerCase())) return { command: process.execPath, args };
  return { command: "pi", args };
}

type ProcessResult =
  | { status: "completed"; text: string; pid: number | undefined }
  | { status: "failed" | "aborted"; error: string; pid?: number; text?: string };

function runProcess(args: string[], task: string, context: ReviewContext): Promise<ProcessResult> {
  if (context.signal?.aborted) return Promise.resolve({ status: "aborted", error: "Aborted before start" });
  const invocation = piInvocation(args);
  return new Promise((resolveResult) => {
    const child = spawn(invocation.command, invocation.args, { cwd: context.cwd, shell: false, stdio: ["pipe", "pipe", "pipe"] });
    let finalMessage: AssistantMessage | undefined;
    let stderr = "";
    let spawnError: string | undefined;
    let aborted = false;
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    const abort = () => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      aborted = true;
      child.kill("SIGTERM");
      killTimer = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      }, 5000);
    };
    const lines = createInterface({ input: child.stdout });
    lines.on("line", (line) => {
      let event: JsonAgentSessionEvent;
      try {
        // Trust boundary: JSON events emitted by the same installed Pi executable.
        event = JSON.parse(line) as JsonAgentSessionEvent;
      } catch { return; }
      if (event?.type === "message_end" && event.message.role === "assistant") finalMessage = event.message;
    });
    child.stderr.on("data", (data: Buffer) => { stderr = (stderr + data.toString()).slice(-16000); });
    child.on("error", (error) => { spawnError = error.message; });
    child.on("close", (code, signal) => {
      lines.close();
      if (killTimer) clearTimeout(killTimer);
      context.signal?.removeEventListener("abort", abort);
      const pid = child.pid;
      const text = finalMessage?.content.filter((part) => part.type === "text").map((part) => part.text).join("\n");
      if (aborted) return resolveResult({ status: "aborted", error: "Reviewer aborted", pid, text });
      if (spawnError || signal || code !== 0) {
        return resolveResult({ status: "failed", error: [spawnError || `Pi exited with ${signal || code}`, stderr].filter(Boolean).join("\n"), pid, text });
      }
      if (!finalMessage || finalMessage.stopReason !== "stop") {
        return resolveResult({ status: "failed", error: finalMessage?.errorMessage || `Pi did not finish a reviewer report (${finalMessage?.stopReason ?? "no message"})`, pid, text });
      }
      if (!text?.trim()) return resolveResult({ status: "failed", error: "Reviewer returned an empty report", pid });
      resolveResult({ status: "completed", text, pid });
    });
    context.signal?.addEventListener("abort", abort, { once: true });
    if (context.signal?.aborted) abort();
    // Piped stdin avoids platform argv limits and keeps review material out of process listings.
    child.stdin.on("error", (error) => { spawnError = `Task input: ${error.message}`; });
    child.stdin.end(task);
  });
}
